import type { ServiceRegistry } from '../services/registry';
import type { ServiceCaller, ServiceHost } from '../services/types';
import type { MembraneTarget, MembraneTargetStore } from './targets';

/** A public submission as a tool receives it. `untrusted` is always true. */
export interface MembraneInboxItem {
  id: string;
  receivedAt: number;
  name?: string;
  text: string;
  untrusted: true;
}

export interface MembraneSnapshot {
  title: string;
  sections: Array<{ heading?: string; text: string }>;
  acceptSubmissions?: boolean;
}

const PAGE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_SNAPSHOT_CHARS = 200_000;

/**
 * A group's membrane to the web, as the host service `membrane`. The person
 * configures targets (a gateway, a group on it, a publish key). A tool may
 * publish to a target or pull its inbox only after the person granted that
 * tool that target; the grant names the gateway, and the call can reach no
 * other host.
 */
export function createMembraneServiceHost(targets: MembraneTargetStore): ServiceHost {
  // A tool sees and uses only the targets of its own groups.
  const visibleTo = (caller: ServiceCaller, target: { mossGroupId: string }) =>
    caller.kind === 'moss' ||
    (caller.kind === 'applet' && (caller.groupIds ?? []).includes(target.mossGroupId));
  const targetOf = (args: unknown, caller: ServiceCaller) => {
    const id = (args as { targetId?: unknown } | undefined)?.targetId;
    if (typeof id !== 'string') throw new Error('A targetId is required');
    const target = targets.get(id);
    if (!target || !visibleTo(caller, target)) throw new Error(`Unknown membrane target ${id}`);
    return target;
  };

  return {
    id: 'membrane',
    name: 'Membrane',
    egress: 'remote',
    ops: {
      targets: { consent: 'none' },
      publish: { consent: 'grant', parse: parsePublish },
      'pull-inbox': { consent: 'grant', parse: parsePull },
      'ack-inbox': { consent: 'grant', parse: parseAck },
    },
    scope: (op, args, caller) => (op === 'targets' ? '' : targetOf(args, caller).id),
    destinations: (scope) => {
      const target = targets.get(scope);
      return target ? [new URL(target.gatewayUrl).origin] : [];
    },
    consentPrompt: (caller, scope, destinations) => {
      const target = targets.get(scope);
      const who = caller.kind === 'moss' ? 'Moss' : caller.name;
      return {
        title: 'Allow publishing to the web?',
        message: `${who} wants to use the membrane "${target?.name ?? scope}"`,
        detail:
          `The tool can publish pages that anyone on the web can read, and read messages ` +
          `that the public sent to the group. It can reach only ${destinations.join(', ')}. ` +
          'Messages from the public are untrusted. ' +
          'You can revoke this permission later from Settings → Services.',
      };
    },
    handle: async (op, args, ctx) => {
      const caller = ctx.origin.caller;
      if (op === 'targets') return targets.list().filter((t) => visibleTo(caller, t));
      const target = targetOf(args, caller);
      const base = `${new URL(target.gatewayUrl).origin}/api/groups/${target.groupId}`;
      const headers = {
        authorization: `Bearer ${target.publishKey}`,
        'content-type': 'application/json',
      };
      switch (op) {
        case 'publish': {
          const { page, snapshot } = args as PublishArgs;
          const res = await ctx.egress.fetch(`${base}/pages/${page}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(snapshot),
          });
          await expectOk(res, 'publish');
          const { url } = record(await res.json());
          if (typeof url !== 'string' || !/^https?:$/.test(safeProtocol(url))) {
            throw new Error('The gateway reply has no web address for the page');
          }
          return { url };
        }
        case 'pull-inbox': {
          const { after } = args as { after?: string };
          const query = after ? `?after=${encodeURIComponent(after)}` : '';
          const res = await ctx.egress.fetch(`${base}/inbox${query}`, { headers });
          await expectOk(res, 'pull the inbox');
          const body = record(await res.json());
          if (!Array.isArray(body.items) || typeof body.cursor !== 'string') {
            throw new Error('The gateway reply is not an inbox');
          }
          return { items: body.items.flatMap(toInboxItem), cursor: body.cursor };
        }
        case 'ack-inbox': {
          const { ids } = args as { ids: string[] };
          const res = await ctx.egress.fetch(`${base}/inbox/ack`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ ids }),
          });
          await expectOk(res, 'acknowledge the inbox');
          return undefined;
        }
        default:
          throw new Error(`Unknown membrane operation ${op}`);
      }
    },
  };
}

/**
 * Adds or replaces a target. A changed target can lead somewhere else, so the
 * grants for its id go: every tool asks again.
 */
export async function putMembraneTarget(
  targets: MembraneTargetStore,
  services: ServiceRegistry,
  target: MembraneTarget,
): Promise<void> {
  const existed = targets.get(target.id) !== undefined;
  targets.put(target);
  if (existed) await revokeMembraneTargetGrants(services, target.id);
}

export async function revokeMembraneTargetGrants(
  services: ServiceRegistry,
  targetId: string,
): Promise<void> {
  for (const grant of services.state().grants) {
    if (grant.service === 'membrane' && grant.scope === targetId) {
      await services.revoke('membrane', grant.callerKey, targetId);
    }
  }
}

function safeProtocol(url: string): string {
  try {
    return new URL(url).protocol;
  } catch {
    return '';
  }
}

interface PublishArgs {
  targetId: string;
  page: string;
  snapshot: MembraneSnapshot;
}

function parsePublish(args: unknown): PublishArgs {
  const r = record(args);
  if (typeof r.targetId !== 'string') throw new Error('A targetId is required');
  if (typeof r.page !== 'string' || !PAGE_PATTERN.test(r.page)) {
    throw new Error('A page id is letters, digits, - and _');
  }
  const s = record(r.snapshot);
  if (
    typeof s.title !== 'string' ||
    !Array.isArray(s.sections) ||
    !s.sections.every((x) => {
      const sec = record(x);
      return (
        typeof sec.text === 'string' &&
        (sec.heading === undefined || typeof sec.heading === 'string')
      );
    }) ||
    (s.acceptSubmissions !== undefined && typeof s.acceptSubmissions !== 'boolean')
  ) {
    throw new Error('A snapshot is { title, sections: [{ heading?, text }], acceptSubmissions? }');
  }
  if (JSON.stringify(s).length > MAX_SNAPSHOT_CHARS) throw new Error('The snapshot is too large');
  return { targetId: r.targetId, page: r.page, snapshot: s as unknown as MembraneSnapshot };
}

function parsePull(args: unknown): { targetId: string; after?: string } {
  const r = record(args);
  if (typeof r.targetId !== 'string') throw new Error('A targetId is required');
  if (r.after !== undefined && typeof r.after !== 'string') throw new Error('Bad cursor');
  return { targetId: r.targetId, after: r.after as string | undefined };
}

function parseAck(args: unknown): { targetId: string; ids: string[] } {
  const r = record(args);
  if (typeof r.targetId !== 'string') throw new Error('A targetId is required');
  if (!Array.isArray(r.ids) || !r.ids.every((i) => typeof i === 'string')) {
    throw new Error('ids must be a list of strings');
  }
  return { targetId: r.targetId, ids: r.ids as string[] };
}

/** Keeps only well-formed items and marks each one untrusted. */
function toInboxItem(v: unknown): MembraneInboxItem[] {
  const r = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  if (typeof r.id !== 'string' || typeof r.text !== 'string' || typeof r.receivedAt !== 'number') {
    return [];
  }
  return [
    {
      id: r.id,
      receivedAt: r.receivedAt,
      text: r.text,
      ...(typeof r.name === 'string' ? { name: r.name } : {}),
      untrusted: true,
    },
  ];
}

async function expectOk(res: Response, what: string): Promise<void> {
  if (res.ok) return;
  const detail = await res.text().catch(() => '');
  throw new Error(`The gateway refused to ${what}: ${res.status} ${detail}`.trim());
}

function record(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('Bad arguments');
  return v as Record<string, unknown>;
}

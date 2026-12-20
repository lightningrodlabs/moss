import {
  BrokerError,
  IceServerCache,
  requestIceServers,
  type IceServersReply,
} from '@theweave/turn-broker-client';

import { EgressRefusedError, NO_EGRESS } from '../services/egress';
import { CLOSE_REASONS, type ServiceRegistry } from '../services/registry';
import { callerName, type Egress, type ServiceCaller, type ServiceHost } from '../services/types';
import { brokerOrigin, type GroupRelay, type RelayConfigStore } from './configStore';

export const RELAY_SERVICE_ID = 'relay';

export interface RelayHostDeps {
  configs: RelayConfigStore;
  /** Signs a digest with the given AgentPubKey. */
  sign(digest: Uint8Array, agentPubKey: Uint8Array): Promise<Uint8Array>;
  now(): number;
  randomBytes(length: number): Uint8Array;
}

interface RelayArgs {
  groupId?: string;
}

/** Shared credentials of one relay record, fetched through the egress of the call that asks. */
interface CacheEntry {
  cache: IceServerCache;
  useEgress(egress: Egress): void;
}

/**
 * A group's TURN relay, as the host service `relay`. A tool gets short-lived
 * relay credentials from the group's broker only after the person granted
 * that tool that group; the grant names the broker origin, and the call can
 * reach no other host. Credentials are shared by all tools of a group.
 */
export function createRelayServiceHost(deps: RelayHostDeps): ServiceHost {
  const { configs } = deps;
  const caches = new WeakMap<GroupRelay, CacheEntry>();

  const visibleTo = (caller: ServiceCaller, mossGroupId: string): boolean =>
    caller.kind === 'moss' ||
    (caller.kind === 'applet' && (caller.groupIds ?? []).includes(mossGroupId));

  const relayFor = (args: RelayArgs, caller: ServiceCaller): GroupRelay => {
    if (args.groupId !== undefined) {
      const relay = configs.get(args.groupId);
      if (!relay || !visibleTo(caller, args.groupId)) {
        throw new Error(`Unknown relay for group ${args.groupId}`);
      }
      return relay;
    }
    const candidates =
      caller.kind === 'moss'
        ? configs.list().map((r) => r.mossGroupId)
        : caller.kind === 'applet'
          ? (caller.groupIds ?? [])
          : [];
    for (const id of candidates) {
      const relay = configs.get(id);
      if (relay) return relay;
    }
    throw new Error('Unknown relay: none of the groups of the caller has one');
  };

  const request = async (relay: GroupRelay, egress: Egress): Promise<IceServersReply> => {
    // Moss's own guards (a host the grant does not name, a revoked grant)
    // are reported as themselves, not as a network failure.
    let guard: Error | undefined;
    try {
      return await requestIceServers(relay.config, {
        fetch: async (url, init) => {
          try {
            return await egress.fetch(url, init);
          } catch (e) {
            if (e instanceof EgressRefusedError || isCloseReason(e)) guard = e;
            throw e;
          }
        },
        sign: (digest) => deps.sign(digest, relay.agentPubKey),
        // An AgentPubKey is a 3-byte prefix, the 32-byte Ed25519 key, and 4 location bytes.
        agent: relay.agentPubKey.slice(3, 35),
        now: deps.now,
        randomBytes: deps.randomBytes,
      });
    } catch (e) {
      if (guard) throw guard;
      if (e instanceof BrokerError) {
        throw new Error(`The group's relay gave no access (relay:${e.reason})`);
      }
      throw e;
    }
  };

  const entryFor = (relay: GroupRelay): CacheEntry => {
    const existing = caches.get(relay);
    if (existing) return existing;
    let egress: Egress = NO_EGRESS;
    const entry: CacheEntry = {
      cache: new IceServerCache(() => request(relay, egress), deps.now),
      useEgress: (e) => {
        egress = e;
      },
    };
    caches.set(relay, entry);
    return entry;
  };

  return {
    id: RELAY_SERVICE_ID,
    name: 'Relay',
    egress: 'remote',
    ops: {
      status: { consent: 'none', parse: parseRelayArgs },
      'ice-servers': { consent: 'grant', parse: parseRelayArgs },
    },
    scope: (op, args, caller) =>
      op === 'status' ? '' : relayFor(args as RelayArgs, caller).mossGroupId,
    destinations: (scope) => {
      const relay = configs.get(scope);
      return relay ? [brokerOrigin(relay)] : [];
    },
    consentPrompt: (caller, scope, destinations) => {
      const groupName = configs.get(scope)?.groupName;
      return {
        title: groupName ? `Use the relay of ${groupName}?` : "Use the group's relay?",
        message: groupName
          ? `${callerName(caller)} wants to use the relay of the group ${groupName}`
          : `${callerName(caller)} wants to use the relay of this group`,
        detail:
          'When a network blocks a direct WebRTC connection, a relay (a TURN server) forwards ' +
          `the traffic instead. To get access, Moss contacts ${destinations.join(', ')} and ` +
          'sends it your key in this group, with a signature, and the ID of the group. The ' +
          'operator of that server sees your IP address and when you ask. The relay sees who ' +
          'you connect to and how much you send, but not the content. You can revoke this ' +
          'permission later in Services → Relay.',
      };
    },
    handle: async (op, _args, ctx) => {
      const caller = ctx.origin.caller;
      switch (op) {
        case 'status':
          // While the service is off, a tool learns nothing about the group's broker.
          if (!ctx.enabled && caller.kind !== 'moss') return { groups: [] };
          return { groups: configs.list().filter((r) => visibleTo(caller, r.mossGroupId)) };
        case 'ice-servers': {
          const relay = configs.get(ctx.scope);
          if (!relay) throw new Error(`Unknown relay for group ${ctx.scope}`);
          const entry = entryFor(relay);
          entry.useEgress(ctx.egress);
          const { iceServers, expiresAt } = await entry.cache.get();
          return { iceServers, expiresAt };
        }
        default:
          throw new Error(`Unknown relay operation ${op}`);
      }
    },
  };
}

/**
 * Sets or removes a group's relay record. A new broker origin, or no relay,
 * means the existing grants name a host the group no longer uses, so they go:
 * every tool asks again. Cached credentials go with the old record.
 */
export async function setGroupRelay(
  configs: RelayConfigStore,
  services: ServiceRegistry,
  mossGroupId: string,
  relay: Omit<GroupRelay, 'mossGroupId'> | undefined,
): Promise<void> {
  if (!configs.set(mossGroupId, relay)) return;
  for (const grant of services.state().grants) {
    if (grant.service === RELAY_SERVICE_ID && grant.scope === mossGroupId) {
      await services.revoke(RELAY_SERVICE_ID, grant.callerKey, mossGroupId);
    }
  }
}

function parseRelayArgs(args: unknown): RelayArgs {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new Error('Bad arguments');
  const groupId = (args as Record<string, unknown>).groupId;
  if (groupId !== undefined && typeof groupId !== 'string') {
    throw new Error('groupId must be a string');
  }
  return groupId === undefined ? {} : { groupId };
}

function isCloseReason(e: unknown): e is Error {
  return e instanceof Error && (Object.values(CLOSE_REASONS) as string[]).includes(e.message);
}

import { SERVICE_REGISTRY_ID, type ServiceDescription } from '@theweave/api';

import { createEgress, NO_EGRESS, normalizeOrigin } from './egress';
import type { GrantStore } from './grantStore';
import {
  callerKey,
  callerName,
  type CallOrigin,
  type ConsentPrompt,
  type Egress,
  type HandlerContext,
  type ServiceGrant,
  type ServiceHost,
  type ServicesState,
} from './types';

export interface RegistryBindings {
  store: GrantStore;
  /** Shows the consent prompt attached to the sender's window; true when allowed. */
  askConsent(prompt: ConsentPrompt, senderId: number): Promise<boolean>;
  /** Delivers an event to a frame inside a window. */
  sendEvent(
    senderId: number,
    message: { frameKey: string; service: string; sessionId?: string; event: unknown },
  ): void;
  isSenderAlive(senderId: number): boolean;
  fetch: typeof fetch;
  allowLocalHttp: boolean;
  now(): number;
  onStateChanged(state: ServicesState): void;
}

export interface ServiceCallRequest {
  service: string;
  op: string;
  args?: unknown;
  callId: string;
}

interface SessionRecord {
  service: string;
  sessionId: string;
  origin: CallOrigin;
  callerKey: string;
  scope: string;
}

/** Text that a forced close sends with the session's closing. */
export const CLOSE_REASONS = {
  frameGone: 'The session closed with its view',
  switchedOff: 'The service was switched off in Moss settings',
  revoked: 'Access was revoked in Moss settings',
} as const;
export type CloseReason = (typeof CLOSE_REASONS)[keyof typeof CLOSE_REASONS];

/**
 * The one authority for host services in main. It enforces, for every call:
 * the service's switch, the operation's consent mode and the caller's grant,
 * session ownership, and the network destinations a service may reach. It
 * closes a caller's sessions when the frame or window goes away, when the
 * person switches the service off, and when the person revokes the grant.
 */
export class ServiceRegistry {
  private readonly hosts = new Map<string, ServiceHost>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly pendingConsent = new Map<string, Promise<boolean>>();
  private readonly releasedFrames = new Set<string>();
  /**
   * Change counters for a service's switch, a caller's grants and a window's
   * page. A call compares them after each wait, so a switch-off, a revoke or a
   * navigation that happens during a consent prompt or a slow open wins.
   */
  private readonly epochs = new Map<string, number>();

  constructor(private readonly b: RegistryBindings) {}

  register(host: ServiceHost): void {
    if (this.hosts.has(host.id)) throw new Error(`Service ${host.id} is already registered`);
    const resourceOps = Object.values(host.ops).filter((o) => o.consent !== 'none');
    if (host.defaultEnabled && resourceOps.some((o) => o.consent !== 'each')) {
      // On by default is only safe when the person still decides every call.
      throw new Error(`Service ${host.id} cannot be on by default: it has grant operations`);
    }
    this.hosts.set(host.id, host);
  }

  describe(): ServiceDescription[] {
    return [...this.hosts.values()].map((h) => ({
      id: h.id,
      name: h.name,
      enabled: this.isEnabled(h.id),
      egress: h.egress,
      ops: Object.entries(h.ops).map(([name, spec]) => ({ name, consent: spec.consent })),
    }));
  }

  isEnabled(service: string): boolean {
    return this.b.store.enabledChoice(service) ?? this.hosts.get(service)?.defaultEnabled ?? false;
  }

  async call(req: ServiceCallRequest, origin: CallOrigin): Promise<unknown> {
    if (req.service === SERVICE_REGISTRY_ID && req.op === 'describe') return this.describe();
    const host = this.hosts.get(req.service);
    if (!host) throw new Error(`Unknown service: ${req.service}`);
    const spec = host.ops[req.op];
    if (!spec) throw new Error(`Unknown operation ${req.op} of service ${req.service}`);
    if (!(spec.callers ?? ['applet', 'moss']).includes(origin.caller.kind)) {
      throw new Error(`${host.name} does not accept calls from a ${origin.caller.kind} caller`);
    }
    const args = spec.parse ? spec.parse(req.args) : req.args;
    const enabled = this.isEnabled(host.id);
    if (spec.consent !== 'none' && !enabled) {
      if (spec.disabledReply) return spec.disabledReply();
      throw new Error(`${host.name} is switched off in Moss settings`);
    }

    const key = callerKey(origin.caller);
    if (spec.session === 'uses' || spec.session === 'closes') {
      this.assertOwnsSession(host.id, args, origin, key);
    }

    const scope = host.scope ? host.scope(req.op, args, origin.caller) : '';
    const epoch = this.epochOf(host.id, key, origin.senderId);
    let egress: Egress = NO_EGRESS;
    if (spec.consent !== 'none') {
      // An `each` operation asks the person itself, with its own UI.
      const destinations =
        spec.consent === 'grant'
          ? await this.authorize(host, spec.requireExistingGrant === true, origin, scope)
          : host.egress === 'remote'
            ? (host.destinations?.(scope) ?? [])
            : [];
      this.assertUnchanged(host, key, origin, epoch);
      if (host.egress === 'remote') {
        egress = createEgress({
          destinations,
          allowLocalHttp: this.b.allowLocalHttp,
          fetch: (input, init) => {
            this.assertUnchanged(host, key, origin, epoch);
            return this.b.fetch(input, init);
          },
        });
      }
    }

    const ctx: HandlerContext = {
      origin,
      callId: req.callId,
      enabled,
      scope,
      egress,
      emit: (event, sessionId) =>
        this.b.sendEvent(origin.senderId, {
          frameKey: origin.frameKey,
          service: host.id,
          sessionId,
          event,
        }),
    };

    if (spec.session === 'closes') {
      try {
        return await host.handle(req.op, args, ctx);
      } finally {
        this.sessions.delete(sessionKey(host.id, (args as { sessionId: string }).sessionId));
      }
    }
    const result = await host.handle(req.op, args, ctx);
    if (spec.session !== 'opens' && spec.consent === 'grant') {
      // A switch-off or a revoke while the host ran wins: the caller does not get the result.
      // `each` operations hand over live resources and stop them on their own path.
      this.assertUnchanged(host, key, origin, epoch);
    }
    if (spec.session === 'opens') {
      const sessionId = (result as { sessionId?: unknown } | undefined)?.sessionId;
      if (typeof sessionId !== 'string') {
        throw new Error(`${host.name} opened a session without a session id`);
      }
      const stale = this.staleReason(host, key, origin, epoch);
      if (stale) {
        await this.closeHostSession(host, sessionId, stale);
        throw new Error(stale);
      }
      this.sessions.set(sessionKey(host.id, sessionId), {
        service: host.id,
        sessionId,
        origin,
        callerKey: key,
        scope,
      });
    }
    return result;
  }

  /** Sends an event to the frame that owns a session. Dropped when the session is gone. */
  emitToSession(service: string, sessionId: string, event: unknown): void {
    const record = this.sessions.get(sessionKey(service, sessionId));
    if (!record) return;
    this.b.sendEvent(record.origin.senderId, {
      frameKey: record.origin.frameKey,
      service,
      sessionId,
      event,
    });
  }

  openSessionCount(service?: string): number {
    return [...this.sessions.values()].filter((s) => service === undefined || s.service === service)
      .length;
  }

  /** The frame went away: close its sessions and refuse sessions still opening for it. */
  async releaseFrame(senderId: number, frameKey: string): Promise<void> {
    this.releasedFrames.add(frameKeyOf(senderId, frameKey));
    // Only opens still in flight need the record; keep the newest ones.
    if (this.releasedFrames.size > MAX_RELEASED_FRAMES) {
      const oldest = this.releasedFrames.values().next().value;
      if (oldest !== undefined) this.releasedFrames.delete(oldest);
    }
    await this.closeWhere(
      (s) => s.origin.senderId === senderId && s.origin.frameKey === frameKey,
      CLOSE_REASONS.frameGone,
    );
  }

  /** The window went away or navigated: close every session it owned. */
  async releaseSender(senderId: number): Promise<void> {
    this.bump(senderEpochKey(senderId));
    for (const key of this.releasedFrames) {
      if (key.startsWith(`${senderId}:`)) this.releasedFrames.delete(key);
    }
    await this.closeWhere((s) => s.origin.senderId === senderId, CLOSE_REASONS.frameGone);
  }

  /** True when the person set the switch, so a migration must not override it. */
  hasExplicitChoice(service: string): boolean {
    return this.b.store.enabledChoice(service) !== undefined;
  }

  async setEnabled(service: string, enabled: boolean): Promise<void> {
    if (!this.hosts.has(service)) throw new Error(`Unknown service: ${service}`);
    this.b.store.setEnabled(service, enabled);
    if (!enabled) this.bump(service);
    if (!enabled) await this.closeWhere((s) => s.service === service, CLOSE_REASONS.switchedOff);
    this.b.onStateChanged(this.state());
  }

  /** Removes the caller's grants (all scopes when scope is undefined) and closes its sessions. */
  async revoke(service: string, callerKeyValue: string, scope?: string): Promise<void> {
    this.b.store.revoke(service, callerKeyValue, scope);
    this.bump(`${service}\0${callerKeyValue}`);
    await this.closeWhere(
      (s) =>
        s.service === service &&
        s.callerKey === callerKeyValue &&
        (scope === undefined || s.scope === scope),
      CLOSE_REASONS.revoked,
    );
    this.b.onStateChanged(this.state());
  }

  /** Records a decision made outside a prompt (migration of stored consents). */
  importGrant(grant: ServiceGrant): void {
    if (this.b.store.find(grant.service, grant.callerKey, grant.scope)) return;
    this.b.store.put(grant);
    this.b.onStateChanged(this.state());
  }

  /** Switches as they take effect (stored choice or default) for every registered service. */
  state(): ServicesState {
    const snapshot = this.b.store.snapshot();
    const enabled: Record<string, boolean> = {};
    for (const id of this.hosts.keys()) enabled[id] = this.isEnabled(id);
    return { enabled, grants: snapshot.grants };
  }

  /**
   * Checks the caller's grant for this scope, asking the person when there is
   * none. Returns the destinations the grant allows. Moss's own UI needs no
   * grant: the person's action in Moss is the consent.
   */
  private async authorize(
    host: ServiceHost,
    requireExisting: boolean,
    origin: CallOrigin,
    scope: string,
  ): Promise<string[]> {
    const destinations = host.egress === 'remote' ? (host.destinations?.(scope) ?? []) : [];
    if (origin.caller.kind === 'moss') return destinations;
    const key = callerKey(origin.caller);
    const existing = this.b.store.find(host.id, key, scope);
    if (existing?.decision === 'denied') {
      throw new Error(`${callerName(origin.caller)} was denied access to ${host.name}`);
    }
    if (existing?.decision === 'granted' && coversAll(existing.destinations, destinations)) {
      return destinations;
    }
    if (requireExisting) {
      throw new Error(`${callerName(origin.caller)} has no access to ${host.name} yet`);
    }
    const pendingKey = `${host.id}\0${key}\0${scope}`;
    let pending = this.pendingConsent.get(pendingKey);
    if (!pending) {
      pending = this.b
        .askConsent(host.consentPrompt(origin.caller, scope, destinations), origin.senderId)
        .then((allowed) => {
          this.b.store.put({
            service: host.id,
            callerKey: key,
            callerName: callerName(origin.caller),
            scope,
            decision: allowed ? 'granted' : 'denied',
            destinations,
            decidedAt: this.b.now(),
          });
          this.b.onStateChanged(this.state());
          return allowed;
        })
        .finally(() => this.pendingConsent.delete(pendingKey));
      this.pendingConsent.set(pendingKey, pending);
    }
    if (!(await pending)) {
      throw new Error(`${callerName(origin.caller)} was denied access to ${host.name}`);
    }
    return destinations;
  }

  private assertOwnsSession(service: string, args: unknown, origin: CallOrigin, key: string): void {
    const sessionId = (args as { sessionId?: unknown } | undefined)?.sessionId;
    const record =
      typeof sessionId === 'string' ? this.sessions.get(sessionKey(service, sessionId)) : undefined;
    if (!record || record.callerKey !== key || record.origin.senderId !== origin.senderId) {
      throw new Error('The session does not exist or belongs to another caller');
    }
  }

  private bump(key: string): void {
    this.epochs.set(key, (this.epochs.get(key) ?? 0) + 1);
  }

  private epochOf(service: string, key: string, senderId: number): string {
    return [service, `${service}\0${key}`, senderEpochKey(senderId)]
      .map((k) => this.epochs.get(k) ?? 0)
      .join(':');
  }

  /** Why a call that started at `epoch` may no longer go on, if it may not. */
  private staleReason(
    host: ServiceHost,
    key: string,
    origin: CallOrigin,
    epoch: string,
  ): CloseReason | undefined {
    const [service, caller, sender] = epoch.split(':');
    const [nowService, nowCaller, nowSender] = this.epochOf(host.id, key, origin.senderId).split(
      ':',
    );
    const needsSwitch = Object.values(host.ops).some((o) => o.consent !== 'none');
    if (service !== nowService || (needsSwitch && !this.isEnabled(host.id))) {
      return CLOSE_REASONS.switchedOff;
    }
    if (caller !== nowCaller) return CLOSE_REASONS.revoked;
    if (
      sender !== nowSender ||
      !this.b.isSenderAlive(origin.senderId) ||
      this.releasedFrames.has(frameKeyOf(origin.senderId, origin.frameKey))
    ) {
      return CLOSE_REASONS.frameGone;
    }
    return undefined;
  }

  private assertUnchanged(host: ServiceHost, key: string, origin: CallOrigin, epoch: string): void {
    const stale = this.staleReason(host, key, origin, epoch);
    if (stale) throw new Error(stale);
  }

  private async closeWhere(
    match: (s: SessionRecord) => boolean,
    reason: CloseReason,
  ): Promise<void> {
    const doomed = [...this.sessions.values()].filter(match);
    await Promise.all(
      doomed.map(async (s) => {
        // The record stays until the host has closed, so the host can still
        // deliver the session's last events (for example the error that tells
        // the tool why it closed).
        const host = this.hosts.get(s.service);
        if (host) await this.closeHostSession(host, s.sessionId, reason);
        this.sessions.delete(sessionKey(s.service, s.sessionId));
      }),
    );
  }

  private async closeHostSession(
    host: ServiceHost,
    sessionId: string,
    reason: CloseReason,
  ): Promise<void> {
    try {
      await host.closeSession?.(sessionId, reason);
    } catch (e) {
      console.warn(`[services] closing ${host.id} session ${sessionId} failed`, e);
    }
  }
}

const MAX_RELEASED_FRAMES = 1000;

function sessionKey(service: string, sessionId: string): string {
  return `${service}\0${sessionId}`;
}

function senderEpochKey(senderId: number): string {
  return `sender:${senderId}`;
}

function frameKeyOf(senderId: number, frameKey: string): string {
  return `${senderId}:${frameKey}`;
}

function coversAll(granted: string[], needed: string[]): boolean {
  const have = new Set(granted.map(normalizeOrigin));
  return needed.every((d) => have.has(normalizeOrigin(d)));
}

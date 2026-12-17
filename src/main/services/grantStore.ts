import type { ServiceGrant, ServicesState } from './types';

/** File access for the store, injectable for tests. */
export interface GrantStoreFile {
  read(): string | undefined;
  write(contents: string): void;
}

interface StoredState {
  v: 1;
  enabled: Record<string, boolean>;
  grants: ServiceGrant[];
}

/**
 * The person's service switches and grants, owned by main and kept in one
 * JSON file. A switch that was never set has the service's default. A file that cannot be read
 * or parsed counts as empty, so a damaged file can only remove permissions.
 */
export class GrantStore {
  private state: StoredState;

  constructor(private readonly file: GrantStoreFile) {
    this.state = parse(file.read());
  }

  /** The person's explicit choice, or undefined when they never set the switch. */
  enabledChoice(service: string): boolean | undefined {
    return this.state.enabled[service];
  }

  setEnabled(service: string, enabled: boolean): void {
    this.state.enabled[service] = enabled;
    this.save();
  }

  find(service: string, callerKey: string, scope: string): ServiceGrant | undefined {
    return this.state.grants.find(
      (g) => g.service === service && g.callerKey === callerKey && g.scope === scope,
    );
  }

  put(grant: ServiceGrant): void {
    this.state.grants = this.state.grants.filter(
      (g) =>
        !(
          g.service === grant.service &&
          g.callerKey === grant.callerKey &&
          g.scope === grant.scope
        ),
    );
    this.state.grants.push(grant);
    this.save();
  }

  /** Removes the matching grants; scope undefined removes every scope. Returns what it removed. */
  revoke(service: string, callerKey: string, scope?: string): ServiceGrant[] {
    const removed: ServiceGrant[] = [];
    this.state.grants = this.state.grants.filter((g) => {
      const hit =
        g.service === service &&
        g.callerKey === callerKey &&
        (scope === undefined || g.scope === scope);
      if (hit) removed.push(g);
      return !hit;
    });
    if (removed.length > 0) this.save();
    return removed;
  }

  snapshot(): ServicesState {
    return { enabled: { ...this.state.enabled }, grants: this.state.grants.map((g) => ({ ...g })) };
  }

  private save(): void {
    this.file.write(JSON.stringify(this.state, null, 2));
  }
}

function parse(raw: string | undefined): StoredState {
  const empty: StoredState = { v: 1, enabled: {}, grants: [] };
  if (!raw) return empty;
  try {
    const data = JSON.parse(raw);
    if (data?.v !== 1 || typeof data.enabled !== 'object' || !Array.isArray(data.grants)) {
      return empty;
    }
    const enabled: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(data.enabled)) if (typeof v === 'boolean') enabled[k] = v;
    const grants = (data.grants as unknown[]).filter(isGrant);
    return { v: 1, enabled, grants };
  } catch {
    return empty;
  }
}

function isGrant(g: unknown): g is ServiceGrant {
  if (typeof g !== 'object' || g === null) return false;
  const r = g as Record<string, unknown>;
  return (
    typeof r.service === 'string' &&
    typeof r.callerKey === 'string' &&
    typeof r.callerName === 'string' &&
    typeof r.scope === 'string' &&
    (r.decision === 'granted' || r.decision === 'denied') &&
    Array.isArray(r.destinations) &&
    r.destinations.every((d) => typeof d === 'string') &&
    typeof r.decidedAt === 'number'
  );
}

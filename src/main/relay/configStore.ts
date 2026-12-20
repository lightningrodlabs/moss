import type { RelayConfig } from '@theweave/turn-broker-client';

export interface GroupRelay {
  mossGroupId: string;
  config: RelayConfig;
  /** 39-byte AgentPubKey of this person in the group. */
  agentPubKey: Uint8Array;
  /** The group's name, for the consent prompt. */
  groupName?: string;
}

/**
 * The relay record of each group, as the renderer reads it from the group's
 * metadata. Held in memory: the renderer sets it again at every start. A
 * changed record is stored as a new object, so state derived from a record
 * (cached credentials) goes with it; an equal one keeps the existing object.
 */
export class RelayConfigStore {
  private readonly relays = new Map<string, GroupRelay>();

  /** True when the broker origin changed or the relay was removed. */
  set(mossGroupId: string, relay: Omit<GroupRelay, 'mossGroupId'> | undefined): boolean {
    const previous = this.relays.get(mossGroupId);
    if (!relay) {
      this.relays.delete(mossGroupId);
      return previous !== undefined;
    }
    if (previous && sameRelay(previous, relay)) {
      // A new name changes no access, so it keeps the cached credentials.
      previous.groupName = relay.groupName;
      return false;
    }
    this.relays.set(mossGroupId, { mossGroupId, ...relay });
    return previous !== undefined && brokerOrigin(previous) !== brokerOrigin(relay);
  }

  get(mossGroupId: string): GroupRelay | undefined {
    return this.relays.get(mossGroupId);
  }

  list(): Array<{ mossGroupId: string; brokerOrigin: string; label?: string }> {
    return [...this.relays.values()].map((r) => ({
      mossGroupId: r.mossGroupId,
      brokerOrigin: brokerOrigin(r),
      ...(r.config.label !== undefined ? { label: r.config.label } : {}),
    }));
  }
}

export function brokerOrigin(relay: { config: RelayConfig }): string {
  return new URL(relay.config.brokerUrl).origin;
}

function sameRelay(a: GroupRelay, b: Omit<GroupRelay, 'mossGroupId'>): boolean {
  return (
    JSON.stringify(a.config) === JSON.stringify(b.config) &&
    a.agentPubKey.length === b.agentPubKey.length &&
    a.agentPubKey.every((byte, i) => byte === b.agentPubKey[i])
  );
}

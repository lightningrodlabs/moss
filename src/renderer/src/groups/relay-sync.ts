import type { RelayConfig } from '@theweave/turn-broker-client';
import type { GroupClient } from '@theweave/group-client';

import { isDevModeEnabled } from '../electron-api.js';

export interface RelaySyncDeps {
  getGroupRelay(): Promise<RelayConfig | undefined>;
  push(
    mossGroupId: string,
    relay: { config: RelayConfig; agentPubKey: Uint8Array } | undefined,
  ): Promise<void>;
}

/** Reads the group's record and gives it to main. A read failure leaves main's copy as it is. */
export async function syncGroupRelay(
  mossGroupId: string,
  agentPubKey: Uint8Array,
  deps: RelaySyncDeps,
): Promise<void> {
  let config: RelayConfig | undefined;
  try {
    config = await deps.getGroupRelay();
  } catch (e) {
    console.warn(`Could not read the relay record of group ${mossGroupId}:`, e);
    return;
  }
  await deps.push(mossGroupId, config ? { config, agentPubKey } : undefined);
}

/**
 * Syncs one group through its client and main's IPC. `local` reads only what
 * this node already holds; the Relay page asks the network.
 */
export async function syncGroupClientRelay(
  mossGroupId: string,
  groupClient: Pick<GroupClient, 'getGroupRelay' | 'myPubKey'>,
  local = true,
): Promise<RelayConfig | undefined> {
  let read: RelayConfig | undefined;
  await syncGroupRelay(mossGroupId, groupClient.myPubKey, {
    getGroupRelay: async () => {
      read = await groupClient.getGroupRelay(local, { allowLocalHttp: await isDevModeEnabled() });
      return read;
    },
    push: (id, relay) => window.electronAPI.relayConfigSet(id, relay),
  });
  return read;
}

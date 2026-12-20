import type { RelayConfig } from '@theweave/turn-broker-client';
import type { GroupClient } from '@theweave/group-client';

import { isDevModeEnabled } from '../electron-api.js';

export interface RelaySyncDeps {
  getGroupRelay(): Promise<RelayConfig | undefined>;
  getGroupName(): Promise<string | undefined>;
  push(
    mossGroupId: string,
    relay: { config: RelayConfig; agentPubKey: Uint8Array; groupName?: string } | undefined,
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
  if (!config) {
    await deps.push(mossGroupId, undefined);
    return;
  }
  // The name only labels the consent prompt, so the record goes to main without it.
  const groupName = await deps.getGroupName().catch(() => undefined);
  await deps.push(mossGroupId, { config, agentPubKey, ...(groupName ? { groupName } : {}) });
}

/**
 * Syncs one group through its client and main's IPC. `local` reads only what
 * this node already holds; the Relay page asks the network.
 */
export async function syncGroupClientRelay(
  mossGroupId: string,
  groupClient: Pick<GroupClient, 'getGroupRelay' | 'getGroupProfile' | 'myPubKey'>,
  local = true,
): Promise<RelayConfig | undefined> {
  let read: RelayConfig | undefined;
  await syncGroupRelay(mossGroupId, groupClient.myPubKey, {
    getGroupRelay: async () => {
      read = await groupClient.getGroupRelay(local, { allowLocalHttp: await isDevModeEnabled() });
      return read;
    },
    getGroupName: async () => (await groupClient.getGroupProfile(true))?.entry.name,
    push: (id, relay) => window.electronAPI.relayConfigSet(id, relay),
  });
  return read;
}

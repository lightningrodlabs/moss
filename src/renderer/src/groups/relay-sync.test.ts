import { describe, expect, it, vi } from 'vitest';
import type { RelayConfig } from '@theweave/turn-broker-client';

import { syncGroupRelay, type RelaySyncDeps } from './relay-sync';

const config: RelayConfig = {
  version: 1,
  brokerUrl: 'https://b.example',
  groupId: 'g1',
  token: 't',
};
const agentPubKey = new Uint8Array(39).fill(7);

function deps(read: () => Promise<RelayConfig | undefined>) {
  const push = vi.fn<RelaySyncDeps['push']>(async () => undefined);
  return { getGroupRelay: read, getGroupName: async () => 'Tennis Club', push };
}

describe('syncGroupRelay', () => {
  it('pushes the group record with the agent key', async () => {
    const d = deps(async () => config);
    await syncGroupRelay('group-a', agentPubKey, d);
    expect(d.push).toHaveBeenCalledWith('group-a', {
      config,
      agentPubKey,
      groupName: 'Tennis Club',
    });
  });

  it('pushes undefined when the group has no record', async () => {
    const d = deps(async () => undefined);
    await syncGroupRelay('group-a', agentPubKey, d);
    expect(d.push).toHaveBeenCalledWith('group-a', undefined);
  });

  it('pushes the record without a name when the name cannot be read', async () => {
    const d = {
      ...deps(async () => config),
      getGroupName: async () => {
        throw new Error('offline');
      },
    };
    await syncGroupRelay('group-a', agentPubKey, d);
    expect(d.push).toHaveBeenCalledWith('group-a', { config, agentPubKey });
  });

  it('does not push when the read fails', async () => {
    const d = deps(async () => {
      throw new Error('offline');
    });
    await syncGroupRelay('group-a', agentPubKey, d);
    expect(d.push).not.toHaveBeenCalled();
  });
});

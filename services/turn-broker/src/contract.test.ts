import { describe, expect, it } from 'vitest';
import {
  BrokerError,
  requestIceServers,
  type BrokerClientDeps,
  type RelayConfig,
} from '../../../libs/turn-broker-client/src/index';

import { createBroker } from './handler';
import { coturnProvider } from './providers';
import { memoryStorage, type GroupRecord } from './storage';

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const BASE = 'https://broker.example.org';
const CONFIG: RelayConfig = { version: 1, brokerUrl: BASE, groupId: 'g1', token: 'tok' };

async function setup(group: Partial<GroupRecord> = {}) {
  const storage = memoryStorage(() => NOW);
  await storage.putGroup({
    id: 'g1',
    token: 'tok',
    blocked: [],
    dailyQuotaPerAgent: 20,
    ...group,
  });
  const broker = createBroker({
    storage,
    provider: coturnProvider({ secret: 'coturn-secret', urls: ['turn:t.example.org'], now: () => NOW }),
    adminKey: 'admin-key-0123456789',
    now: () => NOW,
    maxTtl: 86400,
  });
  const pair = (await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const agent = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const deps: BrokerClientDeps = {
    fetch: (url, init) => broker(new Request(url, init)),
    sign: async (digest) => new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, digest)),
    agent,
    now: () => NOW,
    randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
  };
  return { deps, agentId: Buffer.from(agent).toString('base64url'), storage };
}

async function reasonOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    if (e instanceof BrokerError) return e.reason;
    throw e;
  }
  return undefined;
}

describe('client against the broker', () => {
  it('returns coturn credentials', async () => {
    const { deps } = await setup();
    const reply = await requestIceServers(CONFIG, deps, 3600);
    expect(reply.iceServers[0].urls).toEqual(['turn:t.example.org']);
    expect(reply.iceServers[0].username).toMatch(/^\d+:/);
    expect(reply.iceServers[0].credential).toBeTruthy();
    expect(reply.expiresAt).toBe(NOW + 3600_000);
  });

  it('maps a blocked agent to blocked', async () => {
    const { deps, agentId, storage } = await setup();
    await storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [agentId],
      dailyQuotaPerAgent: 20,
    });
    expect(await reasonOf(requestIceServers(CONFIG, deps))).toBe('blocked');
  });

  it('maps a past paidUntil to payment', async () => {
    const { deps } = await setup({ paidUntil: NOW - 1 });
    expect(await reasonOf(requestIceServers(CONFIG, deps))).toBe('payment');
  });

  it('maps an exhausted quota to quota', async () => {
    const { deps } = await setup({ dailyQuotaPerAgent: 1 });
    await requestIceServers(CONFIG, deps);
    expect(await reasonOf(requestIceServers(CONFIG, deps))).toBe('quota');
  });
});

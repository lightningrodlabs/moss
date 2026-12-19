import { beforeEach, describe, expect, it } from 'vitest';

import type { BrokerStorage, GroupRecord } from './storage';

const GROUP: GroupRecord = {
  id: 'g1',
  token: 'tok',
  blocked: ['a1'],
  dailyQuotaPerAgent: 5,
  paidUntil: 1234,
};

/** Behavior every BrokerStorage implementation must share. `now` is the clock the store reads. */
export function storageSuite(
  name: string,
  make: () => Promise<{ storage: BrokerStorage; clock: { now: number } }>,
): void {
  describe(`storage: ${name}`, () => {
    let storage: BrokerStorage;
    let clock: { now: number };
    beforeEach(async () => {
      ({ storage, clock } = await make());
    });

    it('round-trips a group and returns undefined for an unknown one', async () => {
      expect(await storage.getGroup('g1')).toBeUndefined();
      await storage.putGroup(GROUP);
      expect(await storage.getGroup('g1')).toEqual(GROUP);
    });

    it('claims a nonce once, and again after it expires', async () => {
      expect(await storage.claimNonce('g1', 'n1', clock.now + 1000)).toBe(true);
      expect(await storage.claimNonce('g1', 'n1', clock.now + 1000)).toBe(false);
      expect(await storage.claimNonce('g2', 'n1', clock.now + 1000)).toBe(true);
      clock.now += 2000;
      expect(await storage.claimNonce('g1', 'n1', clock.now + 1000)).toBe(true);
    });

    it('counts mints per agent and releases without going below zero', async () => {
      expect(await storage.countMint('g1', 'a1', '2026-12-18')).toBe(1);
      expect(await storage.countMint('g1', 'a1', '2026-12-18')).toBe(2);
      expect(await storage.countMint('g1', 'a2', '2026-12-18')).toBe(1);
      await storage.releaseMint('g1', 'a1', '2026-12-18');
      expect(await storage.countMint('g1', 'a1', '2026-12-18')).toBe(2);
      await storage.releaseMint('g1', 'a2', '2026-12-18');
      await storage.releaseMint('g1', 'a2', '2026-12-18');
      expect(await storage.countMint('g1', 'a2', '2026-12-18')).toBe(1);
    });

    it('reports usage by day', async () => {
      await storage.countMint('g1', 'a1', '2026-12-18');
      await storage.countMint('g1', 'a1', '2026-12-18');
      await storage.countMint('g1', 'a2', '2026-12-18');
      await storage.countMint('g1', 'a1', '2026-12-19');
      expect(await storage.usage('g1', '2026-12-18')).toEqual({ a1: 2, a2: 1 });
      expect(await storage.usage('g1', '2026-12-19')).toEqual({ a1: 1 });
      expect(await storage.usage('g1', '2026-12-20')).toEqual({});
    });
  });
}

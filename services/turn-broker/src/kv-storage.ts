import type { BrokerStorage, GroupRecord } from './storage.js';

/** The part of a Workers KV namespace the broker uses. */
export interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

// KV rejects a TTL under 60 seconds.
const MIN_KV_TTL_SECONDS = 60;
// Daily counts are only read for the current day and the day before it.
const COUNT_TTL_SECONDS = 3 * 86_400;

/**
 * Storage on Workers KV. KV has no atomic increment and is eventually
 * consistent, so quota counts and nonce claims are approximate when several
 * Worker isolates serve requests at once: a burst can slip past a quota by a
 * few credentials, and a replay inside the clock window can win a race. A
 * Durable Object store is the way to make them exact.
 */
export function kvStorage(kv: KvLike, now: () => number = Date.now): BrokerStorage {
  const groupKey = (id: string) => `group:${id}`;
  const nonceKey = (g: string, n: string) => `nonce:${g}:${n}`;
  const countKey = (g: string, day: string) => `count:${g}:${day}`;

  async function readCounts(g: string, day: string): Promise<Record<string, number>> {
    const raw = await kv.get(countKey(g, day));
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  }
  function writeCounts(g: string, day: string, counts: Record<string, number>): Promise<void> {
    return kv.put(countKey(g, day), JSON.stringify(counts), { expirationTtl: COUNT_TTL_SECONDS });
  }

  return {
    async getGroup(id) {
      const raw = await kv.get(groupKey(id));
      return raw ? (JSON.parse(raw) as GroupRecord) : undefined;
    },
    async putGroup(group) {
      await kv.put(groupKey(group.id), JSON.stringify(group));
    },
    async claimNonce(groupId, nonce, expiresAt) {
      const key = nonceKey(groupId, nonce);
      const existing = await kv.get(key);
      if (existing !== null && Number(existing) > now()) return false;
      const ttl = Math.max(MIN_KV_TTL_SECONDS, Math.ceil((expiresAt - now()) / 1000));
      await kv.put(key, String(expiresAt), { expirationTtl: ttl });
      return true;
    },
    async countMint(groupId, agent, day) {
      const counts = await readCounts(groupId, day);
      const next = (counts[agent] ?? 0) + 1;
      counts[agent] = next;
      await writeCounts(groupId, day, counts);
      return next;
    },
    async releaseMint(groupId, agent, day) {
      const counts = await readCounts(groupId, day);
      const n = counts[agent] ?? 0;
      if (n === 0) return;
      if (n === 1) delete counts[agent];
      else counts[agent] = n - 1;
      await writeCounts(groupId, day, counts);
    },
    async usage(groupId, day) {
      return readCounts(groupId, day);
    },
  };
}

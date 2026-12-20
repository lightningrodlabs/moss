export interface GroupRecord {
  id: string;
  token: string;
  /** Agent keys, base64url. */
  blocked: string[];
  /** Credentials one agent may mint per UTC day. */
  dailyQuotaPerAgent: number;
  /** Credentials the whole group may mint per UTC day. Undefined means the broker default. */
  dailyQuotaPerGroup?: number;
  /** Epoch ms. Undefined means the group needs no payment. */
  paidUntil?: number;
}

export interface BrokerStorage {
  getGroup(id: string): Promise<GroupRecord | undefined>;
  putGroup(group: GroupRecord): Promise<void>;
  /** Records the nonce. Resolves false when it was already recorded and has not expired. */
  claimNonce(groupId: string, nonce: string, expiresAt: number): Promise<boolean>;
  /** Adds one to the agent's count for the day and resolves with the new count. */
  countMint(groupId: string, agent: string, day: string): Promise<number>;
  /** Gives back one reserved count, never below zero. */
  releaseMint(groupId: string, agent: string, day: string): Promise<void>;
  usage(groupId: string, day: string): Promise<Record<string, number>>;
}

/** In-process storage for tests and single-instance runs. `now` decides when a nonce has expired. */
export function memoryStorage(now: () => number = Date.now): BrokerStorage {
  const groups = new Map<string, GroupRecord>();
  const nonces = new Map<string, number>();
  const counts = new Map<string, Map<string, number>>();
  return {
    async getGroup(id) {
      const g = groups.get(id);
      return g && { ...g, blocked: [...g.blocked] };
    },
    async putGroup(group) {
      groups.set(group.id, { ...group, blocked: [...group.blocked] });
    },
    async claimNonce(groupId, nonce, expiresAt) {
      const t = now();
      for (const [k, exp] of nonces) if (exp <= t) nonces.delete(k);
      const key = `${groupId}\n${nonce}`;
      if (nonces.has(key)) return false;
      nonces.set(key, expiresAt);
      return true;
    },
    async countMint(groupId, agent, day) {
      const key = `${groupId}\n${day}`;
      let perAgent = counts.get(key);
      if (!perAgent) counts.set(key, (perAgent = new Map()));
      const next = (perAgent.get(agent) ?? 0) + 1;
      perAgent.set(agent, next);
      return next;
    },
    async releaseMint(groupId, agent, day) {
      const perAgent = counts.get(`${groupId}\n${day}`);
      const n = perAgent?.get(agent) ?? 0;
      if (!perAgent || n === 0) return;
      if (n === 1) perAgent.delete(agent);
      else perAgent.set(agent, n - 1);
    },
    async usage(groupId, day) {
      return Object.fromEntries(counts.get(`${groupId}\n${day}`) ?? []);
    },
  };
}

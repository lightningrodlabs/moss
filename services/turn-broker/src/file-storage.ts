import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { BrokerStorage, GroupRecord } from './storage.js';

interface FileState {
  groups: Record<string, GroupRecord>;
  /** `<groupId>\n<nonce>` to the epoch ms at which the nonce may be forgotten. */
  nonces: Record<string, number>;
  /** `<groupId>\n<day>` to per-agent counts. */
  counts: Record<string, Record<string, number>>;
}

/**
 * Storage in one JSON file for a single-process broker. Every change is
 * written to a temp file and renamed over the real one, so a crash never
 * leaves a half-written file. Changes are applied one at a time.
 */
export function fileStorage(path: string, now: () => number = Date.now): BrokerStorage {
  let state: FileState | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<FileState> {
    if (state) return state;
    try {
      const raw = JSON.parse(await readFile(path, 'utf8')) as Partial<FileState>;
      state = { groups: raw.groups ?? {}, nonces: raw.nonces ?? {}, counts: raw.counts ?? {} };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      state = { groups: {}, nonces: {}, counts: {} };
    }
    return state;
  }

  async function save(s: FileState): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(s));
    await rename(tmp, path);
  }

  /** Runs `fn` after every earlier change, then saves when it reports a change. */
  function change<T>(fn: (s: FileState) => { value: T; dirty: boolean }): Promise<T> {
    const run = queue.then(async () => {
      const s = await load();
      const { value, dirty } = fn(s);
      if (dirty) await save(s);
      return value;
    });
    queue = run.catch(() => undefined);
    return run;
  }

  return {
    getGroup: (id) =>
      change((s) => {
        const g = s.groups[id];
        return { value: g && { ...g, blocked: [...g.blocked] }, dirty: false };
      }),
    putGroup: (group) =>
      change((s) => {
        s.groups[group.id] = { ...group, blocked: [...group.blocked] };
        return { value: undefined, dirty: true };
      }),
    claimNonce: (groupId, nonce, expiresAt) =>
      change((s) => {
        const t = now();
        for (const [k, exp] of Object.entries(s.nonces)) if (exp <= t) delete s.nonces[k];
        const key = `${groupId}\n${nonce}`;
        if (key in s.nonces) return { value: false, dirty: false };
        s.nonces[key] = expiresAt;
        return { value: true, dirty: true };
      }),
    countMint: (groupId, agent, day) =>
      change((s) => {
        const perAgent = (s.counts[`${groupId}\n${day}`] ??= {});
        const next = (perAgent[agent] ?? 0) + 1;
        perAgent[agent] = next;
        return { value: next, dirty: true };
      }),
    releaseMint: (groupId, agent, day) =>
      change((s) => {
        const perAgent = s.counts[`${groupId}\n${day}`];
        const n = perAgent?.[agent] ?? 0;
        if (!perAgent || n === 0) return { value: undefined, dirty: false };
        if (n === 1) delete perAgent[agent];
        else perAgent[agent] = n - 1;
        return { value: undefined, dirty: true };
      }),
    usage: (groupId, day) =>
      change((s) => ({ value: { ...(s.counts[`${groupId}\n${day}`] ?? {}) }, dirty: false })),
  };
}

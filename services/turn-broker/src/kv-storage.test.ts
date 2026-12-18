import { storageSuite } from './storage-suite';
import { kvStorage, type KvLike } from './kv-storage';

function mapKv(): KvLike {
  const m = new Map<string, string>();
  return {
    async get(key) {
      return m.get(key) ?? null;
    },
    async put(key, value) {
      m.set(key, value);
    },
  };
}

storageSuite('kv', async () => {
  const clock = { now: 1_000_000 };
  return { storage: kvStorage(mapKv(), () => clock.now), clock };
});

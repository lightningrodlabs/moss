import { describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../persisted-store.js';
import { FOYER_RETENTION_MS } from './foyer-history.js';
import { foyerHistoryStorage, removeExpiredFoyerHistories } from './foyer-history-storage.js';

function memoryStore(): KeyValueStore {
  const map = new Map<string, unknown>();
  return {
    getItem: <T>(key: string) => map.get(key) as T | undefined,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    keys: () => Array.from(map.keys()),
  };
}

describe('removeExpiredFoyerHistories', () => {
  it('removes only the histories that cannot hold an unexpired message', () => {
    const now = 1_700_000_000_000;
    const store = memoryStore();
    const images = {
      put: vi.fn(async () => {}),
      get: vi.fn(async () => undefined),
      keepOnly: vi.fn(async () => {}),
      prepare: vi.fn(() => {}),
    };
    const empty = { messages: [], acks: [], cuts: [] };
    const old = foyerHistoryStorage(store, images, 'old');
    old.save(empty);
    old.saveLastAlive(now - FOYER_RETENTION_MS - 1);
    const recent = foyerHistoryStorage(store, images, 'recent');
    recent.save(empty);
    recent.saveLastAlive(now - 1000);

    removeExpiredFoyerHistories(store, images, now);

    expect(old.load()).toBeUndefined();
    expect(old.loadLastAlive()).toBeUndefined();
    expect(recent.load()).toEqual(empty);
    expect(images.keepOnly.mock.calls).toEqual([['old', []]]);
  });
});

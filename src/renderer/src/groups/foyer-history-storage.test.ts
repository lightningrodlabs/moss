import { describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../persisted-store.js';
import { DAY_MS } from './foyer-history.js';
import {
  foyerHistoryStorage,
  foyerRetentionDays,
  removeExpiredFoyerHistories,
  setFoyerRetentionDays,
} from './foyer-history-storage.js';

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

const imageStore = () => ({
  put: vi.fn(async () => {}),
  get: vi.fn(async () => undefined),
  keepOnly: vi.fn(async () => {}),
  prepare: vi.fn(() => {}),
});

describe('foyerRetentionDays', () => {
  it('is one day until the user picks another number, for each group', () => {
    const store = memoryStore();
    setFoyerRetentionDays(store, 'a', 7);
    expect(foyerRetentionDays(store, 'a')).toBe(7);
    expect(foyerRetentionDays(store, 'b')).toBe(1);
    expect(foyerHistoryStorage(store, imageStore(), 'a').retentionDays()).toBe(7);
  });

  it('stays between 1 and 30 days', () => {
    const store = memoryStore();
    const stored = (days: number) => {
      setFoyerRetentionDays(store, 'a', days);
      return foyerRetentionDays(store, 'a');
    };
    expect([0, 31, 2.5, NaN].map(stored)).toEqual([1, 30, 2, 1]);
  });
});

describe('removeExpiredFoyerHistories', () => {
  it('removes only the histories that cannot hold an unexpired message', () => {
    const now = 1_700_000_000_000;
    const store = memoryStore();
    const images = imageStore();
    const empty = { messages: [], acks: [], cuts: [] };
    const old = foyerHistoryStorage(store, images, 'old');
    old.save(empty);
    old.saveLastAlive(now - DAY_MS - 1);
    const recent = foyerHistoryStorage(store, images, 'recent');
    recent.save(empty);
    recent.saveLastAlive(now - 1000);

    removeExpiredFoyerHistories(store, images, now);

    expect(old.load()).toBeUndefined();
    expect(old.loadLastAlive()).toBeUndefined();
    expect(recent.load()).toEqual(empty);
    expect(images.keepOnly.mock.calls).toEqual([['old', []]]);
  });

  it('keeps a history for as long as its group is set to', () => {
    const now = 1_700_000_000_000;
    const store = memoryStore();
    const history = foyerHistoryStorage(store, imageStore(), 'a');
    setFoyerRetentionDays(store, 'a', 3);
    history.saveLastAlive(now - 2 * DAY_MS);
    removeExpiredFoyerHistories(store, imageStore(), now);
    expect(history.loadLastAlive()).toBeDefined();
    removeExpiredFoyerHistories(store, imageStore(), now + DAY_MS + 1);
    expect(history.loadLastAlive()).toBeUndefined();
  });
});

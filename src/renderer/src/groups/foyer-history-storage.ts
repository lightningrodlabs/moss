import type { DnaHashB64 } from '@holochain/client';
import type { KeyValueStore } from '../persisted-store.js';
import type { FoyerImageStore } from './foyer-image-store.js';
import {
  DAY_MS,
  DEFAULT_RETENTION_DAYS,
  type FoyerHistoryStorage,
  MAX_RETENTION_DAYS,
  type StoredFoyer,
} from './foyer-history.js';

const HISTORY_PREFIX = 'foyerHistory#';
/** The last sign of life has its own key because it is written every few seconds. */
const ALIVE_PREFIX = 'foyerLastAlive#';
const RETENTION_PREFIX = 'foyerRetentionDays#';

export function foyerRetentionDays(store: KeyValueStore, groupDnaHash: DnaHashB64): number {
  const days = Math.floor(
    store.getItem<number>(`${RETENTION_PREFIX}${groupDnaHash}`) || DEFAULT_RETENTION_DAYS,
  );
  return Math.min(Math.max(days, 1), MAX_RETENTION_DAYS);
}

export function setFoyerRetentionDays(
  store: KeyValueStore,
  groupDnaHash: DnaHashB64,
  days: number,
) {
  store.setItem(`${RETENTION_PREFIX}${groupDnaHash}`, days);
}

export function foyerHistoryStorage(
  store: KeyValueStore,
  images: FoyerImageStore,
  groupDnaHash: DnaHashB64,
): FoyerHistoryStorage {
  const historyKey = `${HISTORY_PREFIX}${groupDnaHash}`;
  const aliveKey = `${ALIVE_PREFIX}${groupDnaHash}`;
  return {
    load: () => store.getItem<StoredFoyer>(historyKey),
    save: (value) => store.setItem(historyKey, value),
    loadLastAlive: () => store.getItem<number>(aliveKey),
    saveLastAlive: (value) => store.setItem(aliveKey, value),
    retentionDays: () => foyerRetentionDays(store, groupDnaHash),
    images: {
      put: (created, image) => images.put(groupDnaHash, created, image),
      get: (created) => images.get(groupDnaHash, created),
      keepOnly: (created) => images.keepOnly(groupDnaHash, created),
    },
  };
}

export function removeFoyerHistory(
  store: KeyValueStore,
  images: FoyerImageStore,
  groupDnaHash: DnaHashB64,
) {
  store.removeItem(`${HISTORY_PREFIX}${groupDnaHash}`);
  store.removeItem(`${ALIVE_PREFIX}${groupDnaHash}`);
  images
    .keepOnly(groupDnaHash, [])
    .catch((e) => console.warn('Failed to remove the images of a foyer:', e));
}

/**
 * Removes the history of each foyer that was last alive too long ago to have
 * an unexpired message. This covers disabled groups, which have no running
 * foyer that expires its own messages.
 */
export function removeExpiredFoyerHistories(
  store: KeyValueStore,
  images: FoyerImageStore,
  now: number = Date.now(),
) {
  for (const key of store.keys()) {
    if (!key.startsWith(ALIVE_PREFIX)) continue;
    const groupDnaHash = key.slice(ALIVE_PREFIX.length);
    const lastAlive = store.getItem<number>(key);
    const retentionMs = foyerRetentionDays(store, groupDnaHash) * DAY_MS;
    if (lastAlive === undefined || now - lastAlive > retentionMs) {
      removeFoyerHistory(store, images, groupDnaHash);
    }
  }
}

import type { DnaHashB64 } from '@holochain/client';
import type { KeyValueStore } from '../persisted-store.js';
import { FOYER_RETENTION_MS, type FoyerHistoryStorage, type StoredFoyer } from './foyer-history.js';

const HISTORY_PREFIX = 'foyerHistory#';
/** The last sign of life has its own key because it is written every few seconds. */
const ALIVE_PREFIX = 'foyerLastAlive#';

export function foyerHistoryStorage(
  store: KeyValueStore,
  groupDnaHash: DnaHashB64,
): FoyerHistoryStorage {
  const historyKey = `${HISTORY_PREFIX}${groupDnaHash}`;
  const aliveKey = `${ALIVE_PREFIX}${groupDnaHash}`;
  return {
    load: () => store.getItem<StoredFoyer>(historyKey),
    save: (value) => store.setItem(historyKey, value),
    loadLastAlive: () => store.getItem<number>(aliveKey),
    saveLastAlive: (value) => store.setItem(aliveKey, value),
  };
}

export function removeFoyerHistory(store: KeyValueStore, groupDnaHash: DnaHashB64) {
  store.removeItem(`${HISTORY_PREFIX}${groupDnaHash}`);
  store.removeItem(`${ALIVE_PREFIX}${groupDnaHash}`);
}

/**
 * Removes the history of each foyer that was last alive too long ago to have
 * an unexpired message. This covers disabled groups, which have no running
 * foyer that expires its own messages.
 */
export function removeExpiredFoyerHistories(store: KeyValueStore, now: number = Date.now()) {
  for (const key of store.keys()) {
    if (!key.startsWith(ALIVE_PREFIX)) continue;
    const lastAlive = store.getItem<number>(key);
    if (lastAlive === undefined || now - lastAlive > FOYER_RETENTION_MS) {
      removeFoyerHistory(store, key.slice(ALIVE_PREFIX.length));
    }
  }
}

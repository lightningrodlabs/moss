import type { DnaHash } from '@holochain/client';
import type { FoyerStore } from './foyer.js';

type FoyerOwner = { isCleanedUp: boolean; foyerReady: Promise<FoyerStore> };

const RETRY_MS = 200;
const GIVE_UP_AFTER_MS = 30_000;

/**
 * The foyer of a group that is in use now. Moss replaces its group stores when
 * groups or Tools change; what goes into a replaced foyer is not kept, and a
 * new foyer needs a moment to load.
 */
export async function liveFoyer(
  groupStore: (groupDnaHash: DnaHash) => Promise<FoyerOwner | undefined>,
  groupDnaHash: DnaHash,
): Promise<FoyerStore> {
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  while (Date.now() < giveUpAt) {
    const store = await groupStore(groupDnaHash);
    if (store && !store.isCleanedUp) {
      const foyer = await store.foyerReady;
      if (!store.isCleanedUp) return foyer;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  throw new Error('The foyer of this group is not available');
}

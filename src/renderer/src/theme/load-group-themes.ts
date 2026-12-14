import { decodeHashFromBase64, encodeHashToBase64 } from '@holochain/client';
import { toPromise } from '@holochain-open-dev/stores';

import type { GroupStore } from '../groups/group-store.js';
import { amIPrivileged } from '../groups/accountability-utils.js';
import type { MossStore } from '../moss-store.js';
import type { GroupThemes } from './theme-catalog.js';

/** The themes of a group as the Library shows them, with what a write to its shelf needs. */
export type LoadedGroupThemes = GroupThemes & {
  store: GroupStore;
  /** The nickname in this group of each member who shared a theme, by agent key. */
  nicknames: Record<string, string>;
};

async function nicknameIn(store: GroupStore, agent: string): Promise<string | undefined> {
  try {
    const profile = store.profilesStore.profiles.get(decodeHashFromBase64(agent));
    return profile ? (await toPromise(profile))?.entry.nickname : undefined;
  } catch {
    return undefined;
  }
}

async function loadOne(store: GroupStore): Promise<LoadedGroupThemes | undefined> {
  try {
    const [profile, groupTheme, shelf, accountabilities] = await Promise.all([
      toPromise(store.groupProfile),
      toPromise(store.groupTheme),
      toPromise(store.groupThemeShelf),
      toPromise(store.myAccountabilities),
    ]);
    const nicknames: Record<string, string> = {};
    for (const { sharedBy } of shelf) {
      if (!sharedBy || sharedBy in nicknames) continue;
      const nickname = await nicknameIn(store, sharedBy);
      if (nickname) nicknames[sharedBy] = nickname;
    }
    return {
      store,
      nicknames,
      groupDnaHash: encodeHashToBase64(store.groupDnaHash),
      name: profile?.name ?? '',
      canWrite: amIPrivileged(accountabilities),
      ...(groupTheme ? { groupTheme } : {}),
      shelf,
    };
  } catch (e) {
    console.warn('Failed to load the themes of a group:', e);
    return undefined;
  }
}

/** The themes of every group of the user. A group that fails to answer is left out. */
export async function loadGroupThemes(mossStore: MossStore): Promise<LoadedGroupThemes[]> {
  const stores = await toPromise(mossStore.groupStores);
  const loaded = await Promise.all(Array.from(stores.values()).map(loadOne));
  return loaded.filter((group): group is LoadedGroupThemes => !!group);
}

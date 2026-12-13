import type { DnaHashB64 } from '@holochain/client';
import type { ImageAttachment } from './foyer-attachment.js';

/**
 * Images of stored messages, by group and by the time the message was created.
 * They have their own store because localStorage holds only a few megabytes
 * for all settings of Moss together.
 */
export interface FoyerImageStore {
  put(group: DnaHashB64, created: number, image: ImageAttachment): Promise<void>;
  get(group: DnaHashB64, created: number): Promise<ImageAttachment | undefined>;
  /** Removes every image of the group that is not in the list. */
  keepOnly(group: DnaHashB64, created: number[]): Promise<void>;
}

const DB_NAME = 'moss-hearth';
const IMAGES = 'images';

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function indexedDbImageStore(): FoyerImageStore {
  let db: Promise<IDBDatabase> | undefined;

  const open = (): Promise<IDBDatabase> => {
    if (!db) {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(IMAGES);
      db = settled(request);
      // A failed open can succeed later, for example after space is freed.
      db.catch(() => {
        db = undefined;
      });
    }
    return db;
  };

  const images = async (mode: IDBTransactionMode): Promise<IDBObjectStore> =>
    (await open()).transaction(IMAGES, mode).objectStore(IMAGES);

  // Creating the database is slower than writing an image. Doing it now means
  // that a reload right after the first image arrives does not lose it.
  open().catch((e) => console.warn('Cannot open the image store:', e));

  return {
    async put(group, created, image) {
      await settled((await images('readwrite')).put(image, [group, created]));
    },
    async get(group, created) {
      return settled<ImageAttachment | undefined>((await images('readonly')).get([group, created]));
    },
    async keepOnly(group, created) {
      const store = await images('readwrite');
      const keep = new Set(created);
      const keys = await settled(
        store.getAllKeys(IDBKeyRange.bound([group, -Infinity], [group, Infinity])),
      );
      for (const key of keys) {
        if (!keep.has((key as [string, number])[1])) store.delete(key);
      }
    },
  };
}

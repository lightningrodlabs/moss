import { afterEach, describe, expect, it, vi } from 'vitest';
import { foyerImageStore } from './foyer-image-store.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('foyerImageStore', () => {
  it('opens one database for all its users', () => {
    const open = vi.fn<() => object>(() => ({}));
    vi.stubGlobal('indexedDB', { open });
    const store = foyerImageStore();
    expect(open).not.toHaveBeenCalled();
    expect(foyerImageStore()).toBe(store);
    store.prepare();
    foyerImageStore().prepare();
    expect(open).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { cacheDefined } from './cache-defined.js';

describe('cacheDefined', () => {
  it('loads again after an undefined result', async () => {
    const results = [undefined, 'host'];
    const load = vi.fn(async () => results.shift());
    const get = cacheDefined(load);
    expect(await get()).toBeUndefined();
    expect(await get()).toBe('host');
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('keeps a defined result', async () => {
    const load = vi.fn(async () => 'host');
    const get = cacheDefined(load);
    await get();
    await get();
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('shares one in-flight load between concurrent callers', async () => {
    const load = vi.fn(async () => 'host');
    const get = cacheDefined(load);
    await Promise.all([get(), get(), get()]);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('loads again after a rejection', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce('host');
    const get = cacheDefined(load);
    await expect(get()).rejects.toThrow('x');
    expect(await get()).toBe('host');
  });
});

import { describe, it, expect, vi } from 'vitest';
import { IceServerCache, REFRESH_BEFORE_MS } from './cache.js';
import type { IceServersReply } from './wire.js';

const MIN = 60 * 1000;
function reply(expiresAt: number): IceServersReply {
  return { iceServers: [{ urls: 'turn:t.example:3478' }], expiresAt };
}

describe('IceServerCache', () => {
  it('shares one in-flight request between concurrent gets', async () => {
    const request = vi.fn(async () => reply(1_000_000));
    const cache = new IceServerCache(request, () => 0);
    const [a, b] = await Promise.all([cache.get(), cache.get()]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('uses the cache when more than the refresh window remains', async () => {
    const expiresAt = 100 * MIN;
    let now = 0;
    const request = vi.fn(async () => reply(expiresAt));
    const cache = new IceServerCache(request, () => now);
    await cache.get();
    now = expiresAt - 6 * MIN;
    await cache.get();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('requests again inside the refresh window', async () => {
    const expiresAt = 100 * MIN;
    let now = 0;
    const request = vi.fn(async () => reply(expiresAt));
    const cache = new IceServerCache(request, () => now);
    await cache.get();
    now = expiresAt - 4 * MIN;
    await cache.get();
    expect(request).toHaveBeenCalledTimes(2);
    expect(REFRESH_BEFORE_MS).toBe(5 * MIN);
  });

  it('does not cache a rejected request', async () => {
    const request = vi
      .fn<() => Promise<IceServersReply>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(reply(1_000_000));
    const cache = new IceServerCache(request, () => 0);
    await expect(cache.get()).rejects.toThrow('boom');
    await expect(cache.get()).resolves.toEqual(reply(1_000_000));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('clear forces a new request', async () => {
    const request = vi.fn(async () => reply(1_000_000));
    const cache = new IceServerCache(request, () => 0);
    await cache.get();
    cache.clear();
    await cache.get();
    expect(request).toHaveBeenCalledTimes(2);
  });
});

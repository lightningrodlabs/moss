import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { cloudflareProvider, coturnProvider } from './providers';

const NOW = 1_700_000_000_000;
const TOKEN = 'cf-api-token-SECRET';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

const turnEntry = {
  urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp'],
  username: 'user1',
  credential: 'cred1',
};

describe('cloudflareProvider', () => {
  it('posts to the generate-ice-servers endpoint with the bearer token and ttl', async () => {
    const calls: Call[] = [];
    const p = cloudflareProvider({ keyId: 'kid', apiToken: TOKEN, fetch: fakeFetch(200, { iceServers: turnEntry }, calls), now: () => NOW });
    await p.mint(3600, 'abc');
    expect(calls[0].url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate-ice-servers');
    expect(calls[0].init.method).toBe('POST');
    expect(new Headers(calls[0].init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(calls[0].init.body).toBe('{"ttl":3600}');
  });

  it('accepts iceServers as an object and as a list, keeping only turn URLs', async () => {
    for (const iceServers of [turnEntry, [{ urls: 'stun:x:3478' }, turnEntry]]) {
      const p = cloudflareProvider({ keyId: 'k', apiToken: TOKEN, fetch: fakeFetch(200, { iceServers }), now: () => NOW });
      const out = await p.mint(3600, 'abc');
      expect(out.iceServers).toEqual([
        {
          urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp'],
          username: 'user1',
          credential: 'cred1',
        },
      ]);
      expect(out.expiresAt).toBe(NOW + 3_600_000);
    }
  });

  it('throws when no turn URL is returned', async () => {
    const p = cloudflareProvider({ keyId: 'k', apiToken: TOKEN, fetch: fakeFetch(200, { iceServers: { urls: ['stun:x:1'] } }), now: () => NOW });
    await expect(p.mint(3600, 'abc')).rejects.toThrow();
  });

  it('throws on 403 without leaking the token', async () => {
    const p = cloudflareProvider({ keyId: 'k', apiToken: TOKEN, fetch: fakeFetch(403, { error: `bad ${TOKEN}` }), now: () => NOW });
    const err = await p.mint(3600, 'abc').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('403');
    expect((err as Error).message).not.toContain(TOKEN);
  });
});

describe('coturnProvider', () => {
  it('mints a time-limited HMAC credential', async () => {
    const urls = ['turn:t.example.org:3478', 'turns:t.example.org:5349'];
    const p = coturnProvider({ secret: 'north', urls, now: () => NOW });
    const out = await p.mint(3600, 'abc');
    const username = '1700003600:abc';
    const credential = createHmac('sha1', 'north').update(username).digest('base64');
    expect(out.iceServers).toEqual([{ urls, username, credential }]);
    expect(out.expiresAt).toBe(1_700_003_600_000);
  });
});

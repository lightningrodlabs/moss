import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BrokerError,
  buildRequest,
  fromBase64Url,
  requestIceServers,
  toBase64Url,
  type BrokerClientDeps,
  type BrokerErrorReason,
} from './wire.js';
import type { RelayConfig } from './config.js';

const NOW = 1_700_000_000_000;
const config: RelayConfig = { version: 1, brokerUrl: 'https://b.example', groupId: 'g1', token: 'tok' };

async function makeDeps(
  respond: (url: string, init: RequestInit) => Promise<Response>,
): Promise<{ deps: BrokerClientDeps; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  const agent = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const deps: BrokerClientDeps = {
    fetch: respond,
    sign: async (digest) => new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, digest)),
    agent,
    now: () => NOW,
    randomBytes: (n) => new Uint8Array(n).fill(7),
  };
  return { deps, publicKey: pair.publicKey };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

const okReply = {
  iceServers: [
    { urls: ['stun:s.example:3478', 'turn:t.example:3478?transport=udp'], username: 'u', credential: 'c', extra: 1 },
    { urls: 'turns:t.example:443?transport=tcp', username: 'u', credential: 'c' },
  ],
  expiresAt: NOW + 86400000,
};

async function reasonOf(deps: BrokerClientDeps): Promise<BrokerError> {
  try {
    await requestIceServers(config, deps);
  } catch (e) {
    if (e instanceof BrokerError) return e;
    throw e;
  }
  throw new Error('did not throw');
}

afterEach(() => vi.useRealTimers());

describe('base64url', () => {
  it('round-trips without padding', () => {
    const bytes = new Uint8Array([251, 255, 0, 1, 2]);
    const text = toBase64Url(bytes);
    expect(text).not.toMatch(/[+/=]/);
    expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
  });
});

describe('buildRequest', () => {
  it('builds the url, body and a verifiable signature', async () => {
    const { deps, publicKey } = await makeDeps(async () => json(200, okReply));
    const req = await buildRequest(config, deps, 86400);
    expect(req.url).toBe('https://b.example/v1/groups/g1/ice-servers');
    const body = JSON.parse(req.body);
    expect(body).toEqual({
      v: 1,
      groupId: 'g1',
      agent: toBase64Url(deps.agent),
      timestamp: NOW,
      nonce: toBase64Url(new Uint8Array(16).fill(7)),
      ttl: 86400,
      token: 'tok',
    });
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-512', new TextEncoder().encode(req.body)));
    const ok = await crypto.subtle.verify('Ed25519', publicKey, fromBase64Url(req.signature), digest);
    expect(ok).toBe(true);
  });
});

describe('requestIceServers', () => {
  it('returns the reply and sends the signed request', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const { deps } = await makeDeps(async (url, init) => {
      seen = { url, init };
      return json(200, okReply);
    });
    const reply = await requestIceServers(config, deps);
    expect(reply.expiresAt).toBe(okReply.expiresAt);
    expect(reply.iceServers).toEqual([
      { urls: ['turn:t.example:3478?transport=udp'], username: 'u', credential: 'c' },
      { urls: 'turns:t.example:443?transport=tcp', username: 'u', credential: 'c' },
    ]);
    expect(seen?.init.method).toBe('POST');
    const headers = seen?.init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-weave-signature']).toBeTruthy();
  });

  it.each<[number, unknown, BrokerErrorReason]>([
    [402, { reason: 'payment' }, 'payment'],
    [403, { reason: 'blocked' }, 'blocked'],
    [404, { reason: 'unknown-group' }, 'unknown-group'],
    [502, { reason: 'provider' }, 'provider'],
    [401, { reason: 'unauthorized' }, 'unauthorized'],
  ])('maps status %i to %s', async (status, body, reason) => {
    const { deps } = await makeDeps(async () => json(status, body));
    expect((await reasonOf(deps)).reason).toBe(reason);
  });

  it('maps 429 to quota with retryAfter', async () => {
    const { deps } = await makeDeps(async () => json(429, { reason: 'quota', retryAfter: 60 }));
    const err = await reasonOf(deps);
    expect(err.reason).toBe('quota');
    expect(err.retryAfter).toBe(60);
  });

  it('reports clock when a 401 date header is far from now', async () => {
    const far = new Date(NOW + 200_000).toUTCString();
    const { deps } = await makeDeps(async () => json(401, { reason: 'unauthorized' }, { date: far }));
    expect((await reasonOf(deps)).reason).toBe('clock');
    const near = new Date(NOW + 5_000).toUTCString();
    const { deps: deps2 } = await makeDeps(async () => json(401, { reason: 'unauthorized' }, { date: near }));
    expect((await reasonOf(deps2)).reason).toBe('unauthorized');
  });

  it('reports network when fetch rejects', async () => {
    const { deps } = await makeDeps(async () => {
      throw new TypeError('down');
    });
    expect((await reasonOf(deps)).reason).toBe('network');
  });

  it('reports network when fetch does not settle in 10 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let called = false;
    const { deps } = await makeDeps(() => {
      called = true;
      return new Promise<Response>(() => {});
    });
    const pending = reasonOf(deps);
    await vi.waitFor(() => expect(called).toBe(true), { interval: 5 });
    await vi.advanceTimersByTimeAsync(10_001);
    expect((await pending).reason).toBe('network');
  });

  it('reports network and aborts when the body read stalls', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let signal: AbortSignal | undefined;
    const { deps } = await makeDeps(async (_url, init) => {
      signal = init.signal ?? undefined;
      const stalled = { status: 200, headers: new Headers(), json: () => new Promise<unknown>(() => {}) };
      return stalled as unknown as Response;
    });
    const pending = reasonOf(deps);
    await vi.waitFor(() => expect(signal).toBeDefined(), { interval: 5 });
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(10_001);
    expect((await pending).reason).toBe('network');
    expect(signal?.aborted).toBe(true);
  });

  it.each<[string, () => Response]>([
    ['stun only', () => json(200, { iceServers: [{ urls: 'stun:s.example' }], expiresAt: NOW + 1000 })],
    ['http url', () => json(200, { iceServers: [{ urls: 'http://x.example' }], expiresAt: NOW + 1000 })],
    [
      'nine servers',
      () =>
        json(200, {
          iceServers: Array.from({ length: 9 }, () => ({ urls: 'turn:t.example', username: 'u', credential: 'c' })),
          expiresAt: NOW + 1000,
        }),
    ],
    ['expired', () => json(200, { ...okReply, expiresAt: NOW })],
    ['not json', () => json(200, 'nope')],
  ])('reports bad-reply for %s', async (_name, make) => {
    const { deps } = await makeDeps(async () => make());
    expect((await reasonOf(deps)).reason).toBe('bad-reply');
  });
});

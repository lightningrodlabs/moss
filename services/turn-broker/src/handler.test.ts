import { describe, expect, it } from 'vitest';

import {
  CLOCK_WINDOW_MS,
  createBroker,
  type BrokerEnv,
  type IceServer,
  type TurnProvider,
} from './handler';
import { memoryStorage, type BrokerStorage } from './storage';

const BASE = 'https://broker.example.org';
const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SECRET = 'secret-token-xyz';
const ADMIN = 'admin-key-0123456789';

function b64u(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

interface Agent {
  id: string;
  key: CryptoKey;
}
async function newAgent(): Promise<Agent> {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { id: b64u(raw), key: pair.privateKey };
}

interface Harness {
  broker: (request: Request) => Promise<Response>;
  storage: BrokerStorage;
  calls: Array<{ ttl: number; label: string }>;
  clock: { now: number };
  failProvider: { on: boolean };
  signedRequest(overrides?: Req): Promise<Request>;
  agent: Agent;
}
interface Req {
  agent?: Agent;
  body?: Record<string, unknown>;
  path?: string;
  /** Replaces the body text after signing. */
  tamper?: string;
}

async function harness(envOverrides: Partial<BrokerEnv> = {}): Promise<Harness> {
  const clock = { now: NOW };
  const storage = memoryStorage(() => clock.now);
  await storage.putGroup({ id: 'g1', token: 'tok', blocked: [], dailyQuotaPerAgent: 20 });
  const calls: Array<{ ttl: number; label: string }> = [];
  const failProvider = { on: false };
  const iceServers: IceServer[] = [{ urls: 'turn:t.example.org', username: 'u', credential: 'c' }];
  const provider: TurnProvider = {
    async mint(ttl, label) {
      if (failProvider.on) throw new Error(`upstream said ${SECRET}`);
      calls.push({ ttl, label });
      return { iceServers, expiresAt: clock.now + ttl * 1000 };
    },
  };
  const broker = createBroker({
    storage,
    provider,
    adminKey: ADMIN,
    now: () => clock.now,
    maxTtl: 86400,
    ...envOverrides,
  });
  const agent = await newAgent();
  let counter = 0;
  async function signedRequest(o: Req = {}): Promise<Request> {
    const a = o.agent ?? agent;
    const body = JSON.stringify({
      v: 1,
      groupId: 'g1',
      agent: a.id,
      timestamp: clock.now,
      nonce: `nonce-${counter++}`,
      ttl: 3600,
      token: 'tok',
      ...o.body,
    });
    const digest = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(body));
    const sig = new Uint8Array(await crypto.subtle.sign('Ed25519', a.key, digest));
    return new Request(`${BASE}${o.path ?? '/v1/groups/g1/ice-servers'}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-weave-signature': b64u(sig) },
      body: o.tamper ?? body,
    });
  }
  return { broker, storage, calls, clock, failProvider, signedRequest, agent };
}

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe('turn broker: client route', () => {
  it('replies 200 with the provider reply and labels by agent prefix', async () => {
    const h = await harness();
    const res = await h.broker(await h.signedRequest());
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.iceServers).toEqual([
      { urls: 'turn:t.example.org', username: 'u', credential: 'c' },
    ]);
    expect(body.expiresAt).toBe(NOW + 3600_000);
    expect(h.calls).toEqual([{ ttl: 3600, label: h.agent.id.slice(0, 12) }]);
  });

  it('checks the signature before looking up the group', async () => {
    const h = await harness();
    let lookups = 0;
    const real = h.storage.getGroup.bind(h.storage);
    h.storage.getGroup = async (id) => {
      lookups++;
      return real(id);
    };
    const req = await h.signedRequest({
      body: { groupId: 'zz', token: 'wrong' },
      path: '/v1/groups/zz/ice-servers',
    });
    const forged = new Request(req.url, {
      method: 'POST',
      headers: { 'x-weave-signature': b64u(new Uint8Array(64)) },
      body: await req.text(),
    });
    const res = await h.broker(forged);
    expect(res.status).toBe(401);
    expect(await json(res)).toEqual({ reason: 'unauthorized' });
    expect(lookups).toBe(0);
  });

  it('rejects a body changed after signing', async () => {
    const h = await harness();
    const good = await h.signedRequest();
    const text = (await good.clone().text()).replace('3600', '7200');
    const res = await h.broker(await h.signedRequest({ tamper: text }));
    expect(res.status).toBe(401);
  });

  it('401 for malformed agent or signature, not 500', async () => {
    const h = await harness();
    expect((await h.broker(await h.signedRequest({ body: { agent: '!!!' } }))).status).toBe(401);
    expect((await h.broker(await h.signedRequest({ body: { agent: 'AAAA' } }))).status).toBe(401);
    const req = await h.signedRequest();
    const bad = new Request(req.url, {
      method: 'POST',
      headers: { 'x-weave-signature': '***' },
      body: await req.text(),
    });
    expect((await h.broker(bad)).status).toBe(401);
  });

  it('enforces the clock window at its edges', async () => {
    const h = await harness();
    for (const delta of [CLOCK_WINDOW_MS + 1, -(CLOCK_WINDOW_MS + 1)]) {
      const res = await h.broker(await h.signedRequest({ body: { timestamp: NOW + delta } }));
      expect(res.status).toBe(401);
    }
    for (const delta of [CLOCK_WINDOW_MS, -CLOCK_WINDOW_MS]) {
      const res = await h.broker(await h.signedRequest({ body: { timestamp: NOW + delta } }));
      expect(res.status).toBe(200);
    }
  });

  it('rejects a repeated nonce', async () => {
    const h = await harness();
    expect((await h.broker(await h.signedRequest({ body: { nonce: 'n' } }))).status).toBe(200);
    expect((await h.broker(await h.signedRequest({ body: { nonce: 'n' } }))).status).toBe(401);
  });

  it('expires nonces at timestamp plus the window', async () => {
    const h = await harness();
    const calls: number[] = [];
    const real = h.storage.claimNonce.bind(h.storage);
    h.storage.claimNonce = async (g, n, exp) => {
      calls.push(exp);
      return real(g, n, exp);
    };
    await h.broker(await h.signedRequest());
    expect(calls).toEqual([NOW + CLOCK_WINDOW_MS]);
  });

  it('wrong token 401, unknown group 404, path mismatch 400', async () => {
    const h = await harness();
    expect((await h.broker(await h.signedRequest({ body: { token: 'nope' } }))).status).toBe(401);
    const unknown = await h.broker(
      await h.signedRequest({ body: { groupId: 'zz' }, path: '/v1/groups/zz/ice-servers' }),
    );
    expect(unknown.status).toBe(404);
    expect(await json(unknown)).toEqual({ reason: 'unknown-group' });
    const mismatch = await h.broker(
      await h.signedRequest({ path: '/v1/groups/other/ice-servers' }),
    );
    expect(mismatch.status).toBe(400);
    expect(await json(mismatch)).toEqual({ reason: 'bad-request' });
  });

  it('403 for a blocked agent', async () => {
    const h = await harness();
    await h.storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [h.agent.id],
      dailyQuotaPerAgent: 20,
    });
    const res = await h.broker(await h.signedRequest());
    expect(res.status).toBe(403);
    expect(await json(res)).toEqual({ reason: 'blocked' });
  });

  it('402 when paidUntil is past, 200 when unset', async () => {
    const h = await harness();
    await h.storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [],
      dailyQuotaPerAgent: 20,
      paidUntil: NOW - 1,
    });
    expect((await h.broker(await h.signedRequest())).status).toBe(402);
    await h.storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [],
      dailyQuotaPerAgent: 20,
      paidUntil: NOW + 1000,
    });
    expect((await h.broker(await h.signedRequest())).status).toBe(200);
    await h.storage.putGroup({ id: 'g1', token: 'tok', blocked: [], dailyQuotaPerAgent: 20 });
    expect((await h.broker(await h.signedRequest())).status).toBe(200);
  });

  it('429 on request 21 with retryAfter to UTC midnight; other agents unaffected', async () => {
    const h = await harness();
    h.clock.now = Date.UTC(2026, 11, 18, 23, 0, 0);
    for (let i = 0; i < 20; i++) expect((await h.broker(await h.signedRequest())).status).toBe(200);
    const res = await h.broker(await h.signedRequest());
    expect(res.status).toBe(429);
    expect(await json(res)).toEqual({ reason: 'quota', retryAfter: 3600 });
    const other = await newAgent();
    expect((await h.broker(await h.signedRequest({ agent: other }))).status).toBe(200);
  });

  it('holds the quota under concurrent requests', async () => {
    const h = await harness();
    await h.storage.putGroup({ id: 'g1', token: 'tok', blocked: [], dailyQuotaPerAgent: 2 });
    const reqs = await Promise.all([1, 2, 3, 4, 5].map(() => h.signedRequest()));
    const statuses = (await Promise.all(reqs.map((r) => h.broker(r)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(2);
    expect(statuses.filter((s) => s === 429)).toHaveLength(3);
    expect(await h.storage.usage('g1', '2026-12-18')).toEqual({ [h.agent.id]: 2 });
  });

  it('caps the group across agents with dailyQuotaPerGroup', async () => {
    const h = await harness();
    await h.storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [],
      dailyQuotaPerAgent: 20,
      dailyQuotaPerGroup: 2,
    });
    expect((await h.broker(await h.signedRequest())).status).toBe(200);
    expect((await h.broker(await h.signedRequest({ agent: await newAgent() }))).status).toBe(200);
    const res = await h.broker(await h.signedRequest({ agent: await newAgent() }));
    expect(res.status).toBe(429);
    expect((await json(res)).reason).toBe('quota');
    expect(Object.values(await h.storage.usage('g1', '2026-12-18'))).toEqual([1, 1]);
  });

  it('rejects an agent key that is not in its canonical spelling', async () => {
    const h = await harness();
    // The last of 43 characters carries 2 unused bits; setting one keeps the same key bytes.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const last = alphabet.indexOf(h.agent.id.slice(-1));
    const respelled = { ...h.agent, id: h.agent.id.slice(0, -1) + alphabet[last | 1] };
    expect(Buffer.from(respelled.id, 'base64url')).toEqual(Buffer.from(h.agent.id, 'base64url'));
    const res = await h.broker(await h.signedRequest({ agent: respelled }));
    expect(res.status).toBe(401);
  });

  it('rejects a fractional ttl and a nonce that is empty or too long', async () => {
    const h = await harness();
    for (const body of [{ ttl: 1.5 }, { nonce: '' }, { nonce: 'n'.repeat(129) }]) {
      expect((await h.broker(await h.signedRequest({ body }))).status).toBe(400);
    }
  });

  it('caps ttl at maxTtl and rejects bad ttl', async () => {
    const h = await harness();
    await h.broker(await h.signedRequest({ body: { ttl: 999999 } }));
    expect(h.calls[0].ttl).toBe(86400);
    for (const ttl of [0, -5, 'x', null]) {
      const res = await h.broker(await h.signedRequest({ body: { ttl } }));
      expect(res.status).toBe(400);
    }
  });

  it('502 when the provider throws, and the mint is not counted', async () => {
    const h = await harness();
    h.failProvider.on = true;
    const res = await h.broker(await h.signedRequest());
    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({ reason: 'provider' });
    expect(await h.storage.usage('g1', '2026-12-18')).toEqual({});
  });

  it('counts a successful mint', async () => {
    const h = await harness();
    await h.broker(await h.signedRequest());
    expect(await h.storage.usage('g1', '2026-12-18')).toEqual({ [h.agent.id]: 1 });
  });

  it('400 for an unparseable body, 500-free generic body on internal errors', async () => {
    const h = await harness();
    const res = await h.broker(
      new Request(`${BASE}/v1/groups/g1/ice-servers`, { method: 'POST', body: 'not json' }),
    );
    expect(res.status).toBe(400);
    const broken = await harness({
      storage: {
        ...(await harness()).storage,
        getGroup: async () => {
          throw new Error(SECRET);
        },
      },
    });
    const r2 = await broken.broker(await broken.signedRequest());
    expect(r2.status).toBe(500);
    expect(await json(r2)).toEqual({ reason: 'internal' });
  });
});

describe('turn broker: CORS, date and secrecy', () => {
  it('OPTIONS replies 204 with CORS headers and exposes date', async () => {
    const h = await harness();
    const res = await h.broker(
      new Request(`${BASE}/v1/groups/g1/ice-servers`, { method: 'OPTIONS' }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type, x-weave-signature');
    expect(res.headers.get('access-control-expose-headers')).toBe('date');
  });

  it('every other reply carries CORS, expose-headers and the broker date', async () => {
    const h = await harness();
    const replies = [
      await h.broker(await h.signedRequest()),
      await h.broker(await h.signedRequest({ body: { token: 'bad' } })),
      await h.broker(new Request(`${BASE}/nowhere`)),
    ];
    for (const res of replies) {
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
      expect(res.headers.get('access-control-expose-headers')).toBe('date');
      expect(res.headers.get('date')).toBe(new Date(NOW).toUTCString());
    }
  });

  it('never reveals the provider secret', async () => {
    const h = await harness();
    h.failProvider.on = true;
    const replies = [
      await h.broker(await h.signedRequest()),
      await h.broker(await h.signedRequest({ body: { token: 'bad' } })),
      await h.broker(
        new Request(`${BASE}/v1/groups/g1/ice-servers`, { method: 'POST', body: '{' }),
      ),
    ];
    for (const res of replies) expect(await res.text()).not.toContain(SECRET);
  });
});

describe('turn broker: admin', () => {
  const admin = (path: string, init: RequestInit = {}, key = ADMIN): Request =>
    new Request(`${BASE}${path}`, { ...init, headers: { authorization: `Bearer ${key}` } });
  const put = (path: string, body: unknown, key = ADMIN): Request =>
    new Request(`${BASE}${path}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('rejects a wrong key', async () => {
    const h = await harness();
    expect((await h.broker(put('/v1/admin/groups/g2', {}, 'wrong'))).status).toBe(401);
    expect((await h.broker(new Request(`${BASE}/v1/admin/groups/g2/usage`))).status).toBe(401);
  });

  it('creates a group with a generated token', async () => {
    const h = await harness();
    const res = await h.broker(put('/v1/admin/groups/g2', {}));
    expect(res.status).toBe(200);
    const rec = await json(res);
    expect(rec.id).toBe('g2');
    expect(typeof rec.token).toBe('string');
    expect((rec.token as string).length).toBeGreaterThanOrEqual(43);
    expect(rec.dailyQuotaPerAgent).toBe(20);
    expect(await h.storage.getGroup('g2')).toEqual(rec);
  });

  it('blocks via PUT and rotates tokens', async () => {
    const h = await harness();
    await h.broker(put('/v1/admin/groups/g1', { blocked: [h.agent.id] }));
    expect((await h.broker(await h.signedRequest())).status).toBe(403);
    await h.broker(put('/v1/admin/groups/g1', { blocked: [], token: 'new' }));
    expect((await h.broker(await h.signedRequest())).status).toBe(401);
    expect((await h.broker(await h.signedRequest({ body: { token: 'new' } }))).status).toBe(200);
  });

  it('reports usage', async () => {
    const h = await harness();
    await h.broker(await h.signedRequest());
    const res = await h.broker(admin('/v1/admin/groups/g1/usage?day=2026-12-18'));
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ [h.agent.id]: 1 });
  });

  it('refuses every admin request when the key is empty or missing', async () => {
    for (const adminKey of ['', undefined, 'short']) {
      const h = await harness({ adminKey: adminKey as unknown as string });
      const bearer = `Bearer ${adminKey === undefined ? 'undefined' : adminKey}`;
      const res = await h.broker(
        new Request(`${BASE}/v1/admin/groups/g9`, {
          method: 'PUT',
          headers: { authorization: bearer },
          body: '{}',
        }),
      );
      expect(res.status).toBe(401);
      expect(await h.storage.getGroup('g9')).toBeUndefined();
    }
  });

  it('400 for an invalid group update', async () => {
    const h = await harness();
    expect((await h.broker(put('/v1/admin/groups/g1', { blocked: 'x' }))).status).toBe(400);
  });
});

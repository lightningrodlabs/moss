// Mints short-lived TURN credentials for a group's members. The handler is a
// plain `fetch(request)` function, the shape of a Cloudflare Worker. It holds
// the TURN provider secret; replies never carry it. A request proves
// membership with the group token and an Ed25519 signature by the agent.

import type { BrokerStorage, GroupRecord } from './storage.js';

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface TurnProvider {
  mint(ttl: number, label: string): Promise<{ iceServers: IceServer[]; expiresAt: number }>;
}

export interface BrokerEnv {
  storage: BrokerStorage;
  provider: TurnProvider;
  adminKey: string;
  now(): number;
  /** Largest ttl in seconds. Larger requests are reduced to it. */
  maxTtl: number;
}

export const CLOCK_WINDOW_MS = 120_000;
export const DEFAULT_DAILY_QUOTA = 20;
/**
 * The group's own daily cap. Anyone with the group token can sign with a new key,
 * so the per-agent quota alone does not bound what a group costs the operator.
 */
export const DEFAULT_DAILY_GROUP_QUOTA = 200;
const MAX_NONCE_LENGTH = 128;

const DAY_MS = 86_400_000;
const MIN_ADMIN_KEY_LENGTH = 16;
const MAX_BODY_BYTES = 4096;
const enc = new TextEncoder();

interface MintRequest {
  groupId: string;
  agent: string;
  timestamp: number;
  nonce: string;
  ttl: number;
  token: string;
}

class Reject extends Error {
  constructor(
    readonly status: number,
    readonly payload: Record<string, unknown>,
  ) {
    super(String(payload.reason));
  }
}
const reject = (status: number, reason: string, extra: Record<string, unknown> = {}): Reject =>
  new Reject(status, { reason, ...extra });

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return undefined;
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Compares every byte of the longer input, so timing does not reveal where a guess differs. */
function constantTimeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function verifySignature(
  agent: string,
  signature: string | null,
  body: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  try {
    const raw = fromBase64Url(agent);
    const sig = signature ? fromBase64Url(signature) : undefined;
    if (!raw || raw.length !== 32 || !sig || sig.length !== 64) return false;
    // One key has several base64url spellings; only the canonical one may name an agent,
    // so the block list and the quota cannot be dodged by respelling it.
    if (toBase64Url(raw) !== agent) return false;
    const key = await crypto.subtle.importKey('raw', raw, 'Ed25519', false, ['verify']);
    const digest = await crypto.subtle.digest('SHA-512', body);
    return await crypto.subtle.verify('Ed25519', key, sig, digest);
  } catch {
    return false;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseMintRequest(text: string): MintRequest {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw reject(400, 'bad-request');
  }
  if (
    !isRecord(v) ||
    v.v !== 1 ||
    typeof v.groupId !== 'string' ||
    typeof v.agent !== 'string' ||
    typeof v.timestamp !== 'number' ||
    !Number.isFinite(v.timestamp) ||
    typeof v.nonce !== 'string' ||
    v.nonce.length === 0 ||
    v.nonce.length > MAX_NONCE_LENGTH ||
    typeof v.token !== 'string' ||
    typeof v.ttl !== 'number' ||
    !Number.isInteger(v.ttl) ||
    v.ttl <= 0
  ) {
    throw reject(400, 'bad-request');
  }
  return {
    groupId: v.groupId,
    agent: v.agent,
    timestamp: v.timestamp,
    nonce: v.nonce,
    ttl: v.ttl,
    token: v.token,
  };
}

type GroupUpdate = Partial<Omit<GroupRecord, 'id' | 'paidUntil'>> & { paidUntil?: number | null };

function parseGroupUpdate(v: unknown): GroupUpdate {
  if (!isRecord(v)) throw reject(400, 'bad-request');
  const out: GroupUpdate = {};
  if (v.token !== undefined) {
    if (typeof v.token !== 'string' || v.token === '') throw reject(400, 'bad-request');
    out.token = v.token;
  }
  if (v.blocked !== undefined) {
    if (!Array.isArray(v.blocked) || !v.blocked.every((b) => typeof b === 'string'))
      throw reject(400, 'bad-request');
    out.blocked = v.blocked as string[];
  }
  if (v.dailyQuotaPerAgent !== undefined) {
    if (typeof v.dailyQuotaPerAgent !== 'number' || !(v.dailyQuotaPerAgent >= 0))
      throw reject(400, 'bad-request');
    out.dailyQuotaPerAgent = v.dailyQuotaPerAgent;
  }
  if (v.dailyQuotaPerGroup !== undefined) {
    if (typeof v.dailyQuotaPerGroup !== 'number' || !(v.dailyQuotaPerGroup >= 0))
      throw reject(400, 'bad-request');
    out.dailyQuotaPerGroup = v.dailyQuotaPerGroup;
  }
  if (v.paidUntil !== undefined) {
    if (v.paidUntil !== null && typeof v.paidUntil !== 'number') throw reject(400, 'bad-request');
    out.paidUntil = v.paidUntil;
  }
  return out;
}

const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function createBroker(env: BrokerEnv): (request: Request) => Promise<Response> {
  function reply(status: number, payload?: unknown): Response {
    const headers = new Headers({
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'date',
    });
    if (status === 204) {
      headers.set('access-control-allow-headers', 'content-type, x-weave-signature');
      headers.set('access-control-allow-methods', 'POST, OPTIONS');
      return new Response(null, { status, headers });
    }
    headers.set('date', new Date(env.now()).toUTCString());
    headers.set('content-type', 'application/json');
    return new Response(JSON.stringify(payload), { status, headers });
  }

  async function mint(request: Request, pathGroup: string): Promise<Response> {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BODY_BYTES) throw reject(400, 'bad-request');
    const req = parseMintRequest(new TextDecoder().decode(bytes));
    if (req.groupId !== pathGroup) throw reject(400, 'bad-request');
    if (!(await verifySignature(req.agent, request.headers.get('x-weave-signature'), bytes))) {
      throw reject(401, 'unauthorized');
    }
    const now = env.now();
    if (Math.abs(now - req.timestamp) > CLOCK_WINDOW_MS) throw reject(401, 'unauthorized');
    const group = await env.storage.getGroup(req.groupId);
    if (!group) throw reject(404, 'unknown-group');
    if (!constantTimeEqual(req.token, group.token)) throw reject(401, 'unauthorized');
    if (!(await env.storage.claimNonce(group.id, req.nonce, req.timestamp + CLOCK_WINDOW_MS))) {
      throw reject(401, 'unauthorized');
    }
    if (group.blocked.includes(req.agent)) throw reject(403, 'blocked');
    if (group.paidUntil !== undefined && group.paidUntil < now) throw reject(402, 'payment');
    const day = utcDay(now);
    // Reserve the slot first so concurrent requests cannot overshoot the quota.
    const count = await env.storage.countMint(group.id, req.agent, day);
    const groupCount = Object.values(await env.storage.usage(group.id, day)).reduce(
      (sum, n) => sum + n,
      0,
    );
    if (
      count > group.dailyQuotaPerAgent ||
      groupCount > (group.dailyQuotaPerGroup ?? DEFAULT_DAILY_GROUP_QUOTA)
    ) {
      await env.storage.releaseMint(group.id, req.agent, day);
      const nextMidnight = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
      throw reject(429, 'quota', { retryAfter: Math.ceil((nextMidnight - now) / 1000) });
    }
    let minted: Awaited<ReturnType<TurnProvider['mint']>>;
    try {
      minted = await env.provider.mint(Math.min(req.ttl, env.maxTtl), req.agent.slice(0, 12));
    } catch {
      await env.storage.releaseMint(group.id, req.agent, day);
      throw reject(502, 'provider');
    }
    return reply(200, { iceServers: minted.iceServers, expiresAt: minted.expiresAt });
  }

  async function admin(request: Request, parts: string[], url: URL): Promise<Response> {
    // A missing or short key must never match, whatever the request sends.
    if (typeof env.adminKey !== 'string' || env.adminKey.length < MIN_ADMIN_KEY_LENGTH) {
      throw reject(401, 'unauthorized');
    }
    const auth = request.headers.get('authorization') ?? '';
    if (!constantTimeEqual(auth, `Bearer ${env.adminKey}`)) throw reject(401, 'unauthorized');
    const id = parts[3];
    if (request.method === 'PUT' && parts.length === 4) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        throw reject(400, 'bad-request');
      }
      const update = parseGroupUpdate(body);
      const existing = await env.storage.getGroup(id);
      const { paidUntil, ...rest } = update;
      const base: GroupRecord = existing ?? {
        id,
        token: toBase64Url(crypto.getRandomValues(new Uint8Array(32))),
        blocked: [],
        dailyQuotaPerAgent: DEFAULT_DAILY_QUOTA,
      };
      const merged: GroupRecord = { ...base, ...rest };
      if (paidUntil === null) delete merged.paidUntil;
      else if (paidUntil !== undefined) merged.paidUntil = paidUntil;
      await env.storage.putGroup(merged);
      return reply(200, merged);
    }
    if (request.method === 'GET' && parts.length === 5 && parts[4] === 'usage') {
      const day = url.searchParams.get('day') ?? utcDay(env.now());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw reject(400, 'bad-request');
      return reply(200, await env.storage.usage(id, day));
    }
    throw reject(404, 'not-found');
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return reply(204);
    try {
      const url = new URL(request.url);
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (
        parts[0] === 'v1' &&
        parts[1] === 'groups' &&
        parts.length === 4 &&
        parts[3] === 'ice-servers' &&
        request.method === 'POST'
      ) {
        return await mint(request, parts[2]);
      }
      if (parts[0] === 'v1' && parts[1] === 'admin' && parts[2] === 'groups' && parts.length >= 4) {
        return await admin(request, parts, url);
      }
      throw reject(404, 'not-found');
    } catch (e) {
      if (e instanceof Reject) return reply(e.status, e.payload);
      return reply(500, { reason: 'internal' });
    }
  };
}

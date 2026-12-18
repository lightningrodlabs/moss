import type { RelayConfig } from './config.js';

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}
export interface IceServersReply {
  iceServers: IceServer[];
  expiresAt: number;
}
export type BrokerErrorReason =
  | 'payment'
  | 'quota'
  | 'blocked'
  | 'unauthorized'
  | 'unknown-group'
  | 'clock'
  | 'network'
  | 'bad-reply'
  | 'provider';

export class BrokerError extends Error {
  readonly reason: BrokerErrorReason;
  readonly retryAfter?: number;
  constructor(reason: BrokerErrorReason, retryAfter?: number) {
    super(`TURN broker error: ${reason}`);
    this.name = 'BrokerError';
    this.reason = reason;
    this.retryAfter = retryAfter;
  }
}

export interface BrokerClientDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** Signs the 64-byte SHA-512 digest with the agent's Ed25519 key. */
  sign(digest: Uint8Array): Promise<Uint8Array>;
  /** The 32-byte Ed25519 public key. */
  agent: Uint8Array;
  now(): number;
  randomBytes(length: number): Uint8Array;
}

export const DEFAULT_TTL_SECONDS = 86400;
export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_ICE_SERVERS = 8;
/** The broker rejects requests whose timestamp differs from its clock by more than this. */
const CLOCK_TOLERANCE_MS = 120_000;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Builds the URL, JSON body and detached signature of one ice-servers request. */
export async function buildRequest(
  config: RelayConfig,
  deps: BrokerClientDeps,
  ttl: number,
): Promise<{ url: string; body: string; signature: string }> {
  const base = config.brokerUrl.replace(/\/+$/, '');
  const url = `${base}/v1/groups/${encodeURIComponent(config.groupId)}/ice-servers`;
  const body = JSON.stringify({
    v: 1,
    groupId: config.groupId,
    agent: toBase64Url(deps.agent),
    timestamp: deps.now(),
    nonce: toBase64Url(deps.randomBytes(16)),
    ttl,
    token: config.token,
  });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-512', new TextEncoder().encode(body)));
  const signature = toBase64Url(await deps.sign(digest));
  return { url, body, signature };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function urlsOf(server: Record<string, unknown>): string[] | undefined {
  const urls = server.urls;
  const list = typeof urls === 'string' ? [urls] : urls;
  if (!Array.isArray(list) || list.length === 0 || !list.every((u) => typeof u === 'string')) return undefined;
  return list as string[];
}

function parseReply(value: unknown, now: number): IceServersReply {
  if (!isRecord(value) || !Array.isArray(value.iceServers) || typeof value.expiresAt !== 'number') {
    throw new BrokerError('bad-reply');
  }
  if (value.expiresAt <= now || value.iceServers.length > MAX_ICE_SERVERS) throw new BrokerError('bad-reply');
  const iceServers: IceServer[] = [];
  for (const entry of value.iceServers) {
    if (!isRecord(entry)) throw new BrokerError('bad-reply');
    let urls = urlsOf(entry);
    if (!urls) throw new BrokerError('bad-reply');
    if (!urls.every((u) => /^(stun|turn|turns):/.test(u))) throw new BrokerError('bad-reply');
    if (urls.some((u) => u.startsWith('turn:') || u.startsWith('turns:'))) {
      urls = urls.filter((u) => !u.startsWith('stun:'));
    }
    const server: IceServer = { urls: typeof entry.urls === 'string' ? urls[0] : urls };
    if (typeof entry.username === 'string') server.username = entry.username;
    if (typeof entry.credential === 'string') server.credential = entry.credential;
    iceServers.push(server);
  }
  const hasTurn = iceServers.some((s) =>
    (Array.isArray(s.urls) ? s.urls : [s.urls]).some((u) => u.startsWith('turn:') || u.startsWith('turns:')),
  );
  if (!hasTurn) throw new BrokerError('bad-reply');
  return { iceServers, expiresAt: value.expiresAt };
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

async function fetchWithTimeout(deps: BrokerClientDeps, url: string, init: RequestInit): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BrokerError('network')), REQUEST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([deps.fetch(url, init), timeout]);
  } catch (e) {
    throw e instanceof BrokerError ? e : new BrokerError('network');
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the broker for short-lived TURN credentials for the group. */
export async function requestIceServers(
  config: RelayConfig,
  deps: BrokerClientDeps,
  ttl: number = DEFAULT_TTL_SECONDS,
): Promise<IceServersReply> {
  const { url, body, signature } = await buildRequest(config, deps, ttl);
  const res = await fetchWithTimeout(deps, url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-weave-signature': signature },
    body,
  });
  switch (res.status) {
    case 200:
      return parseReply(await readJson(res), deps.now());
    case 401: {
      const date = Date.parse(res.headers.get('date') ?? '');
      if (!Number.isNaN(date) && Math.abs(date - deps.now()) > CLOCK_TOLERANCE_MS) {
        throw new BrokerError('clock');
      }
      throw new BrokerError('unauthorized');
    }
    case 402:
      throw new BrokerError('payment');
    case 403:
      throw new BrokerError('blocked');
    case 404:
      throw new BrokerError('unknown-group');
    case 429: {
      const reply = await readJson(res);
      const after = isRecord(reply) && typeof reply.retryAfter === 'number' ? reply.retryAfter : undefined;
      throw new BrokerError('quota', after);
    }
    default:
      throw new BrokerError(res.status >= 500 ? 'provider' : 'bad-reply');
  }
}

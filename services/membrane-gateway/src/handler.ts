// A group's membrane to the web: members publish snapshots that the gateway
// serves as public pages, and the public leaves submissions in an inbox that
// members pull. The handler is a plain `fetch(request)` function, the shape
// of a Cloudflare Worker, so the same code runs there and on a droplet.
//
// Public input is untrusted. The gateway stores it as text, renders all text
// escaped, and never forwards it anywhere: a member's node pulls it, and the
// group decides what enters its tools.

import type { GatewayStorage } from './storage.js';

export interface GatewayEnv {
  storage: GatewayStorage;
  /** Group id → publish key. Only these groups exist on this gateway. */
  groups: Record<string, string>;
  now(): number;
  newId(): string;
  limits?: Partial<GatewayLimits>;
}

export interface GatewayLimits {
  /** Largest snapshot body accepted, in bytes. */
  snapshotBytes: number;
  /** Largest public submission, in bytes. */
  submissionBytes: number;
  /**
   * Public submissions per client per minute. The adapter passes the client
   * address: on Cloudflare the `CF-Connecting-IP` header, on Node the socket
   * address or, behind a trusted proxy, the address the proxy reports.
   */
  submissionsPerMinute: number;
  /** Items kept in one group's inbox. Older items are refused, not dropped. */
  inboxCapacity: number;
}

export const DEFAULT_LIMITS: GatewayLimits = {
  snapshotBytes: 256 * 1024,
  submissionBytes: 8 * 1024,
  submissionsPerMinute: 5,
  inboxCapacity: 1000,
};

/** What a member publishes. Text only: the gateway renders it, escaped. */
export interface Snapshot {
  title: string;
  sections: Array<{ heading?: string; text: string }>;
  /** Show a submission form on the public page. */
  acceptSubmissions?: boolean;
}

export interface InboxItem {
  id: string;
  receivedAt: number;
  name?: string;
  text: string;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function createGateway(env: GatewayEnv) {
  const limits = { ...DEFAULT_LIMITS, ...env.limits };
  // Own entries only: a name such as `constructor` is not a group.
  const groups = new Map(Object.entries(env.groups));
  const recentSubmissions = new Map<string, number[]>();
  // One submission at a time per group, so inbox ids increase strictly.
  const inboxQueues = new Map<string, Promise<unknown>>();

  async function handle(request: Request, clientAddress = 'unknown'): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'api' && parts[1] === 'groups' && parts[2]) {
        const group = parts[2];
        if (!authorized(request, group)) return text(401, 'Unauthorized');
        if (request.method === 'PUT' && parts[3] === 'pages' && parts[4] && parts.length === 5) {
          return await publish(group, parts[4], request, url);
        }
        if (request.method === 'GET' && parts[3] === 'inbox' && parts.length === 4) {
          return await pullInbox(group, url.searchParams.get('after') ?? '');
        }
        if (request.method === 'POST' && parts[3] === 'inbox' && parts[4] === 'ack') {
          return await ackInbox(group, request);
        }
        return text(404, 'Not found');
      }
      if (parts[0] === 'g' && parts[1] && groups.has(parts[1])) {
        const group = parts[1];
        if (request.method === 'POST' && parts[2] === 'inbox' && parts.length === 3) {
          return await submit(group, request, clientAddress);
        }
        if (request.method === 'GET' && parts[2] && parts.length === 3) {
          return await page(group, parts[2]);
        }
      }
      return text(404, 'Not found');
    } catch (e) {
      if (e instanceof HttpError) return text(e.status, e.message);
      throw e;
    }
  }

  function authorized(request: Request, group: string): boolean {
    const key = groups.get(group);
    const header = request.headers.get('authorization') ?? '';
    return key !== undefined && header === `Bearer ${key}`;
  }

  async function publish(group: string, pageId: string, request: Request, url: URL) {
    if (!ID_PATTERN.test(pageId)) throw new HttpError(400, 'Bad page id');
    const snapshot = parseSnapshot(await readLimited(request, limits.snapshotBytes));
    await env.storage.put(pageKey(group, pageId), JSON.stringify(snapshot));
    return json(200, { url: `${url.origin}/g/${group}/${pageId}` });
  }

  async function page(group: string, pageId: string) {
    const asJson = pageId.endsWith('.json');
    const id = asJson ? pageId.slice(0, -5) : pageId;
    if (!ID_PATTERN.test(id)) return text(404, 'Not found');
    const stored = await env.storage.get(pageKey(group, id));
    if (!stored) return text(404, 'Not found');
    const snapshot = JSON.parse(stored) as Snapshot;
    if (asJson) return json(200, snapshot);
    return new Response(renderPage(group, snapshot), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // The page is text the gateway rendered; it runs no script.
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      },
    });
  }

  async function submit(group: string, request: Request, clientAddress: string) {
    if (!allowSubmission(clientAddress)) throw new HttpError(429, 'Too many submissions');
    const raw = await readLimited(request, limits.submissionBytes);
    const contentType = request.headers.get('content-type') ?? '';
    const fields = contentType.includes('application/x-www-form-urlencoded')
      ? Object.fromEntries(new URLSearchParams(raw))
      : (parseJson(raw) as Record<string, unknown>);
    const textValue = typeof fields?.text === 'string' ? fields.text.trim() : '';
    if (!textValue) throw new HttpError(400, 'A submission needs text');
    const name =
      typeof fields?.name === 'string' && fields.name.trim() ? fields.name.trim() : undefined;
    const id = await inGroupQueue(group, async () => {
      const existing = await env.storage.list(inboxPrefix(group));
      if (existing.length >= limits.inboxCapacity) throw new HttpError(503, 'The inbox is full');
      // A sequence number leads the id, so ids sort in arrival order whatever
      // the clock does, and `after` paging is a key comparison.
      const seqKey = `inbox-seq:${group}`;
      const seq = Number((await env.storage.get(seqKey)) ?? '0') + 1;
      await env.storage.put(seqKey, String(seq));
      const id = `${String(seq).padStart(15, '0')}-${env.newId()}`;
      const item: InboxItem = {
        id,
        receivedAt: env.now(),
        text: textValue,
        ...(name ? { name } : {}),
      };
      await env.storage.put(`${inboxPrefix(group)}${id}`, JSON.stringify(item));
      return id;
    });
    return contentType.includes('application/x-www-form-urlencoded')
      ? new Response('<p>Thank you. The group will read your message.</p>', {
          status: 202,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      : json(202, { id });
  }

  async function pullInbox(group: string, after: string) {
    const keys = await env.storage.list(inboxPrefix(group));
    const items: InboxItem[] = [];
    for (const key of keys) {
      const id = key.slice(inboxPrefix(group).length);
      if (after && id <= after) continue;
      const stored = await env.storage.get(key);
      if (stored) items.push(JSON.parse(stored) as InboxItem);
    }
    return json(200, { items, cursor: items.at(-1)?.id ?? after });
  }

  async function ackInbox(group: string, request: Request) {
    const body = parseJson(await readLimited(request, 64 * 1024)) as { ids?: unknown };
    if (!Array.isArray(body?.ids) || !body.ids.every((i) => typeof i === 'string')) {
      throw new HttpError(400, 'ids must be a list of strings');
    }
    for (const id of body.ids as string[]) await env.storage.delete(`${inboxPrefix(group)}${id}`);
    return json(200, { acknowledged: body.ids.length });
  }

  function inGroupQueue<T>(group: string, work: () => Promise<T>): Promise<T> {
    const result = (inboxQueues.get(group) ?? Promise.resolve()).then(work);
    inboxQueues.set(
      group,
      result.catch(() => undefined),
    );
    return result;
  }

  function allowSubmission(clientAddress: string): boolean {
    const now = env.now();
    const client = rateLimitKey(clientAddress);
    if (recentSubmissions.size > 10_000) {
      for (const [k, times] of recentSubmissions) {
        if (times.every((t) => now - t >= 60_000)) recentSubmissions.delete(k);
      }
    }
    const recent = (recentSubmissions.get(client) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= limits.submissionsPerMinute) return false;
    recent.push(now);
    recentSubmissions.set(client, recent);
    return true;
  }

  return { fetch: handle };
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The unit the rate limit counts. One IPv6 client usually holds a whole /64,
 * so the limit counts the /64, not each address in it.
 */
export function rateLimitKey(address: string): string {
  if (!address.includes(':') || address.startsWith('::ffff:')) return address;
  const [head, tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = address.includes('::')
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

const pageKey = (group: string, page: string) => `page:${group}:${page}`;
const inboxPrefix = (group: string) => `inbox:${group}:`;

async function readLimited(request: Request, maxBytes: number): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > maxBytes) throw new HttpError(413, 'Too large');
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > maxBytes) throw new HttpError(413, 'Too large');
  return body;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Bad JSON');
  }
}

export function parseSnapshot(raw: string): Snapshot {
  const v = parseJson(raw) as Record<string, unknown>;
  if (
    typeof v !== 'object' ||
    v === null ||
    typeof v.title !== 'string' ||
    !Array.isArray(v.sections) ||
    !v.sections.every(
      (s) =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as Record<string, unknown>).text === 'string' &&
        ((s as Record<string, unknown>).heading === undefined ||
          typeof (s as Record<string, unknown>).heading === 'string'),
    ) ||
    (v.acceptSubmissions !== undefined && typeof v.acceptSubmissions !== 'boolean')
  ) {
    throw new HttpError(400, 'Bad snapshot');
  }
  return {
    title: v.title,
    sections: (v.sections as Array<{ heading?: string; text: string }>).map((s) => ({
      ...(s.heading !== undefined ? { heading: s.heading } : {}),
      text: s.text,
    })),
    ...(v.acceptSubmissions ? { acceptSubmissions: true } : {}),
  };
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPage(group: string, snapshot: Snapshot): string {
  const sections = snapshot.sections
    .map(
      (s) =>
        `<section>${s.heading ? `<h2>${escapeHtml(s.heading)}</h2>` : ''}<p>${escapeHtml(s.text).replace(/\n/g, '<br>')}</p></section>`,
    )
    .join('\n');
  const form = snapshot.acceptSubmissions
    ? `<form method="post" action="/g/${escapeHtml(group)}/inbox">
<label>Name <input name="name" maxlength="100"></label>
<label>Message <textarea name="text" required maxlength="4000"></textarea></label>
<button type="submit">Send to the group</button>
</form>`
    : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(snapshot.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}label{display:block;margin:.5rem 0}textarea{width:100%;min-height:6rem}</style>
</head><body><h1>${escapeHtml(snapshot.title)}</h1>
${sections}
${form}
</body></html>`;
}

function text(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

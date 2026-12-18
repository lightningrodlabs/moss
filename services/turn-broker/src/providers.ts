import type { IceServer, TurnProvider } from './handler.js';

const CLOUDFLARE_ENDPOINT = 'https://rtc.live.cloudflare.com/v1/turn/keys';

interface CloudflareIceEntry {
  urls?: string | string[];
  username?: string;
  credential?: string;
}

function isTurnUrl(u: string): boolean {
  return u.startsWith('turn:') || u.startsWith('turns:');
}

/**
 * Mints relay credentials from a Cloudflare Realtime TURN key. Only the
 * turn:/turns: URLs are returned, since a STUN-only reply can never relay.
 * Errors carry the status code only, so neither the API token nor the reply
 * body reaches a log or a client.
 */
export function cloudflareProvider(opts: {
  keyId: string;
  apiToken: string;
  fetch: typeof fetch;
  now(): number;
}): TurnProvider {
  return {
    async mint(ttl) {
      const url = `${CLOUDFLARE_ENDPOINT}/${encodeURIComponent(opts.keyId)}/credentials/generate-ice-servers`;
      const res = await opts.fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${opts.apiToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ttl }),
      });
      if (!res.ok) throw new Error(`Cloudflare TURN request failed: ${res.status}`);

      const data = (await res.json()) as { iceServers?: CloudflareIceEntry | CloudflareIceEntry[] };
      const raw = data.iceServers;
      if (!raw) throw new Error('Cloudflare TURN reply missing iceServers');

      const entries = Array.isArray(raw) ? raw : [raw];
      const urls: string[] = [];
      let username: string | undefined;
      let credential: string | undefined;
      for (const entry of entries) {
        const list = Array.isArray(entry.urls) ? entry.urls : entry.urls ? [entry.urls] : [];
        const turn = list.filter(isTurnUrl);
        if (turn.length === 0) continue;
        urls.push(...turn);
        username ??= entry.username;
        credential ??= entry.credential;
      }
      if (urls.length === 0 || !username || !credential) {
        throw new Error('Cloudflare TURN reply had no usable turn: URLs');
      }
      return {
        iceServers: [{ urls, username, credential }],
        expiresAt: opts.now() + ttl * 1000,
      };
    },
  };
}

/**
 * Mints coturn "use-auth-secret" credentials: the username is
 * `<expiry seconds>:<label>` and the credential is its base64 HMAC-SHA-1
 * under the shared secret.
 */
export function coturnProvider(opts: {
  secret: string;
  urls: string[];
  now(): number;
}): TurnProvider {
  const enc = new TextEncoder();
  return {
    async mint(ttl, label) {
      const expiresAt = opts.now() + ttl * 1000;
      const username = `${Math.floor(expiresAt / 1000)}:${label}`;
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(opts.secret),
        { name: 'HMAC', hash: 'SHA-1' },
        false,
        ['sign'],
      );
      const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
      let bin = '';
      for (const b of mac) bin += String.fromCharCode(b);
      const server: IceServer = { urls: opts.urls, username, credential: btoa(bin) };
      return { iceServers: [server], expiresAt };
    },
  };
}

import type { Egress } from './types';

export class EgressRefusedError extends Error {
  constructor(url: string, reason: string) {
    super(`Refused to contact ${url}: ${reason}`);
    this.name = 'EgressRefusedError';
  }
}

export interface EgressOptions {
  /** Origins the grant names, for example `https://gateway.example.org`. */
  destinations: string[];
  /** Allows `http://localhost` and `http://127.0.0.1` destinations (dev mode). */
  allowLocalHttp: boolean;
  fetch: typeof fetch;
}

/**
 * A network handle for one service call. It reaches only the origins that the
 * grant names, so a service cannot send data to a host the person did not
 * agree to. Redirects are not followed, because a redirect could lead to any
 * host.
 */
export function createEgress(opts: EgressOptions): Egress {
  const allowed = new Set(opts.destinations.map(normalizeOrigin).filter((o) => o !== undefined));
  return {
    fetch: async (url, init) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new EgressRefusedError(url, 'not a URL');
      }
      if (!isAllowedProtocol(parsed, opts.allowLocalHttp)) {
        throw new EgressRefusedError(url, 'only HTTPS is allowed');
      }
      if (!allowed.has(parsed.origin)) {
        throw new EgressRefusedError(url, 'the grant does not name this host');
      }
      return opts.fetch(parsed.toString(), { ...init, redirect: 'manual' });
    },
  };
}

/** An egress for services that send nothing off the device. */
export const NO_EGRESS: Egress = {
  fetch: async (url) => {
    throw new EgressRefusedError(url, 'this service sends nothing off the device');
  },
};

export function normalizeOrigin(destination: string): string | undefined {
  try {
    return new URL(destination).origin;
  } catch {
    return undefined;
  }
}

function isAllowedProtocol(url: URL, allowLocalHttp: boolean): boolean {
  if (url.protocol === 'https:') return true;
  return (
    allowLocalHttp &&
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  );
}

import type { BrokerEnv, TurnProvider } from './handler.js';
import { cloudflareProvider, coturnProvider } from './providers.js';
import type { BrokerStorage } from './storage.js';

const DEFAULT_MAX_TTL = 86_400;
const MIN_ADMIN_KEY_LENGTH = 16;

function required(vars: Record<string, string | undefined>, name: string): string {
  const v = vars[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** Builds the broker environment from process or Worker variables. Throws an error that names the variable at fault. */
export function envFromVars(
  vars: Record<string, string | undefined>,
  storage: BrokerStorage,
): BrokerEnv {
  const adminKey = required(vars, 'ADMIN_KEY');
  if (adminKey.length < MIN_ADMIN_KEY_LENGTH) {
    throw new Error(`ADMIN_KEY must be at least ${MIN_ADMIN_KEY_LENGTH} characters`);
  }
  const now = () => Date.now();
  const kind = vars.PROVIDER ?? 'cloudflare';
  let provider: TurnProvider;
  if (kind === 'cloudflare') {
    provider = cloudflareProvider({
      keyId: required(vars, 'CF_TURN_KEY_ID'),
      apiToken: required(vars, 'CF_TURN_API_TOKEN'),
      fetch: (input, init) => fetch(input, init),
      now,
    });
  } else if (kind === 'coturn') {
    const secret = required(vars, 'COTURN_SECRET');
    const urls = required(vars, 'COTURN_URLS')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    provider = coturnProvider({ secret, urls, now });
  } else {
    throw new Error(`PROVIDER must be cloudflare or coturn, not ${kind}`);
  }
  const maxTtl = vars.MAX_TTL === undefined ? DEFAULT_MAX_TTL : Number(vars.MAX_TTL);
  if (!Number.isInteger(maxTtl) || maxTtl <= 0) throw new Error('MAX_TTL must be a positive integer');
  return { storage, provider, adminKey, now, maxTtl };
}

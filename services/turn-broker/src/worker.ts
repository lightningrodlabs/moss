// Cloudflare Worker entry. Secrets come from `wrangler secret put`; the KV
// namespace is bound as BROKER.

import { envFromVars } from './env.js';
import { createBroker } from './handler.js';
import { kvStorage, type KvLike } from './kv-storage.js';

export interface WorkerEnv {
  BROKER: KvLike;
  ADMIN_KEY?: string;
  PROVIDER?: string;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
  COTURN_SECRET?: string;
  COTURN_URLS?: string;
  MAX_TTL?: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { BROKER, ...vars } = env;
    try {
      return await createBroker(envFromVars(vars, kvStorage(BROKER)))(request);
    } catch (e) {
      // A configuration error names a variable, never a value.
      console.error('[turn-broker]', e instanceof Error ? e.message : 'request failed');
      return new Response('Broker is not configured', { status: 500 });
    }
  },
};

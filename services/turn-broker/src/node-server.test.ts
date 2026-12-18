import { afterAll, expect, it } from 'vitest';

import { serveBroker } from './node-server';
import { memoryStorage } from './storage';
import type { BrokerEnv } from './handler';

const env: BrokerEnv = {
  storage: memoryStorage(),
  provider: { mint: async () => ({ iceServers: [], expiresAt: 0 }) },
  adminKey: 'admin-key-0123456789',
  now: () => Date.now(),
  maxTtl: 86400,
};
const server = serveBroker(env, 0);
afterAll(async () => (await server).close());

it('answers CORS preflight over HTTP', async () => {
  const { url } = await server;
  const res = await fetch(`${url}/v1/groups/g/ice-servers`, { method: 'OPTIONS' });
  expect(res.status).toBe(204);
});

it('refuses a body over the limit', async () => {
  const { url } = await server;
  const res = await fetch(`${url}/v1/groups/g/ice-servers`, {
    method: 'POST',
    body: 'x'.repeat(70 * 1024),
  });
  expect(res.status).toBe(413);
});

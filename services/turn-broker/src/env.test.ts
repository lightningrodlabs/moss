import { describe, expect, it } from 'vitest';

import { envFromVars } from './env';
import { memoryStorage } from './storage';

const ADMIN_KEY = 'admin-key-0123456789';

describe('envFromVars', () => {
  it('throws when ADMIN_KEY is missing or short', () => {
    expect(() => envFromVars({}, memoryStorage())).toThrow('ADMIN_KEY is not set');
    expect(() => envFromVars({ ADMIN_KEY: 'short' }, memoryStorage())).toThrow(
      'ADMIN_KEY must be at least 16 characters',
    );
  });

  it('names the missing Cloudflare variables', () => {
    const base = { ADMIN_KEY, PROVIDER: 'cloudflare' };
    expect(() => envFromVars(base, memoryStorage())).toThrow('CF_TURN_KEY_ID is not set');
    expect(() => envFromVars({ ...base, CF_TURN_KEY_ID: 'k' }, memoryStorage())).toThrow(
      'CF_TURN_API_TOKEN is not set',
    );
  });

  it('names the missing coturn variables', () => {
    const base = { ADMIN_KEY, PROVIDER: 'coturn' };
    expect(() => envFromVars(base, memoryStorage())).toThrow('COTURN_SECRET is not set');
    expect(() => envFromVars({ ...base, COTURN_SECRET: 's' }, memoryStorage())).toThrow(
      'COTURN_URLS is not set',
    );
  });

  it('rejects an unknown provider and a bad MAX_TTL', () => {
    expect(() => envFromVars({ ADMIN_KEY, PROVIDER: 'x' }, memoryStorage())).toThrow('PROVIDER');
    const ok = { ADMIN_KEY, PROVIDER: 'coturn', COTURN_SECRET: 's', COTURN_URLS: 'turn:a' };
    expect(() => envFromVars({ ...ok, MAX_TTL: 'abc' }, memoryStorage())).toThrow('MAX_TTL');
  });

  it('builds an env with default and explicit MAX_TTL', () => {
    const ok = { ADMIN_KEY, PROVIDER: 'coturn', COTURN_SECRET: 's', COTURN_URLS: 'turn:a, turn:b' };
    expect(envFromVars(ok, memoryStorage()).maxTtl).toBe(86400);
    expect(envFromVars({ ...ok, MAX_TTL: '600' }, memoryStorage()).maxTtl).toBe(600);
  });
});

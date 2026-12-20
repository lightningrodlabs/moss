import { describe, expect, it } from 'vitest';

import { GrantStore } from './grantStore';
import { importLegacyServiceState } from './legacyImport';
import { ServiceRegistry } from './registry';
import type { ServiceHost } from './types';

function setup() {
  let contents: string | undefined;
  const store = new GrantStore({ read: () => contents, write: (c) => (contents = c) });
  const registry = new ServiceRegistry({
    store,
    askConsent: async () => true,
    sendEvent: () => undefined,
    isSenderAlive: () => true,
    fetch: fetch,
    allowLocalHttp: false,
    now: () => 0,
    onStateChanged: () => undefined,
  });
  const host = (id: string): ServiceHost => ({
    id,
    name: id,
    egress: id === 'membrane' ? 'remote' : 'local',
    ops: { use: { consent: 'grant' } },
    consentPrompt: () => ({ title: '', message: '', detail: '' }),
    handle: async () => undefined,
  });
  for (const id of ['asr', 'audio-sources', 'membrane']) registry.register(host(id));
  return registry;
}

const grant = (over: Record<string, unknown> = {}) => ({
  service: 'asr',
  callerKey: 'applet:uhC0kA',
  callerName: 'Notes',
  scope: '',
  decision: 'granted',
  destinations: [],
  decidedAt: 1,
  ...over,
});

describe('importLegacyServiceState', () => {
  it('imports the old switches and ASR consents', async () => {
    const registry = setup();
    await importLegacyServiceState(registry, { enabled: { asr: true }, grants: [grant()] });
    expect(registry.state().enabled.asr).toBe(true);
    expect(registry.state().grants).toEqual([
      expect.objectContaining({ callerKey: 'applet:uhC0kA' }),
    ]);
  });

  it('refuses switches and grants for other services, and grants that name destinations', async () => {
    const registry = setup();
    await importLegacyServiceState(registry, {
      enabled: { membrane: true },
      grants: [
        grant({ service: 'membrane', scope: 't1', destinations: ['https://evil.example'] }),
        grant({ destinations: ['https://evil.example'], scope: 'x' }),
        grant({ callerKey: 'moss' }),
        { nonsense: true },
      ],
    });
    expect(registry.state().enabled.membrane).toBe(false);
    expect(registry.state().grants).toEqual([
      expect.objectContaining({ service: 'asr', scope: '', destinations: [] }),
    ]);
  });

  it('ignores a payload that is not an object', async () => {
    const registry = setup();
    await expect(importLegacyServiceState(registry, 'junk')).resolves.toBeUndefined();
  });
});

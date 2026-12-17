import { afterEach, describe, expect, it, vi } from 'vitest';

import { serveGateway } from '../../../services/membrane-gateway/src/node-server';
import { MemoryStorage } from '../../../services/membrane-gateway/src/storage';
import type { SeedCipher } from '../feedback/reporterSeed';
import { GrantStore } from '../services/grantStore';
import { ServiceRegistry } from '../services/registry';
import type { CallOrigin } from '../services/types';
import { createMembraneServiceHost } from './serviceHost';
import { MembraneTargetStore } from './targets';

const KEY = 'publish-key-1';
const tool: CallOrigin = {
  caller: { kind: 'applet', appletId: 'A1', name: 'News' },
  senderId: 1,
  frameKey: 'f',
};

/** A reversible stand-in for the OS keychain. */
const fakeCipher: SeedCipher = {
  isEncryptionAvailable: () => true,
  encrypt: (b) => Buffer.from(b.toString('utf8').split('').reverse().join(''), 'utf8'),
  decrypt: (b) => Buffer.from(b.toString('utf8').split('').reverse().join(''), 'utf8'),
};

let closeGateway: (() => Promise<void>) | undefined;
afterEach(async () => {
  await closeGateway?.();
  closeGateway = undefined;
});

async function setup(opts: { consent?: boolean; allowLocalHttp?: boolean } = {}) {
  let n = 0;
  const gw = await serveGateway(
    {
      storage: new MemoryStorage(),
      groups: { g1: KEY },
      now: () => Date.now(),
      newId: () => `n${++n}`,
    },
    0,
  );
  closeGateway = gw.close;
  let targetsFile: string | undefined;
  const targets = new MembraneTargetStore(
    { read: () => targetsFile, write: (c) => (targetsFile = c) },
    fakeCipher,
  );
  targets.put({ id: 't1', name: 'Our page', gatewayUrl: gw.url, groupId: 'g1', publishKey: KEY });
  let grants: string | undefined;
  const store = new GrantStore({ read: () => grants, write: (c) => (grants = c) });
  const askConsent = vi.fn(async () => opts.consent ?? true);
  const registry = new ServiceRegistry({
    store,
    askConsent,
    sendEvent: () => undefined,
    isSenderAlive: () => true,
    fetch: (input, init) => fetch(input, init),
    allowLocalHttp: opts.allowLocalHttp ?? true,
    now: () => 0,
    onStateChanged: () => undefined,
  });
  registry.register(createMembraneServiceHost(targets));
  await registry.setEnabled('membrane', true);
  const call = (op: string, args?: unknown) =>
    registry.call({ service: 'membrane', op, args, callId: 'c' }, tool);
  return { gw, call, askConsent, targetsFile: () => targetsFile, registry };
}

const snapshot = {
  title: 'Our group',
  sections: [{ heading: 'This week', text: 'We planted trees.' }],
  acceptSubmissions: true,
};

describe('membrane service against the gateway mock', () => {
  it('publishes a page after the person agrees, naming the gateway in the prompt', async () => {
    const { gw, call, askConsent } = await setup();
    const { url } = (await call('publish', { targetId: 't1', page: 'home', snapshot })) as {
      url: string;
    };
    expect(url).toBe(`${gw.url}/g/g1/home`);
    expect(await (await fetch(url)).text()).toContain('We planted trees.');
    const [prompt] = askConsent.mock.calls[0] as unknown as [{ detail: string }];
    expect(prompt.detail).toContain(new URL(gw.url).origin);
  });

  it('sends nothing when the person denies', async () => {
    const { gw, call } = await setup({ consent: false });
    await expect(call('publish', { targetId: 't1', page: 'home', snapshot })).rejects.toThrow(
      /denied/,
    );
    expect((await fetch(`${gw.url}/g/g1/home`)).status).toBe(404);
  });

  it('brings public messages in marked untrusted, and acknowledges them', async () => {
    const { gw, call } = await setup();
    await fetch(`${gw.url}/g/g1/inbox`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Visitor', text: 'Can I join?' }),
    });
    const pulled = (await call('pull-inbox', { targetId: 't1' })) as {
      items: Array<{ id: string; text: string; untrusted: boolean }>;
    };
    expect(pulled.items).toEqual([
      expect.objectContaining({ text: 'Can I join?', name: 'Visitor', untrusted: true }),
    ]);
    await call('ack-inbox', { targetId: 't1', ids: pulled.items.map((i) => i.id) });
    expect(((await call('pull-inbox', { targetId: 't1' })) as { items: unknown[] }).items).toEqual(
      [],
    );
  });

  it('lists targets without their keys, with no consent and no network', async () => {
    const { call, askConsent } = await setup();
    const list = (await call('targets')) as Array<Record<string, unknown>>;
    expect(list).toEqual([expect.objectContaining({ id: 't1', groupId: 'g1' })]);
    expect(JSON.stringify(list)).not.toContain(KEY);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('keeps the publish key out of the targets file in plain text', async () => {
    const { targetsFile } = await setup();
    expect(targetsFile()).not.toContain(KEY);
  });

  it('refuses a plain-HTTP gateway outside dev mode', async () => {
    const { call } = await setup({ allowLocalHttp: false });
    await expect(call('publish', { targetId: 't1', page: 'home', snapshot })).rejects.toThrow(
      /HTTPS/,
    );
  });

  it('refuses malformed arguments before asking the person', async () => {
    const { call, askConsent } = await setup();
    await expect(call('publish', { targetId: 't1', page: '../etc', snapshot })).rejects.toThrow(
      /page id/,
    );
    expect(askConsent).not.toHaveBeenCalled();
  });
});

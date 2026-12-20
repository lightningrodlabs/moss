import { describe, expect, it, vi } from 'vitest';
import { toBase64Url, type RelayConfig } from '@theweave/turn-broker-client';

import { createBroker } from '../../../services/turn-broker/src/handler';
import { coturnProvider } from '../../../services/turn-broker/src/providers';
import { memoryStorage } from '../../../services/turn-broker/src/storage';
import { GrantStore } from '../services/grantStore';
import { ServiceRegistry } from '../services/registry';
import type { CallOrigin } from '../services/types';
import { RelayConfigStore } from './configStore';
import { createRelayServiceHost, RELAY_SERVICE_ID, setGroupRelay } from './serviceHost';

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const BROKER = 'https://broker.example.org';
const GROUP = 'uhC0kGroupA';
const ADMIN_KEY = 'admin-key-0123456789';

const tool: CallOrigin = {
  caller: { kind: 'applet', appletId: 'A1', name: 'Calls', groupIds: [GROUP] },
  senderId: 1,
  frameKey: 'f',
};
const sameGroupTool: CallOrigin = {
  caller: { kind: 'applet', appletId: 'A2', name: 'Board', groupIds: [GROUP] },
  senderId: 1,
  frameKey: 'g',
};
const otherGroupTool: CallOrigin = {
  caller: { kind: 'applet', appletId: 'B1', name: 'Chat', groupIds: ['uhC0kGroupB'] },
  senderId: 1,
  frameKey: 'h',
};

interface Seen {
  url: string;
  body: Record<string, unknown>;
}

async function setup(
  opts: { consent?: boolean; allowLocalHttp?: boolean; enabled?: boolean; brokerUrl?: string } = {},
) {
  const storage = memoryStorage(() => NOW);
  await storage.putGroup({ id: 'g1', token: 'tok', blocked: [], dailyQuotaPerAgent: 20 });
  const broker = createBroker({
    storage,
    provider: coturnProvider({
      secret: 'coturn-secret',
      urls: ['turn:t.example.org:3478'],
      now: () => NOW,
    }),
    adminKey: ADMIN_KEY,
    now: () => NOW,
    maxTtl: 86400,
  });
  const seen: Seen[] = [];
  const fetchToBroker: typeof fetch = async (input, init) => {
    const request = new Request(input as string, init);
    seen.push({ url: request.url, body: JSON.parse(await request.clone().text()) });
    return broker(request);
  };

  const pair = (await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  // An AgentPubKey: 3 prefix bytes, the 32-byte Ed25519 key, 4 location bytes.
  const agentPubKey = new Uint8Array([0x84, 0x20, 0x24, ...raw, 1, 2, 3, 4]);
  const sign = vi.fn(async (digest: Uint8Array, key: Uint8Array) => {
    expect(Array.from(key)).toEqual(Array.from(agentPubKey));
    return new Uint8Array(
      await crypto.subtle.sign('Ed25519', pair.privateKey, new Uint8Array(digest)),
    );
  });

  const configs = new RelayConfigStore();
  const config: RelayConfig = {
    version: 1,
    brokerUrl: opts.brokerUrl ?? BROKER,
    groupId: 'g1',
    token: 'tok',
    label: 'Our relay',
  };
  configs.set(GROUP, { config, agentPubKey, groupName: 'Tennis Club' });

  let grants: string | undefined;
  const askConsent = vi.fn(async () => opts.consent ?? true);
  const registry = new ServiceRegistry({
    store: new GrantStore({ read: () => grants, write: (c) => (grants = c) }),
    askConsent,
    sendEvent: () => undefined,
    isSenderAlive: () => true,
    fetch: fetchToBroker,
    allowLocalHttp: opts.allowLocalHttp ?? false,
    now: () => NOW,
    onStateChanged: () => undefined,
  });
  registry.register(
    createRelayServiceHost({
      configs,
      sign,
      now: () => NOW,
      randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    }),
  );
  if (opts.enabled ?? true) await registry.setEnabled(RELAY_SERVICE_ID, true);
  const call = (op: string, args?: unknown, origin = tool) =>
    registry.call({ service: RELAY_SERVICE_ID, op, args, callId: 'c' }, origin);
  return { call, askConsent, seen, registry, configs, config, agentPubKey, raw, storage, sign };
}

type IceReply = { iceServers: Array<{ urls: string | string[] }>; expiresAt: number };
const turnUrls = (reply: unknown): string[] =>
  (reply as IceReply).iceServers.flatMap((s) => (Array.isArray(s.urls) ? s.urls : [s.urls]));

describe('relay service against a broker', () => {
  it('returns TURN servers after the person agrees, naming the broker in the prompt', async () => {
    const { call, askConsent } = await setup();
    const reply = await call('ice-servers', { groupId: GROUP });
    expect(turnUrls(reply)).toEqual(['turn:t.example.org:3478']);
    expect((reply as IceReply).expiresAt).toBe(NOW + 86400 * 1000);
    const [prompt] = askConsent.mock.calls[0] as unknown as [
      { title: string; message: string; detail: string },
    ];
    expect(prompt.title).toBe('Use the relay of Tennis Club?');
    expect(prompt.message).toBe('Calls wants to use the relay of the group Tennis Club');
    expect(prompt.detail).toBe(
      'When a network blocks a direct WebRTC connection, a relay (a TURN server) forwards the ' +
        `traffic instead. To get access, Moss contacts ${BROKER} and sends it your key in this ` +
        'group, with a signature, and the ID of the group. The operator of that server sees ' +
        'your IP address and when you ask. The relay sees who you connect to and how much you ' +
        'send, but not the content. You can revoke this permission later in Services → Relay.',
    );
  });

  it('uses the first of the caller groups with a relay when no groupId is given', async () => {
    const { call } = await setup();
    expect(turnUrls(await call('ice-servers'))).toEqual(['turn:t.example.org:3478']);
  });

  it('sends nothing to the broker when the person denies', async () => {
    const { call, seen } = await setup({ consent: false });
    await expect(call('ice-servers', { groupId: GROUP })).rejects.toThrow(
      'Calls was denied access to Relay',
    );
    expect(seen).toEqual([]);
  });

  it('sends nothing to the broker when the switch is off', async () => {
    const { call, seen, askConsent } = await setup({ enabled: false });
    await expect(call('ice-servers', { groupId: GROUP })).rejects.toThrow(/switched off/);
    expect(seen).toEqual([]);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('hides a relay from a tool outside its group', async () => {
    const { call, seen, askConsent } = await setup();
    await expect(call('ice-servers', { groupId: GROUP }, otherGroupTool)).rejects.toThrow(
      /Unknown relay/,
    );
    await expect(call('ice-servers', undefined, otherGroupTool)).rejects.toThrow(/Unknown relay/);
    expect(await call('status', undefined, otherGroupTool)).toEqual({ groups: [] });
    expect(seen).toEqual([]);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('lists the group relay to its tools and to Moss, without asking', async () => {
    const { call, askConsent } = await setup();
    const expected = {
      groups: [{ mossGroupId: GROUP, brokerOrigin: BROKER, label: 'Our relay' }],
    };
    expect(await call('status')).toEqual(expected);
    expect(
      await call('status', undefined, { caller: { kind: 'moss' }, senderId: 1, frameKey: 'm' }),
    ).toEqual(expected);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('lists no relay to a tool while the service is off', async () => {
    const { call } = await setup({ enabled: false });
    expect(await call('status')).toEqual({ groups: [] });
  });

  it('asks a second tool for its own grant, then serves it the cached credentials', async () => {
    const { call, askConsent, seen } = await setup();
    const first = await call('ice-servers', { groupId: GROUP });
    const second = await call('ice-servers', { groupId: GROUP }, sameGroupTool);
    expect(askConsent).toHaveBeenCalledTimes(2);
    expect(second).toEqual(first);
    expect(seen).toHaveLength(1);
  });

  it('revokes the group grants when the broker origin changes', async () => {
    const { call, askConsent, registry, configs, config, agentPubKey } = await setup();
    await call('ice-servers', { groupId: GROUP });
    await setGroupRelay(configs, registry, GROUP, {
      config: { ...config, brokerUrl: 'https://other.example.org' },
      agentPubKey,
    });
    expect(registry.state().grants.filter((g) => g.service === RELAY_SERVICE_ID)).toEqual([]);
    await call('ice-servers', { groupId: GROUP }).catch(() => undefined);
    expect(askConsent).toHaveBeenCalledTimes(2);
  });

  it('keeps the cached credentials when the same record is set again', async () => {
    const { call, registry, configs, config, agentPubKey, seen } = await setup();
    await call('ice-servers', { groupId: GROUP });
    await setGroupRelay(configs, registry, GROUP, { config: { ...config }, agentPubKey });
    await setGroupRelay(configs, registry, GROUP, {
      config: { ...config },
      agentPubKey: new Uint8Array(agentPubKey),
    });
    await call('ice-servers', { groupId: GROUP });
    expect(seen).toHaveLength(1);
  });

  it('keeps the grants but drops the cached credentials when only the token changes', async () => {
    const { call, askConsent, registry, configs, config, agentPubKey, seen, storage } =
      await setup();
    await call('ice-servers', { groupId: GROUP });
    await storage.putGroup({ id: 'g1', token: 'tok2', blocked: [], dailyQuotaPerAgent: 20 });
    await setGroupRelay(configs, registry, GROUP, {
      config: { ...config, token: 'tok2' },
      agentPubKey,
    });
    await call('ice-servers', { groupId: GROUP });
    expect(askConsent).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(2);
    expect(seen[1].body.token).toBe('tok2');
  });

  it('removes the relay and its grants', async () => {
    const { call, registry, configs } = await setup();
    await call('ice-servers', { groupId: GROUP });
    await setGroupRelay(configs, registry, GROUP, undefined);
    expect(registry.state().grants).toEqual([]);
    expect(await call('status')).toEqual({ groups: [] });
  });

  it('reports a broker refusal as relay:{reason}', async () => {
    const { call, storage } = await setup();
    await storage.putGroup({
      id: 'g1',
      token: 'tok',
      blocked: [],
      dailyQuotaPerAgent: 20,
      paidUntil: NOW - 1,
    });
    await expect(call('ice-servers', { groupId: GROUP })).rejects.toThrow(/relay:payment/);
  });

  it('signs the request with the Ed25519 key inside the stored AgentPubKey', async () => {
    const { call, seen, raw, sign } = await setup();
    await call('ice-servers', { groupId: GROUP });
    expect(sign).toHaveBeenCalledTimes(1);
    expect(seen[0].url).toBe(`${BROKER}/v1/groups/g1/ice-servers`);
    expect(seen[0].body.agent).toBe(toBase64Url(raw));
  });

  it('refuses a plain-HTTP broker outside dev mode', async () => {
    const { call, seen } = await setup({ brokerUrl: 'http://b.example' });
    await expect(call('ice-servers', { groupId: GROUP })).rejects.toThrow(/HTTPS/);
    expect(seen).toEqual([]);
  });
});

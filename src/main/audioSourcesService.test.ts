import { describe, expect, it, vi } from 'vitest';

import { createAudioSourcesServiceHost } from './audioSourcesService';
import { GrantStore } from './services/grantStore';
import { ServiceRegistry } from './services/registry';
import type { CallOrigin } from './services/types';

function setup(enabled: boolean) {
  let contents: string | undefined;
  const store = new GrantStore({ read: () => contents, write: (c) => (contents = c) });
  const askConsent = vi.fn(async () => true);
  const registry = new ServiceRegistry({
    store,
    askConsent,
    sendEvent: () => undefined,
    isSenderAlive: () => true,
    fetch: vi.fn() as unknown as typeof fetch,
    allowLocalHttp: false,
    now: () => 0,
    onStateChanged: () => undefined,
  });
  const request = vi.fn(async () => ({ status: 'cancelled' as const }));
  const watchSender = vi.fn();
  registry.register(createAudioSourcesServiceHost({ request, watchSender }));
  if (!enabled) store.setEnabled('audio-sources', false);
  return { registry, request, watchSender, askConsent };
}

const crossGroup: CallOrigin = {
  caller: { kind: 'cross-group', toolId: 'tool-x', name: 'Tool X' },
  senderId: 7,
  frameKey: 'f',
};

describe('audio-sources service host', () => {
  it('refuses with reason disabled while switched off, without opening the picker', async () => {
    const { registry, request } = setup(false);
    await expect(
      registry.call({ service: 'audio-sources', op: 'request', callId: 'r1' }, crossGroup),
    ).resolves.toEqual({ status: 'refused', reason: 'disabled' });
    expect(request).not.toHaveBeenCalled();
  });

  it('passes the call id, tool name and window to the grant engine, with no consent dialog', async () => {
    const { registry, request, watchSender, askConsent } = setup(true);
    await registry.call({ service: 'audio-sources', op: 'request', callId: 'r1' }, crossGroup);
    expect(request).toHaveBeenCalledWith({ requestId: 'r1', toolName: 'Tool X', targetId: 7 });
    expect(watchSender).toHaveBeenCalledWith(7);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('starts on, because the picker asks on every request', () => {
    let contents: string | undefined;
    const registry = new ServiceRegistry({
      store: new GrantStore({ read: () => contents, write: (c) => (contents = c) }),
      askConsent: async () => false,
      sendEvent: () => undefined,
      isSenderAlive: () => true,
      fetch: vi.fn() as unknown as typeof fetch,
      allowLocalHttp: false,
      now: () => 0,
      onStateChanged: () => undefined,
    });
    registry.register(createAudioSourcesServiceHost({ request: vi.fn(), watchSender: vi.fn() }));
    expect(registry.isEnabled('audio-sources')).toBe(true);
  });

  it('is not available to Moss itself', async () => {
    const { registry } = setup(true);
    await expect(
      registry.call(
        { service: 'audio-sources', op: 'request', callId: 'r1' },
        { caller: { kind: 'moss' }, senderId: 1, frameKey: 'm' },
      ),
    ).rejects.toThrow(/does not accept/);
  });
});

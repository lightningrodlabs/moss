import { describe, expect, it, vi } from 'vitest';

import { GrantStore } from '../../services/grantStore';
import { CLOSE_REASONS, ServiceRegistry } from '../../services/registry';
import type { CallOrigin } from '../../services/types';
import { AsrBroker } from '../broker';
import { computeAsrCapabilities } from '../capabilities';
import { createAsrServiceHost, parsePushAudio, parseSessionOptions } from '../serviceHost';
import { SessionRegistry } from '../sessionRegistry';
import { FakeWhisperServer, asWhisperServer } from './fakeWhisperServer';

const tool: CallOrigin = {
  caller: { kind: 'applet', appletId: 'A1', name: 'Notes' },
  senderId: 1,
  frameKey: 'f1',
};

function setup(enabled = true) {
  let contents: string | undefined;
  const store = new GrantStore({ read: () => contents, write: (c) => (contents = c) });
  const events: Array<{ sessionId?: string; event: unknown }> = [];
  const askConsent = vi.fn(async () => true);
  const registry = new ServiceRegistry({
    store,
    askConsent,
    sendEvent: (_id, m) => events.push({ sessionId: m.sessionId, event: m.event }),
    isSenderAlive: () => true,
    fetch: vi.fn() as unknown as typeof fetch,
    allowLocalHttp: false,
    now: () => 0,
    onStateChanged: () => undefined,
  });
  const broker = new AsrBroker({
    server: { command: ['noop'], modelPath: '/dev/null' },
    serverFactory: (cfg) =>
      asWhisperServer(
        new FakeWhisperServer(cfg, {
          transcribe: () => ({ segments: [{ text: 'hello', tStart: 0, tEnd: 0 }], inferMs: 1 }),
        }),
      ),
  });
  registry.register(
    createAsrServiceHost({
      handlers: {
        getBroker: () => broker,
        registry: new SessionRegistry(),
        getCapabilities: () => computeAsrCapabilities({ modelPath: '/tmp/ggml-base.en.bin' }),
      },
      emitToSession: (id, ev) => registry.emitToSession('asr', id, ev),
    }),
  );
  if (enabled) store.setEnabled('asr', true);
  const call = (op: string, args?: unknown) =>
    registry.call({ service: 'asr', op, args, callId: 'c' }, tool);
  return { registry, events, askConsent, call, broker };
}

describe('asr service host', () => {
  it('reports capabilities with available folded to false while switched off', async () => {
    const { call } = setup(false);
    const caps = (await call('capabilities')) as { asr: { available: boolean; model: string } };
    expect(caps.asr.available).toBe(false);
    expect(caps.asr.model).not.toBe('');
  });

  it('reports idle status while switched off', async () => {
    const { call } = setup(false);
    await expect(call('status')).resolves.toEqual({ status: 'idle' });
  });

  it('asks once, opens a session and routes finals to the opening frame', async () => {
    const { call, events, askConsent } = setup();
    const { sessionId } = (await call('open-session', { language: 'en' })) as { sessionId: string };
    await call('push-audio', { sessionId, pcm: new Uint8Array(32_000), endOfUtterance: true });
    expect(askConsent).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      { sessionId, event: expect.objectContaining({ kind: 'final', text: 'hello' }) },
    ]);
    await call('close-session', { sessionId });
  });

  it('refuses warm-up before the tool holds a grant', async () => {
    const { call, askConsent } = setup();
    await expect(call('warm-up')).rejects.toThrow(/no access/);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('tells the tool why its session closed when the person switches ASR off', async () => {
    const { registry, call, events, broker } = setup();
    const { sessionId } = (await call('open-session')) as { sessionId: string };
    await registry.setEnabled('asr', false);
    expect(events).toContainEqual({
      sessionId,
      event: { kind: 'error', error: CLOSE_REASONS.switchedOff },
    });
    expect(broker.openSessionCount).toBe(0);
  });
});

describe('asr argument parsing', () => {
  it('rejects unknown and mistyped session options', () => {
    expect(() => parseSessionOptions({ model: 'x' })).toThrow(/Unknown/);
    expect(() => parseSessionOptions({ channels: 3 })).toThrow(/Bad/);
    expect(parseSessionOptions({ language: 'de', vad: false })).toEqual({
      language: 'de',
      vad: false,
    });
  });

  it('requires pcm bytes for push-audio', () => {
    expect(() => parsePushAudio({ sessionId: 's', pcm: [1, 2] })).toThrow(/pcm/);
  });
});

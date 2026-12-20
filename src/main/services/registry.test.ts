import { describe, expect, it, vi } from 'vitest';

import { createEgress, EgressRefusedError } from './egress';
import { GrantStore } from './grantStore';
import { CLOSE_REASONS, ServiceRegistry } from './registry';
import type { CallOrigin, HandlerContext, ServiceHost } from './types';

const applet = (appletId = 'A1'): CallOrigin => ({
  caller: { kind: 'applet', appletId, name: `Tool ${appletId}` },
  senderId: 1,
  frameKey: 'frame-1',
});
const moss: CallOrigin = { caller: { kind: 'moss' }, senderId: 1, frameKey: 'moss:dictation' };

function memoryStore(initial?: string) {
  let contents = initial;
  const store = new GrantStore({ read: () => contents, write: (c) => (contents = c) });
  return { store, contents: () => contents };
}

function setup(
  opts: {
    consent?: boolean | (() => Promise<boolean>);
    enabled?: boolean;
    handleGate?: () => Promise<void>;
  } = {},
) {
  const { store } = memoryStore();
  const events: unknown[] = [];
  const askConsent = vi.fn(async () =>
    typeof opts.consent === 'function' ? opts.consent() : (opts.consent ?? true),
  );
  const alive = new Set([1, 2]);
  const fetchMock = vi.fn(async () => new Response('ok'));
  const registry = new ServiceRegistry({
    store,
    askConsent,
    sendEvent: (senderId, m) => events.push({ senderId, ...m }),
    isSenderAlive: (id) => alive.has(id),
    fetch: fetchMock as unknown as typeof fetch,
    allowLocalHttp: false,
    now: () => 1000,
    onStateChanged: () => undefined,
  });
  const closed: Array<[string, string]> = [];
  let n = 0;
  const seenCtx: HandlerContext[] = [];
  const host: ServiceHost = {
    id: 'svc',
    name: 'Service',
    egress: 'local',
    ops: {
      info: { consent: 'none' },
      use: { consent: 'grant' },
      warm: { consent: 'grant', requireExistingGrant: true },
      pick: { consent: 'each', callers: ['applet', 'cross-group'] },
      open: { consent: 'grant', session: 'opens' },
      push: { consent: 'grant', session: 'uses' },
      close: { consent: 'grant', session: 'closes' },
      off: { consent: 'grant', disabledReply: () => 'refused' },
    },
    consentPrompt: (caller) => ({
      title: 't',
      message: `m ${JSON.stringify(caller)}`,
      detail: 'd',
    }),
    handle: async (op, _args, ctx) => {
      seenCtx.push(ctx);
      if (opts.handleGate) await opts.handleGate();
      if (op === 'open') return { sessionId: `s${++n}` };
      return `${op}-done`;
    },
    closeSession: async (id, reason) => {
      closed.push([id, reason]);
    },
  };
  registry.register(host);
  if (opts.enabled !== false) store.setEnabled('svc', true);
  return { registry, store, events, askConsent, closed, alive, seenCtx, fetchMock };
}

const call = (op: string, args?: unknown) => ({ service: 'svc', op, args, callId: 'c1' });

describe('ServiceRegistry switch', () => {
  it('runs `none` operations while the service is off', async () => {
    const { registry } = setup({ enabled: false });
    await expect(registry.call(call('info'), applet())).resolves.toBe('info-done');
  });

  it('refuses other operations while the service is off, without asking', async () => {
    const { registry, askConsent } = setup({ enabled: false });
    await expect(registry.call(call('use'), applet())).rejects.toThrow(/switched off/);
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('returns the declared reply instead of an error when one is declared', async () => {
    const { registry } = setup({ enabled: false });
    await expect(registry.call(call('off'), applet())).resolves.toBe('refused');
  });

  it('describes services with the switch state and consent modes', () => {
    const { registry } = setup();
    const [d] = registry.describe();
    expect(d).toMatchObject({ id: 'svc', enabled: true, egress: 'local' });
    expect(d.ops).toContainEqual({ name: 'pick', consent: 'each' });
  });
});

describe('ServiceRegistry grants', () => {
  it('asks once, then remembers the grant', async () => {
    const { registry, askConsent } = setup();
    await registry.call(call('use'), applet());
    await registry.call(call('use'), applet());
    expect(askConsent).toHaveBeenCalledTimes(1);
  });

  it('asks once for concurrent first calls', async () => {
    let release!: (v: boolean) => void;
    const { registry, askConsent } = setup({
      consent: () => new Promise<boolean>((r) => (release = r)),
    });
    const a = registry.call(call('use'), applet());
    const b = registry.call(call('use'), applet());
    await Promise.resolve();
    release(true);
    await expect(Promise.all([a, b])).resolves.toEqual(['use-done', 'use-done']);
    expect(askConsent).toHaveBeenCalledTimes(1);
  });

  it('remembers a denial and does not ask again', async () => {
    const { registry, askConsent } = setup({ consent: false });
    await expect(registry.call(call('use'), applet())).rejects.toThrow(/denied/);
    await expect(registry.call(call('use'), applet())).rejects.toThrow(/denied/);
    expect(askConsent).toHaveBeenCalledTimes(1);
  });

  it('keeps grants separate per caller', async () => {
    const { registry, askConsent } = setup();
    await registry.call(call('use'), applet('A1'));
    await registry.call(call('use'), applet('A2'));
    expect(askConsent).toHaveBeenCalledTimes(2);
  });

  it('refuses a requireExistingGrant operation without asking', async () => {
    const { registry, askConsent } = setup();
    await expect(registry.call(call('warm'), applet())).rejects.toThrow(/no access/);
    expect(askConsent).not.toHaveBeenCalled();
    await registry.call(call('use'), applet());
    await expect(registry.call(call('warm'), applet())).resolves.toBe('warm-done');
  });

  it('lets Moss itself call without a grant, but not while the service is off', async () => {
    const { registry, askConsent, store } = setup();
    await expect(registry.call(call('use'), moss)).resolves.toBe('use-done');
    expect(askConsent).not.toHaveBeenCalled();
    store.setEnabled('svc', false);
    await expect(registry.call(call('use'), moss)).rejects.toThrow(/switched off/);
  });

  it('does not ask for `each` operations: the service asks itself', async () => {
    const { registry, askConsent } = setup();
    await registry.call(call('pick'), applet());
    expect(askConsent).not.toHaveBeenCalled();
  });

  it('refuses caller kinds an operation does not accept', async () => {
    const { registry } = setup();
    const crossGroup: CallOrigin = {
      caller: { kind: 'cross-group', toolId: 'T', name: 'T' },
      senderId: 1,
      frameKey: 'f',
    };
    await expect(registry.call(call('use'), crossGroup)).rejects.toThrow(/does not accept/);
    await expect(registry.call(call('pick'), crossGroup)).resolves.toBe('pick-done');
  });
});

describe('ServiceRegistry sessions', () => {
  it('lets only the opener use a session', async () => {
    const { registry } = setup();
    const { sessionId } = (await registry.call(call('open'), applet('A1'))) as {
      sessionId: string;
    };
    await registry.call(call('use'), applet('A2'));
    await expect(registry.call(call('push', { sessionId }), applet('A2'))).rejects.toThrow(
      /belongs to another caller/,
    );
    await expect(registry.call(call('push', { sessionId }), applet('A1'))).resolves.toBe(
      'push-done',
    );
  });

  it('forgets a session once it is closed', async () => {
    const { registry } = setup();
    const { sessionId } = (await registry.call(call('open'), applet())) as { sessionId: string };
    await registry.call(call('close', { sessionId }), applet());
    await expect(registry.call(call('push', { sessionId }), applet())).rejects.toThrow(
      /does not exist/,
    );
  });

  it('closes the sessions of a released frame and refuses one still opening for it', async () => {
    const { registry, closed } = setup();
    await registry.call(call('open'), applet());
    await registry.releaseFrame(1, 'frame-1');
    expect(closed).toEqual([['s1', CLOSE_REASONS.frameGone]]);
    await expect(registry.call(call('open'), applet())).rejects.toThrow(/closed with its view/);
    expect(closed).toHaveLength(1);
  });

  it('closes the sessions of a window that went away', async () => {
    const { registry, closed } = setup();
    await registry.call(call('open'), applet());
    await registry.releaseSender(1);
    expect(closed).toHaveLength(1);
    expect(registry.openSessionCount()).toBe(0);
  });

  it('closes every session of a service that is switched off', async () => {
    const { registry, closed } = setup();
    await registry.call(call('open'), applet('A1'));
    await registry.call(call('open'), moss);
    await registry.setEnabled('svc', false);
    expect(closed.map(([, r]) => r)).toEqual([
      CLOSE_REASONS.switchedOff,
      CLOSE_REASONS.switchedOff,
    ]);
  });

  it('revoking a grant closes only that caller’s sessions and asks again next time', async () => {
    const { registry, closed, askConsent } = setup();
    await registry.call(call('open'), applet('A1'));
    await registry.call(call('open'), applet('A2'));
    await registry.revoke('svc', 'applet:A1');
    expect(closed).toEqual([['s1', CLOSE_REASONS.revoked]]);
    await registry.call(call('use'), applet('A1'));
    expect(askConsent).toHaveBeenCalledTimes(3);
  });

  it('routes session events to the frame that opened the session', async () => {
    const { registry, events } = setup();
    await registry.call(call('open'), applet());
    registry.emitToSession('svc', 's1', { kind: 'final' });
    registry.emitToSession('svc', 'unknown', { kind: 'final' });
    expect(events).toEqual([
      {
        senderId: 1,
        frameKey: 'frame-1',
        service: 'svc',
        sessionId: 's1',
        event: { kind: 'final' },
      },
    ]);
  });
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('ServiceRegistry changes while a call is in flight', () => {
  it('refuses a call whose service was switched off while the person was asked', async () => {
    const answer = deferred<boolean>();
    const { registry, seenCtx } = setup({ consent: () => answer.promise });
    const pending = registry.call(call('use'), applet());
    await Promise.resolve();
    await registry.setEnabled('svc', false);
    answer.resolve(true);
    await expect(pending).rejects.toThrow(/switched off/);
    expect(seenCtx).toHaveLength(0);
  });

  it('closes a session whose service was switched off while it opened', async () => {
    const gate = deferred<void>();
    let blocking = false;
    const { registry, closed } = setup({
      handleGate: () => (blocking ? gate.promise : Promise.resolve()),
    });
    await registry.call(call('use'), applet());
    blocking = true;
    const pending = registry.call(call('open'), applet());
    await new Promise((r) => setTimeout(r, 0));
    await registry.setEnabled('svc', false);
    gate.resolve();
    await expect(pending).rejects.toThrow(/switched off/);
    expect(closed).toEqual([['s1', CLOSE_REASONS.switchedOff]]);
    expect(registry.openSessionCount('svc')).toBe(0);
  });

  it('closes a session whose grant was revoked while it opened', async () => {
    const gate = deferred<void>();
    let blocking = false;
    const { registry, closed } = setup({
      handleGate: () => (blocking ? gate.promise : Promise.resolve()),
    });
    await registry.call(call('use'), applet());
    blocking = true;
    const pending = registry.call(call('open'), applet());
    await new Promise((r) => setTimeout(r, 0));
    await registry.revoke('svc', 'applet:A1');
    gate.resolve();
    await expect(pending).rejects.toThrow(/revoked/);
    expect(closed).toEqual([['s1', CLOSE_REASONS.revoked]]);
  });

  it('refuses the result of a one-shot call whose grant was revoked while it ran', async () => {
    const gate = deferred<void>();
    let blocking = false;
    const { registry } = setup({
      handleGate: () => (blocking ? gate.promise : Promise.resolve()),
    });
    await registry.call(call('use'), applet());
    blocking = true;
    const pending = registry.call(call('use'), applet());
    await new Promise((r) => setTimeout(r, 0));
    await registry.revoke('svc', 'applet:A1');
    gate.resolve();
    await expect(pending).rejects.toThrow(/revoked/);
  });

  it('closes a session opened by a page that navigated away while it opened', async () => {
    const gate = deferred<void>();
    let blocking = false;
    const { registry, closed } = setup({
      handleGate: () => (blocking ? gate.promise : Promise.resolve()),
    });
    await registry.call(call('use'), applet());
    blocking = true;
    const pending = registry.call(call('open'), applet());
    await new Promise((r) => setTimeout(r, 0));
    await registry.releaseSender(1);
    gate.resolve();
    await expect(pending).rejects.toThrow(CLOSE_REASONS.frameGone);
    expect(closed).toEqual([['s1', CLOSE_REASONS.frameGone]]);
  });
});

describe('ServiceRegistry egress after a change', () => {
  it('refuses to send once the service is switched off during the call', async () => {
    const { store } = memoryStore();
    store.setEnabled('net', true);
    const fetchMock = vi.fn(async () => new Response('ok'));
    const registry = new ServiceRegistry({
      store,
      askConsent: async () => true,
      sendEvent: () => undefined,
      isSenderAlive: () => true,
      fetch: fetchMock as unknown as typeof fetch,
      allowLocalHttp: false,
      now: () => 1,
      onStateChanged: () => undefined,
    });
    const gate = deferred<void>();
    registry.register({
      id: 'net',
      name: 'Net',
      egress: 'remote',
      destinations: () => ['https://example.org'],
      ops: { send: { consent: 'grant' } },
      consentPrompt: () => ({ title: 't', message: 'm', detail: 'd' }),
      handle: async (_op, _args, ctx) => {
        await gate.promise;
        return ctx.egress.fetch('https://example.org/x');
      },
    });
    const pending = registry.call({ service: 'net', op: 'send', callId: 'c' }, applet());
    await new Promise((r) => setTimeout(r, 0));
    await registry.setEnabled('net', false);
    gate.resolve();
    await expect(pending).rejects.toThrow(/switched off/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('ServiceRegistry egress', () => {
  function remoteSetup(destinations: () => string[]) {
    const s = setup();
    const remote: ServiceHost = {
      id: 'net',
      name: 'Net',
      egress: 'remote',
      ops: { send: { consent: 'grant' }, info: { consent: 'none' } },
      scope: (_op, args) => (args as { target: string }).target,
      destinations: () => destinations(),
      consentPrompt: () => ({ title: 't', message: 'm', detail: 'd' }),
      handle: async (_op, args, ctx) => {
        await ctx.egress.fetch((args as { url: string }).url);
        return 'sent';
      },
    };
    s.registry.register(remote);
    s.store.setEnabled('net', true);
    return s;
  }

  it('lets a granted call reach the hosts its grant names', async () => {
    const s = remoteSetup(() => ['https://gw.example.org']);
    await expect(
      s.registry.call(
        {
          service: 'net',
          op: 'send',
          args: { target: 't', url: 'https://gw.example.org/x' },
          callId: 'c',
        },
        applet(),
      ),
    ).resolves.toBe('sent');
    expect(s.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses any other host', async () => {
    const s = remoteSetup(() => ['https://gw.example.org']);
    await expect(
      s.registry.call(
        {
          service: 'net',
          op: 'send',
          args: { target: 't', url: 'https://evil.example.com/' },
          callId: 'c',
        },
        applet(),
      ),
    ).rejects.toThrow(EgressRefusedError);
    expect(s.fetchMock).not.toHaveBeenCalled();
  });

  it('gives `none` operations no network at all', async () => {
    const s = remoteSetup(() => ['https://gw.example.org']);
    await expect(
      s.registry.call(
        {
          service: 'net',
          op: 'info',
          args: { target: 't', url: 'https://gw.example.org/' },
          callId: 'c',
        },
        applet(),
      ),
    ).rejects.toThrow(/sends nothing/);
  });

  it('asks again when the destinations of a scope changed since the grant', async () => {
    let dest = ['https://gw.example.org'];
    const s = remoteSetup(() => dest);
    const send = {
      service: 'net',
      op: 'send',
      args: { target: 't', url: 'https://gw2.example.org/' },
      callId: 'c',
    };
    await s.registry.call(
      { ...send, args: { target: 't', url: 'https://gw.example.org/' } },
      applet(),
    );
    dest = ['https://gw2.example.org'];
    await s.registry.call(send, applet());
    expect(s.askConsent).toHaveBeenCalledTimes(2);
  });
});

describe('createEgress', () => {
  const ok = vi.fn(async () => new Response('ok')) as unknown as typeof fetch;

  it('refuses plain HTTP unless local HTTP is allowed and the host is local', async () => {
    const strict = createEgress({
      destinations: ['http://localhost:8787'],
      allowLocalHttp: false,
      fetch: ok,
    });
    await expect(strict.fetch('http://localhost:8787/x')).rejects.toThrow(/HTTPS/);
    const dev = createEgress({
      destinations: ['http://localhost:8787'],
      allowLocalHttp: true,
      fetch: ok,
    });
    await expect(dev.fetch('http://localhost:8787/x')).resolves.toBeInstanceOf(Response);
    const remoteHttp = createEgress({
      destinations: ['http://example.org'],
      allowLocalHttp: true,
      fetch: ok,
    });
    await expect(remoteHttp.fetch('http://example.org/')).rejects.toThrow(/HTTPS/);
  });

  it('does not follow redirects', async () => {
    const spy = vi.fn(async () => new Response('ok'));
    const e = createEgress({
      destinations: ['https://a.example'],
      allowLocalHttp: false,
      fetch: spy as unknown as typeof fetch,
    });
    await e.fetch('https://a.example/p');
    expect(spy).toHaveBeenCalledWith('https://a.example/p', { redirect: 'manual' });
  });
});

describe('GrantStore', () => {
  it('treats a damaged file as empty, which removes permissions, never adds them', () => {
    const { store } = memoryStore('{not json');
    expect(store.snapshot()).toEqual({ enabled: {}, grants: [] });
  });

  it('round-trips switches and grants through the file', () => {
    const m = memoryStore();
    m.store.setEnabled('asr', true);
    m.store.put({
      service: 'asr',
      callerKey: 'applet:A',
      callerName: 'A',
      scope: '',
      decision: 'granted',
      destinations: [],
      decidedAt: 1,
    });
    const reread = new GrantStore({ read: () => m.contents(), write: () => undefined });
    expect(reread.enabledChoice('asr')).toBe(true);
    expect(reread.find('asr', 'applet:A', '')?.decision).toBe('granted');
  });
});

describe('ServiceRegistry default switch', () => {
  const each = (id: string, defaultEnabled: boolean, consent: 'each' | 'grant'): ServiceHost => ({
    id,
    name: id,
    egress: 'local',
    defaultEnabled,
    ops: { go: { consent } },
    consentPrompt: () => ({ title: '', message: '', detail: '' }),
    handle: async () => 'went',
  });

  it('starts on only when declared, and the person can still turn it off', async () => {
    const { registry } = setup();
    registry.register(each('picker', true, 'each'));
    expect(registry.state().enabled.picker).toBe(true);
    await registry.setEnabled('picker', false);
    expect(registry.isEnabled('picker')).toBe(false);
    expect(registry.hasExplicitChoice('picker')).toBe(true);
  });

  it('refuses a default-on service that has grant operations', () => {
    const { registry } = setup();
    expect(() => registry.register(each('sneaky', true, 'grant'))).toThrow(/on by default/);
  });
});

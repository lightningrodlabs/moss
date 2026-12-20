import { describe, expect, it, vi } from 'vitest';

import { IframeStore } from './iframe-store.js';

/** Stand-in for an iframe's contentWindow: the store only compares identity. */
const fakeSource = (name: string) => ({ name }) as unknown as MessageEventSource;

describe('IframeStore readiness', () => {
  it('registers iframes as not ready', () => {
    const store = new IframeStore();
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source: fakeSource('a') });
    expect(store.appletIframes['applet1'][0].ready).toBe(false);
  });

  it('resolves immediately when the iframe is already ready', async () => {
    const store = new IframeStore();
    const source = fakeSource('a');
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source });
    store.markAppletIframeReady('applet1', source);
    const info = await store.waitForReadyAppletIframe('applet1', 'main', 1000);
    expect(info?.id).toBe('i1');
  });

  it('resolves when readiness arrives after the wait started', async () => {
    const store = new IframeStore();
    const source = fakeSource('a');
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source });
    const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
    store.markAppletIframeReady('applet1', source);
    expect((await pending)?.id).toBe('i1');
  });

  it('resolves when the iframe registers and readies after the wait started', async () => {
    const store = new IframeStore();
    const source = fakeSource('a');
    const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source });
    store.markAppletIframeReady('applet1', source);
    expect((await pending)?.id).toBe('i1');
  });

  it('resolves undefined when readiness never arrives', async () => {
    vi.useFakeTimers();
    try {
      const store = new IframeStore();
      store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source: fakeSource('a') });
      const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await pending).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not satisfy a main-view wait with a ready asset-view iframe', async () => {
    vi.useFakeTimers();
    try {
      const store = new IframeStore();
      const assetSource = fakeSource('asset');
      store.registerAppletIframe('applet1', { id: 'i2', subType: 'asset', source: assetSource });
      const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
      store.markAppletIframeReady('applet1', assetSource);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await pending).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not satisfy a wait for one applet with another applet becoming ready', async () => {
    vi.useFakeTimers();
    try {
      const store = new IframeStore();
      const otherSource = fakeSource('other');
      store.registerAppletIframe('applet2', { id: 'i3', subType: 'main', source: otherSource });
      const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
      store.markAppletIframeReady('applet2', otherSource);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await pending).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops readiness when the iframe unregisters', async () => {
    vi.useFakeTimers();
    try {
      const store = new IframeStore();
      const source = fakeSource('a');
      store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source });
      store.markAppletIframeReady('applet1', source);
      store.unregisterAppletIframe('applet1', 'i1');
      const pending = store.waitForReadyAppletIframe('applet1', 'main', 1000);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await pending).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores readiness from an unregistered source', () => {
    const store = new IframeStore();
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source: fakeSource('a') });
    store.markAppletIframeReady('applet1', fakeSource('stranger'));
    expect(store.appletIframes['applet1'][0].ready).toBe(false);
  });

  it('tracks cross-group iframe readiness independently', () => {
    const store = new IframeStore();
    const source = fakeSource('cg');
    store.registerCrossGroupIframe('tool1', { id: 'i1', subType: 'main', source });
    expect(store.crossGroupIframes['tool1'][0].ready).toBe(false);
    store.markCrossGroupIframeReady('tool1', source);
    expect(store.crossGroupIframes['tool1'][0].ready).toBe(true);
  });
});

describe('IframeStore.findIframeIdBySource', () => {
  it('finds an applet iframe by its window identity', () => {
    const store = new IframeStore();
    const src = fakeSource('a');
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source: src });
    store.registerCrossGroupIframe('tool1', { id: 'c1', subType: 'main', source: fakeSource('c') });
    expect(store.findIframeIdBySource(src)).toBe('i1');
  });

  it('finds a cross-group iframe too', () => {
    const store = new IframeStore();
    const src = fakeSource('c');
    store.registerCrossGroupIframe('tool1', { id: 'c1', subType: 'main', source: src });
    expect(store.findIframeIdBySource(src)).toBe('c1');
  });

  it('returns undefined for an unknown or null source', () => {
    const store = new IframeStore();
    store.registerAppletIframe('applet1', { id: 'i1', subType: 'main', source: fakeSource('a') });
    expect(store.findIframeIdBySource(fakeSource('zzz'))).toBeUndefined();
    expect(store.findIframeIdBySource(null)).toBeUndefined();
  });
});

describe('IframeStore.postMessageToCrossGroupIframes', () => {
  const postingSource = () => {
    const postMessage = vi.fn();
    return { source: { postMessage } as unknown as MessageEventSource, postMessage };
  };

  it('posts to every cross-group iframe in this window and to no applet iframe', async () => {
    const store = new IframeStore();
    const toolA = postingSource();
    const toolB = postingSource();
    const applet = postingSource();
    store.registerCrossGroupIframe('toolA', { id: 'a', subType: 'main', source: toolA.source });
    store.registerCrossGroupIframe('toolB', { id: 'b', subType: 'main', source: toolB.source });
    store.registerCrossGroupIframe('toolB', { id: 'w', subType: 'main', source: 'wal-window' });
    store.registerAppletIframe('applet1', { id: 'x', subType: 'main', source: applet.source });
    const message = { type: 'ui-hints-change', hints: { colorScheme: 'dark' } } as const;

    await store.postMessageToCrossGroupIframes(message);

    expect(toolA.postMessage).toHaveBeenCalledWith(message, { targetOrigin: '*' });
    expect(toolB.postMessage).toHaveBeenCalledOnce();
    expect(applet.postMessage).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';

import { ServiceBridge } from './service-bridge';

function setup() {
  let n = 0;
  const calls: unknown[] = [];
  const posted: unknown[] = [];
  const released: string[] = [];
  const bridge = new ServiceBridge({
    call: vi.fn(async (req) => {
      calls.push(req);
      return 'ok';
    }),
    releaseFrame: async (k) => {
      released.push(k);
    },
    postToFrame: (k, m) => posted.push([k, m]),
    newId: () => `id${++n}`,
  });
  return { bridge, calls, posted, released };
}

const tool = { kind: 'applet' as const, appletId: 'A', name: 'Tool' };

describe('ServiceBridge', () => {
  it('forwards a frame call with the caller and frame key', async () => {
    const { bridge, calls } = setup();
    await bridge.callFromFrame(tool, 'iframe-1', { service: 'asr', op: 'status' }, 'c1');
    expect(calls).toEqual([
      { service: 'asr', op: 'status', callId: 'c1', caller: tool, frameKey: 'iframe-1' },
    ]);
  });

  it('refuses a call from an unregistered frame', () => {
    const { bridge } = setup();
    expect(() => bridge.callFromFrame(tool, undefined, { service: 'asr', op: 'status' })).toThrow(
      /not registered/,
    );
  });

  it('posts tool frame events into the frame as service-event', () => {
    const { bridge, posted } = setup();
    bridge.deliver({
      frameKey: 'iframe-1',
      service: 'asr',
      sessionId: 's',
      event: { kind: 'final' },
    });
    expect(posted).toEqual([
      [
        'iframe-1',
        { type: 'service-event', service: 'asr', sessionId: 's', event: { kind: 'final' } },
      ],
    ]);
  });

  it('keeps Moss frame events in the renderer, for that frame only', async () => {
    const { bridge, posted, calls, released } = setup();
    const a = bridge.mossFrame();
    const b = bridge.mossFrame();
    const got: unknown[] = [];
    a.onEvent((e) => got.push(e.event));
    await a.call('asr', 'open-session', {});
    expect(calls[0]).toMatchObject({ caller: { kind: 'moss' }, frameKey: a.frameKey });
    bridge.deliver({ frameKey: a.frameKey, service: 'asr', event: 1 });
    bridge.deliver({ frameKey: b.frameKey, service: 'asr', event: 2 });
    expect(got).toEqual([1]);
    expect(posted).toEqual([]);
    await a.release();
    bridge.deliver({ frameKey: a.frameKey, service: 'asr', event: 3 });
    expect(got).toEqual([1]);
    expect(released).toEqual([a.frameKey]);
  });
});

import { describe, expect, it } from 'vitest';

import {
  describeServices,
  fakeServiceTransport,
  isServiceDescription,
  serviceEventsFor,
} from './services';

describe('serviceEventsFor', () => {
  it('delivers only the events of the named service', () => {
    const t = fakeServiceTransport();
    const got: unknown[] = [];
    serviceEventsFor(t, 'asr', (e) => got.push(e.event));
    t.emit({ service: 'membrane', event: 'x' });
    t.emit({ service: 'asr', sessionId: 's1', event: 'y' });
    expect(got).toEqual(['y']);
  });

  it('stops delivering after unsubscribe', () => {
    const t = fakeServiceTransport();
    const got: unknown[] = [];
    const off = serviceEventsFor(t, 'asr', (e) => got.push(e.event));
    off();
    t.emit({ service: 'asr', event: 'y' });
    expect(got).toEqual([]);
  });

  it('keeps delivering to other listeners when one throws', () => {
    const t = fakeServiceTransport();
    const got: unknown[] = [];
    serviceEventsFor(t, 'asr', () => {
      throw new Error('listener bug');
    });
    serviceEventsFor(t, 'asr', (e) => got.push(e.event));
    t.emit({ service: 'asr', event: 'z' });
    expect(got).toEqual(['z']);
  });
});

describe('describeServices', () => {
  it('asks the host and returns the well-formed descriptions', async () => {
    const desc = {
      id: 'asr',
      name: 'Transcription',
      enabled: true,
      egress: 'local',
      ops: [{ name: 'open-session', consent: 'grant' }],
    };
    const t = fakeServiceTransport({
      reply: (call) => (call.service === '*' && call.op === 'describe' ? [desc] : undefined),
    });
    await expect(describeServices(t)).resolves.toEqual([desc]);
  });

  it('rejects a malformed reply', async () => {
    const t = fakeServiceTransport({ reply: () => [{ id: 3 }] });
    await expect(describeServices(t)).rejects.toThrow(/Bad describe reply/);
  });
});

describe('isServiceDescription', () => {
  it('rejects an unknown consent mode', () => {
    expect(
      isServiceDescription({
        id: 'x',
        name: 'X',
        enabled: false,
        egress: 'local',
        ops: [{ name: 'a', consent: 'maybe' }],
      }),
    ).toBe(false);
  });
});

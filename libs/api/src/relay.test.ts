import { describe, expect, it } from 'vitest';

import { createRelayApi, RelayError } from './relay';
import { fakeServiceTransport } from './services';

const rejecting = (message: string) =>
  createRelayApi(
    fakeServiceTransport({
      reply: () => {
        throw new Error(message);
      },
    }),
  );

describe('createRelayApi', () => {
  it('is available when a group of the tool has a relay', async () => {
    const t = fakeServiceTransport({
      reply: () => ({ groups: [{ mossGroupId: 'g', brokerOrigin: 'https://b' }] }),
    });
    await expect(createRelayApi(t).available()).resolves.toBe(true);
    expect(t.calls.map((c) => [c.service, c.op])).toEqual([['relay', 'status']]);
  });

  it('is not available with no groups', async () => {
    const api = createRelayApi(fakeServiceTransport({ reply: () => ({ groups: [] }) }));
    await expect(api.available()).resolves.toBe(false);
  });

  it('returns the ice-servers reply', async () => {
    const reply = { iceServers: [{ urls: 'turn:x', username: 'u', credential: 'c' }], expiresAt: 5 };
    const t = fakeServiceTransport({ reply: () => reply });
    await expect(createRelayApi(t).iceServers()).resolves.toEqual(reply);
    expect(t.calls.map((c) => [c.service, c.op])).toEqual([['relay', 'ice-servers']]);
  });

  it('maps a broker refusal to its reason', async () => {
    const err = await rejecting('Error: relay:quota').iceServers().catch((e) => e);
    expect(err).toBeInstanceOf(RelayError);
    expect(err.reason).toBe('quota');
  });

  it('maps a consent denial to denied', async () => {
    for (const m of ['Chat was denied access to Relay', 'Chat has no access to Relay yet']) {
      const err = await rejecting(m).iceServers().catch((e) => e);
      expect(err).toBeInstanceOf(RelayError);
      expect(err.reason).toBe('denied');
    }
  });

  it('maps a switched-off or unknown relay to unavailable', async () => {
    for (const m of ['Relay is switched off in Moss settings', 'Unknown relay']) {
      const err = await rejecting(m).iceServers().catch((e) => e);
      expect(err.reason).toBe('unavailable');
    }
  });

  it('rethrows other errors unchanged', async () => {
    const err = await rejecting('boom').iceServers().catch((e) => e);
    expect(err).not.toBeInstanceOf(RelayError);
    expect(err.message).toBe('boom');
  });

  it('rejects a malformed reply', async () => {
    const api = createRelayApi(fakeServiceTransport({ reply: () => ({}) }));
    await expect(api.iceServers()).rejects.toThrow(/Bad/);
    await expect(api.available()).rejects.toThrow(/Bad/);
  });
});

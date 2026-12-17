import { describe, expect, it } from 'vitest';

import {
  AudioSourceUnavailableError,
  deliveryFromAudioSourceReply,
  isAudioSourceUnavailableError,
  requestAudioSourceDelivery,
} from '../audio-source-capture';
import { fakeServiceTransport } from '../services';

const port = {} as MessagePort;

describe('deliveryFromAudioSourceReply', () => {
  it('a grant with its port becomes a delivery', () => {
    const delivery = deliveryFromAudioSourceReply(
      { status: 'granted', label: 'System audio', canExcludeSelf: true },
      [port],
    );
    expect(delivery).toEqual({ label: 'System audio', canExcludeSelf: true, port });
  });

  it('a grant without a transferred port is a host error', () => {
    expect(() =>
      deliveryFromAudioSourceReply(
        { status: 'granted', label: 'System audio', canExcludeSelf: true },
        [],
      ),
    ).toThrow(/transferred no port/);
  });

  it('a cancel is null, so the Tool keeps its control', () => {
    expect(deliveryFromAudioSourceReply({ status: 'cancelled' }, [])).toBeNull();
  });

  it('a refusal throws a typed error carrying the host reason', () => {
    for (const reason of ['unsupported', 'disabled'] as const) {
      let caught: unknown;
      try {
        deliveryFromAudioSourceReply({ status: 'refused', reason }, []);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(AudioSourceUnavailableError);
      expect((caught as AudioSourceUnavailableError).reason).toBe(reason);
      expect((caught as Error).message).toContain(reason);
    }
  });
});

describe('isAudioSourceUnavailableError', () => {
  it('recognises the error by shape, so a Tool bundling its own copy of this package still matches', () => {
    const foreign = Object.assign(new Error('The host cannot capture audio sources: disabled'), {
      name: 'AudioSourceUnavailableError',
      reason: 'disabled',
    });
    expect(isAudioSourceUnavailableError(foreign)).toBe(true);
    expect(isAudioSourceUnavailableError(new AudioSourceUnavailableError('unsupported'))).toBe(
      true,
    );
  });

  it('rejects other errors and non-errors', () => {
    expect(isAudioSourceUnavailableError(new Error('x'))).toBe(false);
    expect(isAudioSourceUnavailableError(null)).toBe(false);
    expect(
      isAudioSourceUnavailableError({ name: 'AudioSourceUnavailableError', reason: 'other' }),
    ).toBe(false);
  });
});

describe('requestAudioSourceDelivery', () => {
  it('calls the audio-sources service and pairs the reply with the transferred port', async () => {
    const { port1 } = new MessageChannel();
    const t = fakeServiceTransport({
      reply: () => ({ status: 'granted', label: 'Firefox', canExcludeSelf: true }),
      ports: () => [port1 as unknown as MessagePort],
    });
    const delivery = await requestAudioSourceDelivery(t);
    expect(t.calls).toEqual([{ service: 'audio-sources', op: 'request' }]);
    expect(delivery?.label).toBe('Firefox');
    expect(delivery?.port).toBe(port1);
    port1.close();
  });

  it('returns null when the person cancels the picker', async () => {
    const t = fakeServiceTransport({ reply: () => ({ status: 'cancelled' }) });
    await expect(requestAudioSourceDelivery(t)).resolves.toBeNull();
  });
});

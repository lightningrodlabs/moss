import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESEND_AFTER_MS, UnconfirmedMessages } from './foyer-unconfirmed.js';

const BEN = new Uint8Array(39).fill(2);
const CAT = new Uint8Array(39).fill(3);

describe('UnconfirmedMessages', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup() {
    const sent: string[] = [];
    const unconfirmed = new UnconfirmedMessages((peer, { created }) => {
      if (created === 99) return undefined; // no longer in the stream
      sent.push(`${created}>${peer[0]}`);
      return Promise.resolve();
    });
    const track = (created: number, peer = BEN) =>
      unconfirmed.sent(peer, { streamId: '_all', created });
    return { sent, unconfirmed, track };
  }

  it('sends a lost message again when the peer is heard from', async () => {
    const { sent, unconfirmed, track } = setup();
    track(1);
    track(2, CAT);
    await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS);
    expect(sent).toEqual([]);
    unconfirmed.heardFrom(BEN);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual(['1>2']);
  });

  it('gives a message time to be confirmed, then sends it without another signal', async () => {
    const { sent, unconfirmed, track } = setup();
    track(1);
    await vi.advanceTimersByTimeAsync(1000);
    unconfirmed.heardFrom(BEN);
    await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS - 1001);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual(['1>2']);
  });

  it('never sends a confirmed message again', async () => {
    const { sent, unconfirmed, track } = setup();
    track(1);
    unconfirmed.heardFrom(BEN);
    unconfirmed.confirmed(BEN, 1);
    await vi.advanceTimersByTimeAsync(10 * RESEND_AFTER_MS);
    unconfirmed.heardFrom(BEN);
    await vi.advanceTimersByTimeAsync(10 * RESEND_AFTER_MS);
    expect(sent).toEqual([]);
  });

  it('waits longer after each attempt, however often the peer calls', async () => {
    const { sent, unconfirmed, track } = setup();
    track(1);
    for (let second = 0; second < 60; second++) {
      for (let i = 0; i < 20; i++) unconfirmed.heardFrom(BEN);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.length).toBeLessThanOrEqual(4);
  });

  it('forgets a message that has expired, and stops when asked', async () => {
    const { sent, unconfirmed, track } = setup();
    track(99);
    track(1);
    await vi.advanceTimersByTimeAsync(1000);
    unconfirmed.heardFrom(BEN);
    unconfirmed.stop();
    await vi.advanceTimersByTimeAsync(10 * RESEND_AFTER_MS);
    expect(sent).toEqual([]);
  });
});

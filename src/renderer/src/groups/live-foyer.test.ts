import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { liveFoyer } from './live-foyer.js';

const GROUP = new Uint8Array(39).fill(9);

/** A group store whose foyer is ready after a delay. */
const store = (foyer: string, readyAfter = 0) => ({
  isCleanedUp: false,
  foyerReady: new Promise<any>((resolve) => setTimeout(() => resolve(foyer), readyAfter)),
});

describe('liveFoyer', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits until the foyer of a new store is ready', async () => {
    const current = store('new', 400);
    const found = liveFoyer(async () => current, GROUP);
    await vi.advanceTimersByTimeAsync(500);
    expect(await found).toBe('new');
  });

  it('skips a store that was replaced, also while its foyer was loading', async () => {
    const old = store('old', 300);
    let current = old;
    const found = liveFoyer(async () => current, GROUP);
    await vi.advanceTimersByTimeAsync(100);
    old.isCleanedUp = true;
    await vi.advanceTimersByTimeAsync(1000);
    current = store('new');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await found).toBe('new');
  });

  it('gives up when no store comes back', async () => {
    const found = expect(liveFoyer(async () => undefined, GROUP)).rejects.toThrow(/not available/);
    await vi.advanceTimersByTimeAsync(60_000);
    await found;
  });
});

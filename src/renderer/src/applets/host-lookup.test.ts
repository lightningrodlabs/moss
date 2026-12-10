import { describe, expect, it } from 'vitest';
import { decideHostLookup } from './host-lookup.js';

describe('decideHostLookup', () => {
  it('uses a ready iframe', () => {
    expect(
      decideHostLookup({ hasReadyIframe: true, registeredIframeCount: 1, domIframePresent: true }),
    ).toBe('use-ready');
  });
  it('waits when an iframe is registered but not ready', () => {
    expect(
      decideHostLookup({ hasReadyIframe: false, registeredIframeCount: 1, domIframePresent: false }),
    ).toBe('wait');
  });
  it('waits when an iframe is in the DOM but not registered', () => {
    expect(
      decideHostLookup({ hasReadyIframe: false, registeredIframeCount: 0, domIframePresent: true }),
    ).toBe('wait');
  });
  it('is unavailable when no iframe exists anywhere', () => {
    expect(
      decideHostLookup({ hasReadyIframe: false, registeredIframeCount: 0, domIframePresent: false }),
    ).toBe('unavailable');
  });
});

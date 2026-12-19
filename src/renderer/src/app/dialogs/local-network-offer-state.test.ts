import { describe, expect, it } from 'vitest';

import { shouldOfferLocalNetwork } from './local-network-offer-state';

const info = (saved: boolean, disabledByFlag = false) => ({
  saved,
  running: saved,
  disabledByFlag,
});

describe('shouldOfferLocalNetwork', () => {
  it('offers it after a local network join while the switch is off', () => {
    expect(shouldOfferLocalNetwork(true, info(false))).toBe(true);
  });

  it('does not offer it after a join with a pasted invite', () => {
    expect(shouldOfferLocalNetwork(false, info(false))).toBe(false);
  });

  it('does not offer it when the switch is already on', () => {
    expect(shouldOfferLocalNetwork(true, info(true))).toBe(false);
  });

  it('does not offer it when this launch was started with --disable-mdns', () => {
    expect(shouldOfferLocalNetwork(true, info(false, true))).toBe(false);
  });

  it('does not offer it when the state could not be read', () => {
    expect(shouldOfferLocalNetwork(true, undefined)).toBe(false);
  });
});

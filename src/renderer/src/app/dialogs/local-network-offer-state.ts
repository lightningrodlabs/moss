import type { LanDiscoveryInfo } from '../../electron-api.js';

/**
 * Whether to offer Local Network after a join. A local network invite needs
 * no servers, but afterwards the members find each other without servers only
 * while Local Network is on, so the offer follows a local network join while
 * the switch is off and the person can turn it on.
 */
export function shouldOfferLocalNetwork(
  viaLocalNetwork: boolean,
  info: LanDiscoveryInfo | undefined,
): boolean {
  return viaLocalNetwork && !!info && !info.saved && !info.disabledByFlag;
}

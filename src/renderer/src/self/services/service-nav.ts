import type { ServiceDescription } from '@theweave/api';

/** Moss's own mDNS discovery. It has no entry in the service registry because no tool calls it. */
export const LOCAL_NETWORK_ID = 'local-network';

/** The order the Services dialog lists the services it knows about. */
const KNOWN_ORDER = ['asr', 'audio-sources', 'relay', 'membrane'];

export type ServiceNavEntry = { id: string; enabled: boolean };

/**
 * The entries of the Services dialog's left list: the registry's services in
 * a fixed order, any other registry service after them by id, and Local
 * Discovery last. `lanEnabled` is undefined until its saved state is read.
 */
export function serviceNav(
  described: ServiceDescription[],
  lanEnabled: boolean | undefined,
): ServiceNavEntry[] {
  const rank = (id: string) => {
    const i = KNOWN_ORDER.indexOf(id);
    return i === -1 ? KNOWN_ORDER.length : i;
  };
  const registry = [...described]
    .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
    .map((d): ServiceNavEntry => ({ id: d.id, enabled: d.enabled }));
  return [...registry, { id: LOCAL_NETWORK_ID, enabled: lanEnabled ?? false }];
}

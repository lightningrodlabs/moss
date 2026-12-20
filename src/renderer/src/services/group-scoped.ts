import { MEMBRANE_SERVICE, RELAY_SERVICE } from '@theweave/api';

/** Services whose records belong to a group, so main needs the groups of the calling tool. */
export function isGroupScopedService(service: string): boolean {
  return service === MEMBRANE_SERVICE || service === RELAY_SERVICE;
}

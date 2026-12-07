import { encodeHashToBase64, type EntryHash } from '@holochain/client';

/**
 * Cache key for the list of unjoined applets: the sorted base64 applet hashes,
 * so the key changes whenever an applet is added or removed.
 */
export function unjoinedAppletHashesKey(
  unjoinedApplets: ReadonlyArray<readonly [EntryHash, ...unknown[]]>,
): string {
  return unjoinedApplets
    .map(([appletHash]) => encodeHashToBase64(appletHash))
    .sort()
    .join(',');
}

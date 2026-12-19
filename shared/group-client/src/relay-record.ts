import { parseRelayConfig, type RelayConfig } from '@theweave/turn-broker-client';

/** Name of the GroupMetaData entry holding the steward's relay configuration. */
export const GROUP_RELAY_NAME = 'turn-relay';

/**
 * Serializes a relay config for storage. `null` writes a cleared record, which
 * decodes to undefined, because metadata entries cannot be deleted.
 */
export function encodeRelayRecord(config: RelayConfig | null): string {
  return config === null ? '{"version":1,"brokerUrl":""}' : JSON.stringify(config);
}

/** Reads a stored relay record; undefined when absent, cleared or invalid. */
export function decodeRelayRecord(
  data: string | undefined,
  opts?: { allowLocalHttp?: boolean },
): RelayConfig | undefined {
  if (data === undefined) return undefined;
  return parseRelayConfig(data, opts);
}

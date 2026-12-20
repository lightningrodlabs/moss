/** The record a group steward publishes so members can reach the group's TURN broker. */
export interface RelayConfig {
  version: 1;
  brokerUrl: string;
  groupId: string;
  token: string;
  label?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** HTTPS, or in dev mode plain http to this machine. */
export function isAllowedBrokerUrl(text: string, allowLocalHttp: boolean): boolean {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  if (url.protocol === 'https:') return true;
  return allowLocalHttp && url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
}

/** Undefined for bad JSON, a wrong version, an empty brokerUrl, or a URL that is not allowed. */
export function parseRelayConfig(
  json: string,
  opts: { allowLocalHttp?: boolean } = {},
): RelayConfig | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return undefined;
  if (typeof r.brokerUrl !== 'string' || r.brokerUrl === '') return undefined;
  if (typeof r.groupId !== 'string' || r.groupId === '') return undefined;
  if (typeof r.token !== 'string') return undefined;
  if (r.label !== undefined && typeof r.label !== 'string') return undefined;
  if (!isAllowedBrokerUrl(r.brokerUrl, opts.allowLocalHttp === true)) return undefined;
  const config: RelayConfig = { version: 1, brokerUrl: r.brokerUrl, groupId: r.groupId, token: r.token };
  if (r.label !== undefined) config.label = r.label;
  return config;
}

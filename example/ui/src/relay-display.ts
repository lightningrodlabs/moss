// Display text for the relay test section. It shows the server URLs and the
// expiry only, so the username and credential never reach the page.

import type { RelayError, RelayIceServer } from '@theweave/api';

const REASON_TEXT: Record<RelayError['reason'], string> = {
  payment: "The group's relay is not paid for.",
  quota: 'This device used up its relay quota for now.',
  blocked: 'The steward blocked this device.',
  unauthorized: 'The relay did not accept this device.',
  'unknown-group': 'The relay does not know this group.',
  clock: "This device's clock is too far off for the relay.",
  network: 'The relay could not be reached.',
  'bad-reply': 'The relay sent a reply that could not be read.',
  provider: "The relay's TURN provider failed.",
  denied: 'This tool is not allowed to use the relay. Grant it in Moss.',
  unavailable: 'The relay is switched off in Moss or the group has none.',
};

// Matches by name so an error from another copy of the API package still counts.
function isRelayError(e: unknown): e is RelayError {
  return e instanceof Error && e.name === 'RelayError' && (e as RelayError).reason in REASON_TEXT;
}

export function describeRelayError(e: unknown): string {
  if (isRelayError(e)) return REASON_TEXT[e.reason];
  return e instanceof Error ? e.message : String(e);
}

function expiryText(expiresAt: number, now: number): string {
  const ms = expiresAt - now;
  if (ms <= 0) return 'expired';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `expires in ${minutes} min`;
  return `expires in ${Math.round(minutes / 60)} h`;
}

export function describeRelayServers(
  result: { iceServers: RelayIceServer[]; expiresAt: number },
  now: number,
): string {
  const urls = ([] as string[]).concat(...result.iceServers.map((s) => s.urls));
  return [...urls, expiryText(result.expiresAt, now)].join('\n');
}

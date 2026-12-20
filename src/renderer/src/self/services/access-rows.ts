import type { AudioSourceGrantInfo } from '@theweave/moss-types';

import type { ServiceGrantView } from '../../services/services-state.js';

/** The service whose only permissions are captures running now. */
export const AUDIO_SOURCES_SERVICE_ID = 'audio-sources';

/**
 * A service page's Tool access list: the decisions the person stored for
 * tools, allowed first, then by name.
 */
export function accessRows(serviceId: string, grants: ServiceGrantView[]): ServiceGrantView[] {
  return grants
    .filter((g) => g.service === serviceId)
    .sort((a, b) =>
      a.decision !== b.decision
        ? a.decision === 'granted'
          ? -1
          : 1
        : a.callerName.localeCompare(b.callerName),
    );
}

/** The Audio Sources page's Activity list: the captures running now, oldest first. */
export function activeCaptures(captures: AudioSourceGrantInfo[]): AudioSourceGrantInfo[] {
  return [...captures].sort((a, b) => a.startedAt - b.startedAt);
}

/** The applet id in a grant's caller key, or undefined when the caller is not an applet. */
export function appletIdOfCallerKey(callerKey: string): string | undefined {
  return callerKey.startsWith('applet:') ? callerKey.slice('applet:'.length) : undefined;
}

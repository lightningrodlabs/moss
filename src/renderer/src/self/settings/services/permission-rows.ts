import type { AudioSourceGrantInfo } from '@theweave/moss-types';

import type { ServiceGrantView } from '../../../services/services-state.js';

export type PermissionRow =
  | { kind: 'grant'; grant: ServiceGrantView }
  | { kind: 'capture'; capture: AudioSourceGrantInfo };

/** The service whose permissions are live captures rather than stored decisions. */
export const AUDIO_SOURCES_SERVICE_ID = 'audio-sources';

/**
 * What the Permissions tab lists under one service: the decisions the person
 * stored for tools (allowed first, then by name) and, for Audio Sources, the
 * captures running now (oldest first). Audio Sources asks each time, so a
 * running capture is its only kind of permission.
 */
export function permissionRows(
  serviceId: string,
  grants: ServiceGrantView[],
  captures: AudioSourceGrantInfo[],
): PermissionRow[] {
  const stored = grants
    .filter((g) => g.service === serviceId)
    .sort((a, b) =>
      a.decision !== b.decision
        ? a.decision === 'granted'
          ? -1
          : 1
        : a.callerName.localeCompare(b.callerName),
    )
    .map((grant): PermissionRow => ({ kind: 'grant', grant }));
  const live =
    serviceId === AUDIO_SOURCES_SERVICE_ID
      ? [...captures]
          .sort((a, b) => a.startedAt - b.startedAt)
          .map((capture): PermissionRow => ({ kind: 'capture', capture }))
      : [];
  return [...stored, ...live];
}

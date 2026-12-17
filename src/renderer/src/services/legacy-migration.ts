import type { ServiceGrantView } from './services-state.js';

/** The localStorage keys that held service switches and consents before main owned them. */
export const LEGACY_SWITCH_KEYS: Record<string, string> = {
  localAiEnabled: 'asr',
  audioSourcesEnabled: 'audio-sources',
};
export const LEGACY_ASR_CONSENT_PREFIX = 'appletAsrConsent#';

/** The PersistedStore's key-value store: values come back decoded. */
export interface LegacyStorage {
  keys(): string[];
  getItem<T>(key: string): T | undefined;
  removeItem(key: string): unknown;
}

export interface LegacyServiceState {
  enabled: Record<string, boolean>;
  grants: ServiceGrantView[];
}

/**
 * Reads the switches and ASR consents that the renderer stored itself and
 * removes them. A switch keeps its explicit value, on or off. Returns undefined when
 * there is nothing to migrate. The caller hands the result to main.
 */
export function takeLegacyServiceState(
  storage: LegacyStorage,
  now: number,
): LegacyServiceState | undefined {
  const enabled: Record<string, boolean> = {};
  const grants: ServiceGrantView[] = [];
  const taken: string[] = [];
  for (const key of storage.keys()) {
    if (key in LEGACY_SWITCH_KEYS) {
      const value = storage.getItem<unknown>(key);
      if (typeof value === 'boolean') enabled[LEGACY_SWITCH_KEYS[key]] = value;
      taken.push(key);
    } else if (key.startsWith(LEGACY_ASR_CONSENT_PREFIX)) {
      const decision = storage.getItem<unknown>(key);
      const appletId = key.slice(LEGACY_ASR_CONSENT_PREFIX.length);
      if ((decision === 'granted' || decision === 'denied') && appletId) {
        grants.push({
          service: 'asr',
          callerKey: `applet:${appletId}`,
          callerName: appletId,
          scope: '',
          decision,
          destinations: [],
          decidedAt: now,
        });
      }
      taken.push(key);
    }
  }
  if (taken.length === 0) return undefined;
  for (const key of taken) storage.removeItem(key);
  return { enabled, grants };
}

import type { ServiceRegistry } from './registry';
import type { ServiceGrant } from './types';

/** The switches that older versions stored in the renderer. */
const LEGACY_SWITCHES = new Set(['asr', 'audio-sources']);
const APPLET_CALLER = /^applet:[A-Za-z0-9+/=_-]{1,128}$/;

/**
 * Moves the switches and ASR consents that older versions stored in the
 * renderer into main. Only those can come this way: an import never adds a
 * grant for any other service or one that names network destinations, and a
 * switch the person set in main already wins.
 */
export async function importLegacyServiceState(
  registry: ServiceRegistry,
  legacy: unknown,
): Promise<void> {
  const r =
    typeof legacy === 'object' && legacy !== null ? (legacy as Record<string, unknown>) : {};
  const enabled =
    typeof r.enabled === 'object' && r.enabled !== null
      ? (r.enabled as Record<string, unknown>)
      : {};
  for (const [service, on] of Object.entries(enabled)) {
    if (!LEGACY_SWITCHES.has(service) || typeof on !== 'boolean') continue;
    if (registry.hasExplicitChoice(service)) continue;
    await registry
      .setEnabled(service, on)
      .catch((err) => console.warn(`[services] legacy switch ${service} not imported`, err));
  }
  for (const grant of Array.isArray(r.grants) ? r.grants : []) {
    const g = legacyAsrGrant(grant);
    if (g) registry.importGrant(g);
  }
}

function legacyAsrGrant(v: unknown): ServiceGrant | undefined {
  const g = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  if (
    g.service !== 'asr' ||
    typeof g.callerKey !== 'string' ||
    !APPLET_CALLER.test(g.callerKey) ||
    (g.decision !== 'granted' && g.decision !== 'denied')
  ) {
    return undefined;
  }
  return {
    service: 'asr',
    callerKey: g.callerKey,
    callerName: typeof g.callerName === 'string' ? g.callerName.slice(0, 200) : g.callerKey,
    scope: '',
    decision: g.decision,
    destinations: [],
    decidedAt: typeof g.decidedAt === 'number' ? g.decidedAt : 0,
  };
}

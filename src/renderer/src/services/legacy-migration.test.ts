import { describe, expect, it } from 'vitest';

import { takeLegacyServiceState } from './legacy-migration';

function storage(entries: Record<string, unknown>) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    keys: () => [...data.keys()],
    getItem: <T>(k: string) => data.get(k) as T | undefined,
    removeItem: (k: string) => data.delete(k),
  };
}

describe('takeLegacyServiceState', () => {
  it('moves switches with their explicit values and ASR consents, then removes the keys', () => {
    const s = storage({
      localAiEnabled: true,
      audioSourcesEnabled: false,
      'appletAsrConsent#uhC0kA': 'granted',
      'appletAsrConsent#uhC0kB': 'denied',
      locale: 'de',
    });
    const legacy = takeLegacyServiceState(s, 5);
    expect(legacy?.enabled).toEqual({ asr: true, 'audio-sources': false });
    expect(legacy?.grants.map((g) => [g.callerKey, g.decision])).toEqual([
      ['applet:uhC0kA', 'granted'],
      ['applet:uhC0kB', 'denied'],
    ]);
    expect([...s.data.keys()]).toEqual(['locale']);
  });

  it('returns undefined when there is nothing to move', () => {
    expect(takeLegacyServiceState(storage({ locale: 'en' }), 0)).toBeUndefined();
  });

  it('drops a malformed consent value but still removes its key', () => {
    const s = storage({ 'appletAsrConsent#x': 'maybe' });
    expect(takeLegacyServiceState(s, 0)?.grants).toEqual([]);
    expect(s.data.size).toBe(0);
  });
});

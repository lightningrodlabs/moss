import { describe, expect, it, vi } from 'vitest';

import { moveLegacyServiceState } from './legacy-migration';

function storage(entries: Record<string, unknown>) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    keys: () => [...data.keys()],
    getItem: <T>(k: string) => data.get(k) as T | undefined,
    removeItem: (k: string) => data.delete(k),
  };
}

describe('moveLegacyServiceState', () => {
  it('moves switches with their explicit values and ASR consents, then removes the keys', async () => {
    const s = storage({
      localAiEnabled: true,
      audioSourcesEnabled: false,
      'appletAsrConsent#uhC0kA': 'granted',
      'appletAsrConsent#uhC0kB': 'denied',
      locale: 'de',
    });
    const legacy = await moveLegacyServiceState(s, 5, async () => undefined);
    expect(legacy?.enabled).toEqual({ asr: true, 'audio-sources': false });
    expect(legacy?.grants.map((g) => [g.callerKey, g.decision])).toEqual([
      ['applet:uhC0kA', 'granted'],
      ['applet:uhC0kB', 'denied'],
    ]);
    expect([...s.data.keys()]).toEqual(['locale']);
  });

  it('returns undefined when there is nothing to move', async () => {
    const importToMain = vi.fn(async () => undefined);
    expect(
      await moveLegacyServiceState(storage({ locale: 'en' }), 0, importToMain),
    ).toBeUndefined();
    expect(importToMain).not.toHaveBeenCalled();
  });

  it('drops a malformed consent value but still removes its key', async () => {
    const s = storage({ 'appletAsrConsent#x': 'maybe' });
    expect((await moveLegacyServiceState(s, 0, async () => undefined))?.grants).toEqual([]);
    expect(s.data.size).toBe(0);
  });

  it('keeps every key when main does not accept the import', async () => {
    const s = storage({ localAiEnabled: true, 'appletAsrConsent#uhC0kA': 'granted' });
    await expect(
      moveLegacyServiceState(s, 0, async () => {
        throw new Error('ipc failed');
      }),
    ).rejects.toThrow('ipc failed');
    expect(s.data.size).toBe(2);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { ServicesStateCache } from './services-state';

describe('ServicesStateCache', () => {
  it('shows main’s state again when main refuses a switch change', async () => {
    const notify = vi.fn();
    const cache = new ServicesStateCache({
      readSync: () => ({ enabled: { asr: false }, grants: [] }),
      onChanged: () => undefined,
      setEnabled: async () => {
        throw new Error('refused');
      },
      revoke: async () => undefined,
      notify,
    });
    const change = cache.setEnabled('asr', true);
    expect(cache.isEnabled('asr')).toBe(true);
    await expect(change).rejects.toThrow('refused');
    expect(cache.isEnabled('asr')).toBe(false);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});

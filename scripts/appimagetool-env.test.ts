import { describe, expect, it } from 'vitest';
import { appimagetoolEnv } from './appimagetool-env.mjs';

describe('appimagetoolEnv', () => {
  it('drops SOURCE_DATE_EPOCH, which mksquashfs rejects alongside appimagetool options', () => {
    const env = appimagetoolEnv({ PATH: '/bin', SOURCE_DATE_EPOCH: '315532800' });
    expect(env).toEqual({ PATH: '/bin' });
  });

  it('leaves the given environment unchanged', () => {
    const input = { PATH: '/bin', SOURCE_DATE_EPOCH: '1' };
    appimagetoolEnv(input);
    expect(input.SOURCE_DATE_EPOCH).toBe('1');
  });
});

import { describe, expect, it } from 'vitest';
import { parseNativeThemeSource } from './nativeThemeSource';

describe('parseNativeThemeSource', () => {
  it('accepts the three theme sources of Electron', () => {
    expect(parseNativeThemeSource('system')).toBe('system');
    expect(parseNativeThemeSource('light')).toBe('light');
    expect(parseNativeThemeSource('dark')).toBe('dark');
  });

  it('refuses anything else', () => {
    expect(() => parseNativeThemeSource('auto')).toThrow();
    expect(() => parseNativeThemeSource(1)).toThrow();
  });
});

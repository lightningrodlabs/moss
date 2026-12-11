import { describe, expect, it } from 'vitest';
import {
  colorSchemeQuery,
  parseNativeThemeSource,
  rememberColorSchemePreference,
} from './nativeThemeSource';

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

describe('colorSchemeQuery', () => {
  it('is empty until the renderer reports a saved choice', () => {
    expect(colorSchemeQuery()).toEqual({});
  });

  it('carries the saved choice to windows that cannot read the main window storage', () => {
    rememberColorSchemePreference('dark');
    expect(colorSchemeQuery()).toEqual({ 'moss-color-scheme': 'dark' });
  });
});

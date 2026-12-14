import { describe, expect, it } from 'vitest';
import {
  colorSchemeQuery,
  parseNativeThemeSource,
  rememberColorSchemePreference,
  rememberThemeColors,
  windowThemeQuery,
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

describe('windowThemeQuery', () => {
  const colors = JSON.stringify({ dark: { text: 'rgb(1 2 3)' } });

  it('adds the theme colors that the renderer reported', () => {
    rememberColorSchemePreference('dark');
    rememberThemeColors(colors);
    expect(windowThemeQuery()).toEqual({
      'moss-color-scheme': 'dark',
      'moss-theme-colors': colors,
    });
  });

  it('drops a value that is not JSON text of a sane size', () => {
    for (const bad of [1, 'junk', JSON.stringify({ a: 'x'.repeat(20_000) })]) {
      rememberThemeColors(colors);
      rememberThemeColors(bad);
      expect(windowThemeQuery(), String(bad).slice(0, 20)).toEqual({ 'moss-color-scheme': 'dark' });
    }
  });
});

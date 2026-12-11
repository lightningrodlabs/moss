/**
 * The color scheme that Electron reports to every page as
 * `prefers-color-scheme`, Tool iframes included. Moss sets it from the
 * user's choice in Settings > Appearance.
 */
export type NativeThemeSource = 'system' | 'light' | 'dark';

export function parseNativeThemeSource(value: unknown): NativeThemeSource {
  if (value === 'system' || value === 'light' || value === 'dark') return value;
  throw new Error(`Not a native theme source: ${String(value)}`);
}

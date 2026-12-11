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

/** The URL key that the renderer reads the choice from (see theme/color-scheme.ts). */
export const COLOR_SCHEME_QUERY_KEY = 'moss-color-scheme';

let savedPreference: NativeThemeSource | undefined;

/** The renderer reports the user's saved choice at startup and on each change. */
export function rememberColorSchemePreference(preference: NativeThemeSource): void {
  savedPreference = preference;
}

/**
 * The URL query for windows that load from file://. They cannot read the
 * main window's storage, so the choice travels in the URL.
 */
export function colorSchemeQuery(): Record<string, string> {
  return savedPreference ? { [COLOR_SCHEME_QUERY_KEY]: savedPreference } : {};
}

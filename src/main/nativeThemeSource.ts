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

/** The URL key that the renderer reads the theme colors from (see theme/theme-colors-cache.ts). */
export const THEME_COLORS_QUERY_KEY = 'moss-theme-colors';

/** A URL carries the colors, so they stay well under the length that a URL can have. */
const MAX_THEME_COLORS_LENGTH = 16_000;

let savedThemeColors: string | undefined;

/**
 * The renderer reports the colors of the user's theme at startup and on each
 * change, as JSON. The page that receives them checks each color, so the main
 * process only makes sure that the value is JSON of a sane size.
 */
export function rememberThemeColors(colors: unknown): void {
  savedThemeColors = undefined;
  if (typeof colors !== 'string' || colors.length > MAX_THEME_COLORS_LENGTH) return;
  try {
    JSON.parse(colors);
  } catch {
    return;
  }
  savedThemeColors = colors;
}

/**
 * The URL query for windows that load from file://: the color scheme and the
 * colors of the user's theme.
 */
export function windowThemeQuery(): Record<string, string> {
  return {
    ...colorSchemeQuery(),
    ...(savedThemeColors ? { [THEME_COLORS_QUERY_KEY]: savedThemeColors } : {}),
  };
}

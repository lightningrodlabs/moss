import { themeColorProperty, type ColorScheme, type ThemeStyleTarget } from '@theweave/api';
import { currentColorScheme, followColorScheme } from './color-scheme.js';

/**
 * The colors of the user's theme, ready to write, for each scheme the theme
 * has. The script in the head of each window reads them before first paint,
 * so the value of this key also appears in that script.
 */
export const THEME_COLORS_STORAGE_KEY = 'moss-theme-colors';

/**
 * Windows that load from file:// cannot read the main window's storage, so the
 * main process gives them the colors under this URL key.
 */
export const THEME_COLORS_QUERY_KEY = 'moss-theme-colors';

/** Per scheme, the CSS color of each Moss role. */
export type ThemeColorCache = Partial<Record<ColorScheme, Record<string, string>>>;

export const COLOR_SCHEMES: readonly ColorScheme[] = ['light', 'dark'];
const ROLE_NAME = /^[a-z][a-z0-9-]*$/;

/** The valid part of a stored cache. */
export function parseThemeColorCache(text: string | null): ThemeColorCache {
  let stored: unknown;
  try {
    stored = text ? JSON.parse(text) : undefined;
  } catch {
    return {};
  }
  if (!stored || typeof stored !== 'object') return {};
  const cache: ThemeColorCache = {};
  for (const scheme of COLOR_SCHEMES) {
    const colors: unknown = (stored as Record<string, unknown>)[scheme];
    if (!colors || typeof colors !== 'object') continue;
    cache[scheme] = Object.fromEntries(
      Object.entries(colors).filter(
        (entry): entry is [string, string] =>
          ROLE_NAME.test(entry[0]) && typeof entry[1] === 'string',
      ),
    );
  }
  return cache;
}

/** The cache in the window URL, if any, else the stored one. */
export function readThemeColorCache(
  storage: Pick<Storage, 'getItem'>,
  search = '',
): ThemeColorCache {
  const fromUrl = new URLSearchParams(search).get(THEME_COLORS_QUERY_KEY);
  return parseThemeColorCache(fromUrl || storage.getItem(THEME_COLORS_STORAGE_KEY));
}

/** Takes every color of the cache off an element. */
export function removeThemeColorCache(style: ThemeStyleTarget, cache: ThemeColorCache) {
  for (const scheme of COLOR_SCHEMES) {
    for (const role of Object.keys(cache[scheme] ?? {})) {
      style.removeProperty(themeColorProperty(role, 'moss'));
    }
  }
}

/** Writes the cached colors of a scheme on an element, and none of the other scheme. */
export function applyThemeColorCache(
  style: ThemeStyleTarget,
  cache: ThemeColorCache,
  scheme: ColorScheme,
) {
  removeThemeColorCache(style, cache);
  for (const [role, color] of Object.entries(cache[scheme] ?? {})) {
    style.setProperty(themeColorProperty(role, 'moss'), color);
  }
}

/** On the root element while it carries the colors of a theme of the user. */
export const USER_THEME_ATTRIBUTE = 'data-moss-user-theme';

/**
 * Tells the stylesheets whether a theme of the user is drawn on the root, so
 * that a picture made for the Moss colors can give way to the theme's colors.
 */
export function markUserTheme(root: {
  style: Pick<CSSStyleDeclaration, 'getPropertyValue'>;
  toggleAttribute: Element['toggleAttribute'];
}) {
  const themed = root.style.getPropertyValue(themeColorProperty('app-bg', 'moss')) !== '';
  root.toggleAttribute(USER_THEME_ATTRIBUTE, themed);
}

/**
 * Keeps a window other than the main one drawn in the user's theme. The main
 * window resolves the theme and stores its colors. This window only reads them.
 */
export function followCachedTheme(): () => void {
  let drawn: ThemeColorCache = {};
  const draw = () => {
    removeThemeColorCache(document.documentElement.style, drawn);
    drawn = readThemeColorCache(window.localStorage, window.location.search);
    applyThemeColorCache(document.documentElement.style, drawn, currentColorScheme());
  };
  // The head script already wrote the colors that this first call writes.
  draw();
  const stopScheme = followColorScheme(draw);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_COLORS_STORAGE_KEY) draw();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    stopScheme();
    window.removeEventListener('storage', onStorage);
  };
}

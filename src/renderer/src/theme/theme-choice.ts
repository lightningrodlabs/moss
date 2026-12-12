import { applyThemeToStyle, type ColorScheme, type ThemeStyleTarget } from '@theweave/api';
import { currentColorScheme, followColorScheme } from './color-scheme.js';
import { mossTheme } from './moss-roles.js';
import {
  effectiveTheme,
  isDefaultTheme,
  parseLibraryTheme,
  type LibraryTheme,
} from './theme-library.js';

/**
 * The user's theme is stored whole, not as a reference, so that Moss can draw
 * it with no network and after its curation file changed.
 */
export const THEME_STORAGE_KEY = 'moss-theme';
/** Whether a group that has a theme is drawn in it. Stored as 'false' when off. */
export const USE_GROUP_THEMES_STORAGE_KEY = 'moss-use-group-themes';

/** Storage events reach only the other windows, so this window gets its own. */
const LOCAL_CHANGE_EVENT = 'moss-theme-change';

/** The user's theme. Undefined stands for the Moss default. */
export function readThemeChoice(storage: Pick<Storage, 'getItem'>): LibraryTheme | undefined {
  const saved = storage.getItem(THEME_STORAGE_KEY);
  if (!saved) return undefined;
  try {
    return parseLibraryTheme(JSON.parse(saved));
  } catch {
    return undefined;
  }
}

export function readUseGroupThemes(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(USE_GROUP_THEMES_STORAGE_KEY) !== 'false';
}

export function saveThemeChoice(theme: LibraryTheme | undefined) {
  if (isDefaultTheme(theme)) window.localStorage.removeItem(THEME_STORAGE_KEY);
  else window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

export function saveUseGroupThemes(use: boolean) {
  window.localStorage.setItem(USE_GROUP_THEMES_STORAGE_KEY, String(use));
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

/**
 * Writes a theme's colors on an element as the Moss role properties, for the
 * element and everything inside it. Without a theme, or with one that lacks
 * the scheme, the element goes back to the colors it inherits. Gives the colors
 * it wrote, if any.
 */
export function applyMossTheme(
  style: ThemeStyleTarget,
  theme: LibraryTheme | undefined,
  scheme: ColorScheme,
  inherit = isDefaultTheme,
): Record<string, string> | undefined {
  const drawn = theme && !inherit(theme) ? effectiveTheme([theme], scheme) : undefined;
  const own = drawn && drawn.theme === theme ? mossTheme(drawn.resolved) : undefined;
  applyThemeToStyle(style, own, 'moss');
  return own?.colors;
}

/**
 * Calls back now and after each change of the user's theme choices or of the
 * color scheme, in this window or another.
 */
export function followThemeChoices(onChange: () => void): () => void {
  const stopScheme = followColorScheme(() => onChange());
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY || e.key === USE_GROUP_THEMES_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(LOCAL_CHANGE_EVENT, onChange);
  onChange();
  return () => {
    stopScheme();
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(LOCAL_CHANGE_EVENT, onChange);
  };
}

/** Keeps the window drawn in the user's theme. */
export function followUserTheme(onChange?: () => void): () => void {
  let first = true;
  return followThemeChoices(() => {
    applyMossTheme(
      document.documentElement.style,
      readThemeChoice(window.localStorage),
      currentColorScheme(),
    );
    if (!first) onChange?.();
    first = false;
  });
}

import type { DnaHashB64 } from '@holochain/client';
import {
  applyThemeToStyle,
  type ColorScheme,
  type ResolvedTheme,
  type ThemeStyleTarget,
} from '@theweave/api';
import { currentColorScheme, followColorScheme } from './color-scheme.js';
import { mossTheme } from './moss-roles.js';
import {
  GROUP_THEME_CHOICES_STORAGE_KEY,
  groupThemeForMember,
  refreshGroupThemeChoices,
  storeGroupThemeChoice,
} from './group-theme-choice.js';
import { withMyTheme } from './theme-authoring.js';
import { THEME_CHANGE_EVENT, userThemeToDraw } from './theme-draft.js';
import {
  COLOR_SCHEMES,
  THEME_COLORS_STORAGE_KEY,
  markUserTheme,
  readThemeColorCache,
  removeThemeColorCache,
  type ThemeColorCache,
} from './theme-colors-cache.js';
import {
  defaultTheme,
  effectiveTheme,
  isDefaultTheme,
  parseLibraryTheme,
  themeKey,
  type LibraryTheme,
} from './theme-library.js';

/**
 * The user's theme is stored whole, not as a reference, so that Moss can draw
 * it with no network and after its curation file changed.
 */
export const THEME_STORAGE_KEY = 'moss-theme';
/** Whether a group that has a theme is drawn in it. Stored as 'false' when off. */
export const USE_GROUP_THEMES_STORAGE_KEY = 'moss-use-group-themes';

/**
 * My Themes: the themes the user added from the Library. Each is stored
 * whole, for the same reason as the user's theme.
 */
export const MY_THEMES_STORAGE_KEY = 'moss-my-themes';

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

/** The valid themes of a stored My Themes list, each once, without the Moss default. */
export function parseMyThemes(saved: string | null): LibraryTheme[] {
  let entries: unknown;
  try {
    entries = saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>([themeKey(defaultTheme())]);
  const themes: LibraryTheme[] = [];
  for (const entry of entries) {
    const theme = parseLibraryTheme(entry);
    if (!theme || seen.has(themeKey(theme))) continue;
    seen.add(themeKey(theme));
    themes.push(theme);
  }
  return themes;
}

/** The themes the user can select: the Moss default, then the ones added from the Library. */
export function readMyThemes(storage: Pick<Storage, 'getItem'>): LibraryTheme[] {
  return [defaultTheme(), ...parseMyThemes(storage.getItem(MY_THEMES_STORAGE_KEY))];
}

function saveMyThemes(themes: LibraryTheme[]) {
  window.localStorage.setItem(MY_THEMES_STORAGE_KEY, JSON.stringify(themes));
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/**
 * Puts a theme in My Themes. A stored theme of the same key gives way to it,
 * and so does the copy that is the user's choice, so that an edited theme is
 * drawn at once. Gives false if the storage refused the write.
 */
export function storeMyTheme(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  theme: LibraryTheme,
): boolean {
  const stored = parseMyThemes(storage.getItem(MY_THEMES_STORAGE_KEY));
  try {
    storage.setItem(MY_THEMES_STORAGE_KEY, JSON.stringify(withMyTheme(stored, theme)));
    const choice = readThemeChoice(storage);
    if (choice && themeKey(choice) === themeKey(theme)) {
      storage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    }
    refreshGroupThemeChoices(storage, theme);
    return true;
  } catch (e) {
    console.warn('Failed to store the theme:', e);
    return false;
  }
}

/** Adds a theme to My Themes, or replaces the one of the same key. Gives false if it was not saved. */
export function addMyTheme(theme: LibraryTheme): boolean {
  const saved = storeMyTheme(window.localStorage, theme);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  return saved;
}

/** Takes a theme off the list. A place that uses the theme keeps it. */
export function removeMyTheme(theme: LibraryTheme) {
  const added = parseMyThemes(window.localStorage.getItem(MY_THEMES_STORAGE_KEY));
  saveMyThemes(added.filter((other) => themeKey(other) !== themeKey(theme)));
}

export function readUseGroupThemes(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(USE_GROUP_THEMES_STORAGE_KEY) !== 'false';
}

export function saveThemeChoice(theme: LibraryTheme | undefined) {
  if (isDefaultTheme(theme)) window.localStorage.removeItem(THEME_STORAGE_KEY);
  else window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function saveUseGroupThemes(use: boolean) {
  window.localStorage.setItem(USE_GROUP_THEMES_STORAGE_KEY, String(use));
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** Stores the user's own theme for a group. Undefined returns the user to the default of the group. */
export function saveGroupThemeChoice(groupDnaHash: DnaHashB64, theme: LibraryTheme | undefined) {
  storeGroupThemeChoice(window.localStorage, groupDnaHash, theme);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** The theme that this user sees a group in, given the default that its stewards set. */
export function groupThemeOfUser(
  groupDnaHash: DnaHashB64,
  groupDefault: LibraryTheme | undefined,
): LibraryTheme | undefined {
  return groupThemeForMember(
    window.localStorage,
    groupDnaHash,
    groupDefault,
    readUseGroupThemes(window.localStorage),
  );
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
  const own = userMossTheme(theme, scheme, inherit);
  applyThemeToStyle(style, own, 'moss');
  return own?.colors;
}

/** The theme as Moss draws it in a scheme. Undefined: the stylesheet draws the scheme. */
function userMossTheme(
  theme: LibraryTheme | undefined,
  scheme: ColorScheme,
  inherit: (theme: LibraryTheme) => boolean = isDefaultTheme,
): ResolvedTheme | undefined {
  if (!theme || inherit(theme)) return undefined;
  const drawn = effectiveTheme([theme], scheme);
  return drawn && drawn.theme === theme ? mossTheme(drawn.resolved) : undefined;
}

/** Per scheme the theme has, the colors Moss writes for it. */
export function themeColorCache(theme: LibraryTheme | undefined): ThemeColorCache {
  const cache: ThemeColorCache = {};
  for (const scheme of COLOR_SCHEMES) {
    const colors = userMossTheme(theme, scheme)?.colors;
    if (colors) cache[scheme] = colors;
  }
  return cache;
}

/**
 * Stores the colors of the user's theme for the next start of each window,
 * and reports them to the main process for the windows it opens.
 */
export function saveThemeColorCache(theme: LibraryTheme | undefined) {
  const colors = JSON.stringify(themeColorCache(theme));
  if (colors === reportedColors) return;
  reportedColors = colors;
  if (window.localStorage.getItem(THEME_COLORS_STORAGE_KEY) !== colors) {
    window.localStorage.setItem(THEME_COLORS_STORAGE_KEY, colors);
  }
  window.electronAPI
    .setThemeColors(colors)
    .catch((e: unknown) => console.warn('Failed to report the theme colors:', e));
}

/** The colors that this window reported last. The main process starts with none. */
let reportedColors: string | undefined;

/**
 * Calls back now and after each change of the user's theme choices or of the
 * color scheme, in this window or another.
 */
export function followThemeChoices(onChange: () => void): () => void {
  const stopScheme = followColorScheme(() => onChange());
  const onStorage = (e: StorageEvent) => {
    const keys = [
      THEME_STORAGE_KEY,
      USE_GROUP_THEMES_STORAGE_KEY,
      MY_THEMES_STORAGE_KEY,
      GROUP_THEME_CHOICES_STORAGE_KEY,
    ];
    if (e.key && keys.includes(e.key)) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  onChange();
  return () => {
    stopScheme();
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}

/**
 * Draws the Moss window: in the draft of the editor if there is one for the
 * window, else in the user's stored theme. Gives the stored theme, which is
 * the one that the next start and the other windows draw.
 */
export function drawUserTheme(
  style: ThemeStyleTarget,
  storage: Pick<Storage, 'getItem'>,
  scheme: ColorScheme,
): LibraryTheme | undefined {
  const stored = readThemeChoice(storage);
  applyMossTheme(style, userThemeToDraw(stored), scheme);
  return stored;
}

/** Keeps the window drawn in the user's theme. */
export function followUserTheme(onChange?: () => void): () => void {
  let first = true;
  return followThemeChoices(() => {
    const style = document.documentElement.style;
    // The head script wrote the stored colors, which can be older than the choice.
    if (first) removeThemeColorCache(style, readThemeColorCache(window.localStorage));
    saveThemeColorCache(drawUserTheme(style, window.localStorage, currentColorScheme()));
    markUserTheme(document.documentElement);
    if (!first) onChange?.();
    first = false;
  });
}

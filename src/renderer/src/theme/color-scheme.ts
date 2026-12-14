import type { ColorScheme } from '@theweave/api';

/** What the user selects in Settings > Appearance. */
export type ColorSchemePreference = 'system' | 'light' | 'dark';

export const COLOR_SCHEME_PREFERENCES: readonly ColorSchemePreference[] = [
  'system',
  'light',
  'dark',
];

/**
 * Until every part of Moss has dark colors, the dark scheme is opt-in. The
 * plan (plans/light-dark-mode.md, Phase 6) changes this default to 'system'.
 */
export const DEFAULT_COLOR_SCHEME_PREFERENCE: ColorSchemePreference = 'light';

/**
 * The choice is stored as a plain string, not through PersistedStore, so
 * that the script in the head of each window can read it before first paint.
 * The value of this key and of the attribute below also appear in that script.
 */
export const COLOR_SCHEME_STORAGE_KEY = 'moss-color-scheme';

/**
 * Windows that load from file:// cannot read the main window's storage, so the
 * main process gives them the saved choice under this URL key. The main
 * process and the head script use the same key.
 */
export const COLOR_SCHEME_QUERY_KEY = 'moss-color-scheme';

/** The attribute on <html> that the theme stylesheets select the dark values with. */
export const COLOR_SCHEME_ATTRIBUTE = 'data-moss-color-scheme';

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export function isColorSchemePreference(value: unknown): value is ColorSchemePreference {
  return (COLOR_SCHEME_PREFERENCES as readonly unknown[]).includes(value);
}

/** The choice in the window URL, if valid, else the saved choice, else the default. */
export function readColorSchemePreference(
  storage: Pick<Storage, 'getItem'>,
  search = '',
): ColorSchemePreference {
  const fromUrl = new URLSearchParams(search).get(COLOR_SCHEME_QUERY_KEY);
  if (isColorSchemePreference(fromUrl)) return fromUrl;
  const saved = storage.getItem(COLOR_SCHEME_STORAGE_KEY);
  return isColorSchemePreference(saved) ? saved : DEFAULT_COLOR_SCHEME_PREFERENCE;
}

export function resolveColorScheme(
  preference: ColorSchemePreference,
  systemIsDark: boolean,
): ColorScheme {
  if (preference === 'system') return systemIsDark ? 'dark' : 'light';
  return preference;
}

let schemeOverride: ColorScheme | undefined;

/**
 * Has this window draw in one scheme, whatever the user's choice and the
 * system say, until it is cleared with `undefined`. The theme editor uses it
 * to show the scheme that it edits. It lives in memory only: the user's
 * stored choice, the other windows and the next start do not see it.
 */
export function setColorSchemeOverride(
  scheme: ColorScheme | undefined,
  announce: () => void = () => window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT)),
) {
  if (scheme === schemeOverride) return;
  schemeOverride = scheme;
  announce();
}

/** The scheme that the user's choice and the system give, with no override. */
export function chosenColorScheme(): ColorScheme {
  return resolveColorScheme(
    readColorSchemePreference(window.localStorage, window.location.search),
    window.matchMedia(SYSTEM_DARK_QUERY).matches,
  );
}

/** The override if one is set, else the given scheme. */
export function withColorSchemeOverride(scheme: ColorScheme): ColorScheme {
  return schemeOverride ?? scheme;
}

/** The scheme this window draws in now. */
export function currentColorScheme(): ColorScheme {
  return withColorSchemeOverride(chosenColorScheme());
}

/** The class that selects the Shoelace dark theme. */
const SHOELACE_DARK_CLASS = 'sl-theme-dark';

/** Marks the root element with the scheme, for the Moss tokens and for Shoelace. */
export function applyColorScheme(
  root: Pick<Element, 'setAttribute'> & { classList: Pick<DOMTokenList, 'toggle'> },
  scheme: ColorScheme,
) {
  root.setAttribute(COLOR_SCHEME_ATTRIBUTE, scheme);
  root.classList.toggle(SHOELACE_DARK_CLASS, scheme === 'dark');
}

function apply(scheme: ColorScheme) {
  applyColorScheme(document.documentElement, scheme);
}

/**
 * Keeps the window's scheme in step with the user's choice and with the
 * system. A choice made in another Moss window arrives as a storage event.
 * Calls back with the new scheme each time it changes.
 */
export function followColorScheme(onChange?: (scheme: ColorScheme) => void): () => void {
  let scheme = currentColorScheme();
  apply(scheme);
  const update = () => {
    const next = currentColorScheme();
    if (next === scheme) return;
    scheme = next;
    apply(scheme);
    onChange?.(scheme);
  };
  const media = window.matchMedia(SYSTEM_DARK_QUERY);
  const onStorage = (e: StorageEvent) => {
    if (e.key === COLOR_SCHEME_STORAGE_KEY) update();
  };
  media.addEventListener('change', update);
  window.addEventListener('storage', onStorage);
  window.addEventListener(LOCAL_CHANGE_EVENT, update);
  return () => {
    media.removeEventListener('change', update);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(LOCAL_CHANGE_EVENT, update);
  };
}

/** Storage events reach only the other windows, so this window gets its own. */
const LOCAL_CHANGE_EVENT = 'moss-color-scheme-change';

/**
 * Saves the user's choice. Every Moss window follows it. The main process
 * gets it first, so that `prefers-color-scheme` already has its new value
 * when the windows and Tools resolve the scheme.
 */
export async function saveColorSchemePreference(preference: ColorSchemePreference) {
  await window.electronAPI.setNativeThemeSource(preference);
  window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, preference);
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

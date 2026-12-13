import { GROUP_THEME_SOURCE_PREFIX, themeFromGroup } from './theme-authoring.js';
import {
  MAX_THEME_BYTES,
  parseLibraryTheme,
  themeKey,
  type LibraryTheme,
} from './theme-library.js';

/** A shelf is written whole on each change and old entries stay in the group, so it has a limit. */
export const MAX_SHELF_THEMES = 12;

/** The stored text of a full shelf stays under this size. A longer text is not parsed. */
export const MAX_SHELF_LENGTH = MAX_SHELF_THEMES * MAX_THEME_BYTES;

/**
 * A theme as it sits on the shelf of a group. A theme with a `moss:` source
 * gets the group as its source, so that no member can pass a theme off as one
 * of Moss or as one that the reader made. A theme of a curation file keeps
 * its source, and with it its curator.
 */
export function shelfTheme(theme: LibraryTheme, groupDnaHash: string): LibraryTheme {
  return theme.source.startsWith('moss:') || theme.source.startsWith(GROUP_THEME_SOURCE_PREFIX)
    ? themeFromGroup(theme, groupDnaHash)
    : theme;
}

/**
 * The themes of a stored shelf that Moss can draw. Any member with the right
 * to write group data wrote the text, so each part is checked, and a bad
 * entry costs only itself.
 */
export function parseThemeShelf(text: string | undefined, groupDnaHash: string): LibraryTheme[] {
  if (!text || text.length > MAX_SHELF_LENGTH) return [];
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return [];
  }
  const entries = (stored as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(entries)) return [];
  const themes = new Map<string, LibraryTheme>();
  for (const entry of entries) {
    if (themes.size >= MAX_SHELF_THEMES) break;
    const parsed = parseLibraryTheme(entry);
    if (!parsed) continue;
    const theme = shelfTheme(parsed, groupDnaHash);
    if (!themes.has(themeKey(theme))) themes.set(themeKey(theme), theme);
  }
  return [...themes.values()];
}

/**
 * The shelf with a theme on it. A theme of the same key gives way to it, in
 * its place. Undefined if the shelf is full.
 */
export function shelfWith(
  shelf: LibraryTheme[],
  theme: LibraryTheme,
  groupDnaHash: string,
): LibraryTheme[] | undefined {
  const added = shelfTheme(theme, groupDnaHash);
  const key = themeKey(added);
  if (shelf.some((other) => themeKey(other) === key)) {
    return shelf.map((other) => (themeKey(other) === key ? added : other));
  }
  return shelf.length < MAX_SHELF_THEMES ? [...shelf, added] : undefined;
}

export function shelfWithout(shelf: LibraryTheme[], theme: LibraryTheme): LibraryTheme[] {
  return shelf.filter((other) => themeKey(other) !== themeKey(theme));
}

/** Whether the shelf holds this theme with the same content. */
export function onShelf(shelf: LibraryTheme[], theme: LibraryTheme, groupDnaHash: string): boolean {
  const added = shelfTheme(theme, groupDnaHash);
  return shelf.some(
    (other) =>
      themeKey(other) === themeKey(added) &&
      JSON.stringify(other.definition) === JSON.stringify(added.definition),
  );
}

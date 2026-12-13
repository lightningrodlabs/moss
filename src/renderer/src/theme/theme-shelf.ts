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

/** A theme on the shelf of a group, and the member who put it there. */
export type ShelfEntry = {
  theme: LibraryTheme;
  /**
   * The agent key of the member who shared the theme. The writer of the shelf
   * states it, so it is a claim of a member who can write group data.
   */
  sharedBy?: string;
};

const AGENT_KEY = /^uhCAk[A-Za-z0-9_-]{48}$/;

/** The shelf in the form that the group stores. */
export function storedShelf(shelf: ShelfEntry[]): (LibraryTheme & { sharedBy?: string })[] {
  return shelf.map(({ theme, sharedBy }) => ({ ...theme, ...(sharedBy ? { sharedBy } : {}) }));
}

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
export function parseThemeShelf(text: string | undefined, groupDnaHash: string): ShelfEntry[] {
  if (!text || text.length > MAX_SHELF_LENGTH) return [];
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return [];
  }
  const entries = (stored as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(entries)) return [];
  const themes = new Map<string, ShelfEntry>();
  for (const entry of entries) {
    if (themes.size >= MAX_SHELF_THEMES) break;
    const parsed = parseLibraryTheme(entry);
    if (!parsed) continue;
    const theme = shelfTheme(parsed, groupDnaHash);
    if (themes.has(themeKey(theme))) continue;
    const sharedBy = (entry as { sharedBy?: unknown }).sharedBy;
    themes.set(themeKey(theme), {
      theme,
      ...(typeof sharedBy === 'string' && AGENT_KEY.test(sharedBy) ? { sharedBy } : {}),
    });
  }
  return [...themes.values()];
}

/**
 * The shelf with a theme on it, shared by a member. A theme of the same key
 * gives way to it, in its place. Undefined if the shelf is full.
 */
export function shelfWith(
  shelf: ShelfEntry[],
  theme: LibraryTheme,
  groupDnaHash: string,
  sharedBy: string,
): ShelfEntry[] | undefined {
  const added: ShelfEntry = { theme: shelfTheme(theme, groupDnaHash), sharedBy };
  const key = themeKey(added.theme);
  if (shelf.some((other) => themeKey(other.theme) === key)) {
    return shelf.map((other) => (themeKey(other.theme) === key ? added : other));
  }
  return shelf.length < MAX_SHELF_THEMES ? [...shelf, added] : undefined;
}

const content = (theme: LibraryTheme) => JSON.stringify(theme.definition);

/** The shelf without the entries that have the content of a theme. */
export function shelfWithout(shelf: ShelfEntry[], theme: LibraryTheme): ShelfEntry[] {
  return shelf.filter((other) => content(other.theme) !== content(theme));
}

/** Whether the shelf holds the content of this theme. */
export function onShelf(shelf: ShelfEntry[], theme: LibraryTheme): boolean {
  return shelf.some((other) => content(other.theme) === content(theme));
}

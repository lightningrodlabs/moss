import { isDefaultTheme, themeKey, type LibraryTheme } from './theme-library.js';

/** The source of a theme that the user made on this device, by clone or by import. */
export const USER_THEME_SOURCE = 'moss:mine';

const MAX_NAME_LENGTH = 80;
/** The id rule allows 64 characters. The random part takes nine of them. */
const MAX_SLUG_LENGTH = 55;

/** Only a theme that the user made can be edited. Any other theme is cloned first. */
export function isUserTheme(theme: LibraryTheme | undefined): boolean {
  return theme?.source === USER_THEME_SOURCE;
}

function randomHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * An id for a new theme of the user. The random part keeps two people who
 * clone the same theme from making the same key.
 */
export function newThemeId(name: string, random: () => string = randomHex): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
  return `${slug || 'theme'}-${random()}`;
}

/** A copy of a theme that the user owns, with every token of the original. */
export function cloneTheme(
  theme: LibraryTheme,
  name: string,
  random: () => string = randomHex,
): LibraryTheme {
  const definition: LibraryTheme['definition'] = JSON.parse(JSON.stringify(theme.definition));
  const cut = name.trim().slice(0, MAX_NAME_LENGTH);
  return {
    source: USER_THEME_SOURCE,
    definition: { ...definition, id: newThemeId(cut, random), name: cut },
  };
}

/** The theme with another name and description. The id stays, so the key stays. */
export function renameTheme(theme: LibraryTheme, name: string, description = ''): LibraryTheme {
  const { description: _old, ...rest } = theme.definition;
  const newName = name.trim().slice(0, MAX_NAME_LENGTH) || theme.definition.name;
  const newDescription = description.trim();
  return {
    source: theme.source,
    definition: {
      ...rest,
      name: newName,
      ...(newDescription ? { description: newDescription } : {}),
    },
  };
}

/** Whether two themes have the same key and the same content. */
export function sameTheme(a: LibraryTheme | undefined, b: LibraryTheme | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    themeKey(a) === themeKey(b) && JSON.stringify(a.definition) === JSON.stringify(b.definition)
  );
}

/** The list with the theme on it. A stored theme of the same key gives way to it, in its place. */
export function withMyTheme(themes: LibraryTheme[], theme: LibraryTheme): LibraryTheme[] {
  const key = themeKey(theme);
  return themes.some((other) => themeKey(other) === key)
    ? themes.map((other) => (themeKey(other) === key ? theme : other))
    : [...themes, theme];
}

/** The start of the source of a theme that a member took from a group. The group hash follows. */
export const GROUP_THEME_SOURCE_PREFIX = 'group:';

export function isFromGroup(theme: LibraryTheme | undefined): boolean {
  return !!theme?.source.startsWith(GROUP_THEME_SOURCE_PREFIX);
}

/**
 * A theme of a group as a member stores it in My Themes. The source names
 * the group, so a theme that a steward stored with a `moss:` source cannot
 * pass as a theme of Moss or as a theme that the member made.
 */
export function themeFromGroup(theme: LibraryTheme, groupDnaHash: string): LibraryTheme {
  return { source: `${GROUP_THEME_SOURCE_PREFIX}${groupDnaHash}`, definition: theme.definition };
}

/** Whether My Themes lacks the content of a theme of a group, under any key. */
export function canAddFromGroup(myThemes: LibraryTheme[], theme: LibraryTheme): boolean {
  const content = JSON.stringify(theme.definition);
  return (
    !isDefaultTheme(theme) && !myThemes.some((mine) => JSON.stringify(mine.definition) === content)
  );
}

/** What the user can do with a theme of My Themes. */
export function myThemeActions(theme: LibraryTheme): { remove: boolean; askBeforeRemove: boolean } {
  return { remove: !isDefaultTheme(theme), askBeforeRemove: isUserTheme(theme) };
}

/** A picker value that marks no card: neither a theme nor the "none" card. */
export const NO_CARD_SELECTED = '';

/**
 * The key of the card to mark in a picker whose cards are `themes`, for the
 * theme that is in use. A card counts only if it has the same content: an
 * edited theme of the same key is not what is in use, and a click on its card
 * must be able to put it in use.
 */
export function selectedCardKey(
  themes: LibraryTheme[],
  inUse: LibraryTheme | undefined,
): string | undefined {
  if (!inUse) return undefined;
  const card = themes.find((theme) => themeKey(theme) === themeKey(inUse));
  return !card || sameTheme(card, inUse) ? themeKey(inUse) : NO_CARD_SELECTED;
}

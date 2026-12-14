import type { DnaHashB64 } from '@holochain/client';
import { parseLibraryTheme, themeKey, type LibraryTheme } from './theme-library.js';

/**
 * Per group, the theme that this user selected for it. It stays on this
 * device and never goes to the group, so no other member sees it.
 */
export const GROUP_THEME_CHOICES_STORAGE_KEY = 'moss-group-theme-choices';

type Choices = Record<DnaHashB64, LibraryTheme>;

function readChoices(storage: Pick<Storage, 'getItem'>): Choices {
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(GROUP_THEME_CHOICES_STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const choices: Choices = {};
  for (const [group, entry] of Object.entries(stored)) {
    const theme = parseLibraryTheme(entry);
    if (theme) choices[group] = theme;
  }
  return choices;
}

/** The theme the user selected for a group. Undefined: the user follows the group. */
export function readGroupThemeChoice(
  storage: Pick<Storage, 'getItem'>,
  groupDnaHash: DnaHashB64,
): LibraryTheme | undefined {
  return readChoices(storage)[groupDnaHash];
}

/** Stores the user's theme for a group. Undefined returns the user to the default of the group. */
export function storeGroupThemeChoice(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  groupDnaHash: DnaHashB64,
  theme: LibraryTheme | undefined,
) {
  const choices = readChoices(storage);
  if (theme) choices[groupDnaHash] = theme;
  else delete choices[groupDnaHash];
  storage.setItem(GROUP_THEME_CHOICES_STORAGE_KEY, JSON.stringify(choices));
}

/** Gives each group that uses a theme of this key the theme as it is now, so that an edit shows at once. */
export function refreshGroupThemeChoices(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  theme: LibraryTheme,
) {
  const choices = readChoices(storage);
  const groups = Object.keys(choices).filter(
    (group) => themeKey(choices[group]) === themeKey(theme),
  );
  if (groups.length === 0) return;
  for (const group of groups) choices[group] = theme;
  storage.setItem(GROUP_THEME_CHOICES_STORAGE_KEY, JSON.stringify(choices));
}

/**
 * The theme that a group's area and Tools are drawn in for this user: the
 * user's own choice for the group, else the default that the stewards set,
 * unless the user turned group themes off. Undefined: the user's Moss theme.
 */
export function groupThemeForMember(
  storage: Pick<Storage, 'getItem'>,
  groupDnaHash: DnaHashB64,
  groupDefault: LibraryTheme | undefined,
  useGroupThemes: boolean,
): LibraryTheme | undefined {
  return readGroupThemeChoice(storage, groupDnaHash) ?? (useGroupThemes ? groupDefault : undefined);
}

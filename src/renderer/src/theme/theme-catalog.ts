import { themeFromGroup } from './theme-authoring.js';
import { isDefaultTheme, themeKey, type LibraryTheme } from './theme-library.js';
import { onShelf, type ShelfEntry } from './theme-shelf.js';

/** The themes that one group of the user holds, and whether the user can change its shelf. */
export type GroupThemes = {
  groupDnaHash: string;
  name: string;
  canWrite: boolean;
  /** The theme that the group is drawn in. */
  groupTheme?: LibraryTheme;
  shelf: ShelfEntry[];
};

/** A place where a theme is in use besides the user's own list. */
export type ThemeUse =
  | { type: 'group-theme'; groupDnaHash: string; groupName: string }
  | { type: 'shared'; groupDnaHash: string; groupName: string; sharedBy?: string };

/** One theme in the Library, however many places hold a copy of it. */
export type CatalogCard = { theme: LibraryTheme; uses: ThemeUse[] };

export type ThemeCatalog = { mine: CatalogCard[]; toAdd: CatalogCard[] };

const content = (theme: LibraryTheme) => JSON.stringify(theme.definition);

function usesOf(theme: LibraryTheme, groups: GroupThemes[]): ThemeUse[] {
  const uses: ThemeUse[] = [];
  for (const group of groups) {
    const place = { groupDnaHash: group.groupDnaHash, groupName: group.name };
    if (group.groupTheme && content(group.groupTheme) === content(theme)) {
      uses.push({ type: 'group-theme', ...place });
    }
    const entry = group.shelf.find((other) => content(other.theme) === content(theme));
    if (entry) {
      uses.push({
        type: 'shared',
        ...place,
        ...(entry.sharedBy ? { sharedBy: entry.sharedBy } : {}),
      });
    }
  }
  return uses;
}

/**
 * The Library's list of themes. Each theme shows once: copies with the same
 * content in My Themes, in a curation file and in groups are one card, which
 * names the groups that use it. A theme that the user has is in `mine`, and
 * every other theme is in `toAdd`.
 */
export function themeCatalog(
  myThemes: LibraryTheme[],
  offered: LibraryTheme[],
  groups: GroupThemes[],
): ThemeCatalog {
  const seenContent = new Set<string>();
  const seenKeys = new Set<string>();
  const take = (themes: LibraryTheme[]): CatalogCard[] => {
    const cards: CatalogCard[] = [];
    for (const theme of themes) {
      // A theme with the key of a shown one is another version of it, not another theme.
      if (seenContent.has(content(theme)) || seenKeys.has(themeKey(theme))) continue;
      seenContent.add(content(theme));
      seenKeys.add(themeKey(theme));
      cards.push({ theme, uses: usesOf(theme, groups) });
    }
    return cards;
  };
  const mine = take(myThemes);
  const fromGroups = groups.flatMap((group) => [
    ...group.shelf.map((entry) => entry.theme),
    ...(group.groupTheme ? [themeFromGroup(group.groupTheme, group.groupDnaHash)] : []),
  ]);
  return { mine, toAdd: take([...offered, ...fromGroups]) };
}

/** The groups whose shelf the user can change, and whether each holds the theme. */
export function shareTargets(
  theme: LibraryTheme,
  groups: GroupThemes[],
): { group: GroupThemes; shared: boolean }[] {
  if (isDefaultTheme(theme)) return [];
  return groups
    .filter((group) => group.canWrite)
    .map((group) => ({ group, shared: onShelf(group.shelf, theme) }));
}

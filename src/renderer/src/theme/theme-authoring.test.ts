import { describe, expect, it } from 'vitest';
import {
  USER_THEME_SOURCE,
  canAddFromGroup,
  isFromGroup,
  themeFromGroup,
  cloneTheme,
  NO_CARD_SELECTED,
  isUserTheme,
  selectedCardKey,
  myThemeActions,
  newThemeId,
  renameTheme,
  sameTheme,
  withMyTheme,
} from './theme-authoring';
import {
  MY_THEMES_STORAGE_KEY,
  THEME_STORAGE_KEY,
  readMyThemes,
  storeMyTheme,
} from './theme-choice';
import { defaultTheme, parseLibraryTheme, themeKey, type LibraryTheme } from './theme-library';

const random = () => 'abcd1234';
const fakeStorage = (values: Record<string, string> = {}) => ({
  values,
  getItem: (key: string) => values[key] ?? null,
  setItem: (key: string, value: string) => void (values[key] = value),
});

describe('newThemeId', () => {
  it('is a slug of the name and a random part', () => {
    expect(newThemeId('Copy of Dusk', random)).toBe('copy-of-dusk-abcd1234');
  });

  it('stays inside the id rule for a long name and for a name with no letters', () => {
    const long = newThemeId('x'.repeat(80), random);
    expect(long.length).toBeLessThanOrEqual(64);
    expect(long.endsWith('-abcd1234')).toBe(true);
    expect(newThemeId('世話人 !!!', random)).toBe('theme-abcd1234');
    for (const name of ['x'.repeat(80), '世話人 !!!', '  a  b  ']) {
      expect(newThemeId(name)).toMatch(/^[a-z0-9-]{1,64}$/);
    }
  });

  it('differs between two calls', () => {
    expect(newThemeId('Dusk')).not.toBe(newThemeId('Dusk'));
  });
});

describe('cloneTheme', () => {
  const original = defaultTheme();
  const clone = cloneTheme(original, 'Copy of Moss', random);

  it('is a theme of the user with a new id and the given name', () => {
    expect(clone.source).toBe(USER_THEME_SOURCE);
    expect(isUserTheme(clone)).toBe(true);
    expect(isUserTheme(original)).toBe(false);
    expect(clone.definition.id).toBe('copy-of-moss-abcd1234');
    expect(clone.definition.name).toBe('Copy of Moss');
    expect(parseLibraryTheme(clone)).toEqual(clone);
  });

  it('keeps the vocabulary and every token, and shares nothing with the original', () => {
    expect(clone.definition.vocabulary).toBe(original.definition.vocabulary);
    expect(clone.definition.schemes).toEqual(original.definition.schemes);
    expect(clone.definition.schemes).not.toBe(original.definition.schemes);
    expect(clone.definition.schemes.light).not.toBe(original.definition.schemes.light);
  });

  it('cuts a name that is too long', () => {
    const long = cloneTheme(original, 'n'.repeat(120), random);
    expect(long.definition.name.length).toBe(80);
    expect(parseLibraryTheme(long)).toBeDefined();
  });
});

describe('renameTheme', () => {
  const theme = cloneTheme(defaultTheme(), 'Mine', random);

  it('changes the name and the description, and not the id', () => {
    const renamed = renameTheme(theme, '  Night  ', ' For late hours ');
    expect(renamed.definition.name).toBe('Night');
    expect(renamed.definition.description).toBe('For late hours');
    expect(themeKey(renamed)).toBe(themeKey(theme));
  });

  it('keeps the old name for an empty one, and drops an empty description', () => {
    const renamed = renameTheme(theme, '   ', '  ');
    expect(renamed.definition.name).toBe('Mine');
    expect('description' in renamed.definition).toBe(false);
  });
});

describe('sameTheme', () => {
  const theme = cloneTheme(defaultTheme(), 'Mine', random);

  it('compares the key and the content', () => {
    expect(sameTheme(theme, JSON.parse(JSON.stringify(theme)))).toBe(true);
    expect(sameTheme(theme, renameTheme(theme, 'Other'))).toBe(false);
    expect(sameTheme(theme, { ...theme, source: 'elsewhere' })).toBe(false);
    expect(sameTheme(undefined, undefined)).toBe(true);
    expect(sameTheme(theme, undefined)).toBe(false);
  });
});

describe('withMyTheme', () => {
  const a = cloneTheme(defaultTheme(), 'A', () => '00000001');
  const b = cloneTheme(defaultTheme(), 'B', () => '00000002');

  it('adds a new theme at the end', () => {
    expect(withMyTheme([a], b)).toEqual([a, b]);
  });

  it('replaces the stored theme of the same key, in its place', () => {
    const edited = renameTheme(a, 'A2');
    expect(withMyTheme([a, b], edited)).toEqual([edited, b]);
  });
});

describe('storeMyTheme', () => {
  const mine = cloneTheme(defaultTheme(), 'Mine', random);
  const edited = renameTheme(mine, 'Mine 2');

  it('stores a new theme in My Themes', () => {
    const storage = fakeStorage();
    expect(storeMyTheme(storage, mine)).toBe(true);
    expect(readMyThemes(storage)).toEqual([defaultTheme(), mine]);
    expect(storage.values[THEME_STORAGE_KEY]).toBeUndefined();
  });

  it('replaces an edited theme, and also the copy that is the choice of the user', () => {
    const storage = fakeStorage({
      [MY_THEMES_STORAGE_KEY]: JSON.stringify([mine]),
      [THEME_STORAGE_KEY]: JSON.stringify(mine),
    });
    storeMyTheme(storage, edited);
    expect(readMyThemes(storage)).toEqual([defaultTheme(), edited]);
    expect(JSON.parse(storage.values[THEME_STORAGE_KEY])).toEqual(edited);
  });

  it('leaves the choice of the user alone if it is another theme', () => {
    const other = cloneTheme(defaultTheme(), 'Other', () => 'ffffffff');
    const storage = fakeStorage({ [THEME_STORAGE_KEY]: JSON.stringify(other) });
    storeMyTheme(storage, mine);
    expect(JSON.parse(storage.values[THEME_STORAGE_KEY])).toEqual(other);
  });

  it('says so if the storage is full', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(storeMyTheme(storage, mine)).toBe(false);
  });
});

describe('the source of a stored theme', () => {
  it('has a length limit', () => {
    const theme: LibraryTheme = { ...defaultTheme(), source: 's'.repeat(200) };
    expect(parseLibraryTheme(theme)).toBeDefined();
    expect(parseLibraryTheme({ ...theme, source: 's'.repeat(201) })).toBeUndefined();
  });
});

describe('myThemeActions', () => {
  const published: LibraryTheme = { ...defaultTheme(), source: 'https://example.org/c.json' };
  const mine = cloneTheme(defaultTheme(), 'Mine', random);

  it('never removes the Moss default', () => {
    expect(myThemeActions(defaultTheme())).toEqual({ remove: false, askBeforeRemove: false });
  });

  it('removes a theme from the Library with no question, because the Library still has it', () => {
    expect(myThemeActions(published)).toEqual({ remove: true, askBeforeRemove: false });
  });

  it('asks before it removes a theme of the user, because My Themes has the only copy', () => {
    expect(myThemeActions(mine)).toEqual({ remove: true, askBeforeRemove: true });
  });
});

describe('selectedCardKey', () => {
  const mine = cloneTheme(defaultTheme(), 'Mine', random);
  const edited = renameTheme(mine, 'Mine 2');

  it('marks the "none" card with no theme in use', () => {
    expect(selectedCardKey([mine], undefined)).toBeUndefined();
  });

  it('marks the card of the theme in use', () => {
    expect(selectedCardKey([defaultTheme(), mine], mine)).toBe(themeKey(mine));
    expect(selectedCardKey([defaultTheme()], mine)).toBe(themeKey(mine));
  });

  it('marks no card if the card of that key has other content', () => {
    expect(selectedCardKey([defaultTheme(), edited], mine)).toBe(NO_CARD_SELECTED);
  });
});

describe('a theme from a group', () => {
  const stewardMade = cloneTheme(defaultTheme(), 'Team colors', () => 'aaaa');

  it('is stored with the group as its source, never with a source of Moss', () => {
    const stored = themeFromGroup(stewardMade, 'uhC0kGroup');
    expect(stored.source).toBe('group:uhC0kGroup');
    expect(stored.definition).toEqual(stewardMade.definition);
    expect(isFromGroup(stored)).toBe(true);
    expect(isUserTheme(stored)).toBe(false);
    expect(parseLibraryTheme(JSON.parse(JSON.stringify(stored)))).toBeDefined();
  });

  it('replaces the stored theme of the same key after the group changed it', () => {
    const first = themeFromGroup(stewardMade, 'uhC0kGroup');
    const changed = themeFromGroup(renameTheme(stewardMade, 'Team colors 2'), 'uhC0kGroup');
    const list = withMyTheme(withMyTheme([defaultTheme()], first), changed);
    expect(list).toHaveLength(2);
    expect(list[1].definition.name).toBe('Team colors 2');
  });

  it('can be added only while My Themes lacks its content', () => {
    expect(canAddFromGroup([defaultTheme()], stewardMade)).toBe(true);
    // The steward who made the theme has it already, under the key of their own theme.
    expect(canAddFromGroup([defaultTheme(), stewardMade], stewardMade)).toBe(false);
    const stored = themeFromGroup(stewardMade, 'uhC0kGroup');
    expect(canAddFromGroup([stored], stewardMade)).toBe(false);
    expect(canAddFromGroup([stored], renameTheme(stewardMade, 'Changed'))).toBe(true);
    expect(canAddFromGroup([], defaultTheme())).toBe(false);
  });
});

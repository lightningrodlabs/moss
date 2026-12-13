import { describe, expect, it } from 'vitest';
import { cloneTheme, renameTheme } from './theme-authoring';
import { defaultTheme, themeKey, type LibraryTheme } from './theme-library';
import {
  MAX_SHELF_LENGTH,
  MAX_SHELF_THEMES,
  onShelf,
  parseThemeShelf,
  shelfTheme,
  shelfWith,
  shelfWithout,
} from './theme-shelf';

const GROUP = 'uhC0kGroup';
const made = (name: string) => cloneTheme(defaultTheme(), name, () => 'aaaa');
const curated = (id: string): LibraryTheme => ({
  source: 'https://example.org/curations.json',
  definition: { ...defaultTheme().definition, id, name: id },
});
const stored = (themes: unknown[]) => JSON.stringify({ schemaVersion: 1, savedAt: 1, themes });

describe('parseThemeShelf', () => {
  it('gives the themes of a stored shelf', () => {
    const shelf = parseThemeShelf(stored([curated('one'), curated('two')]), GROUP);
    expect(shelf.map((theme) => theme.definition.id)).toEqual(['one', 'two']);
    expect(shelf[0].source).toBe('https://example.org/curations.json');
  });

  it('gives no themes for a missing shelf, bad JSON or another shape', () => {
    for (const text of [undefined, '', 'not json', 'null', '[]', '{"themes":"x"}']) {
      expect(parseThemeShelf(text, GROUP), String(text)).toEqual([]);
    }
  });

  it('does not parse a text over the size limit', () => {
    const text = stored([curated('one'), 'x'.repeat(MAX_SHELF_LENGTH)]);
    expect(parseThemeShelf(text, GROUP)).toEqual([]);
  });

  it('drops a bad entry and keeps the others', () => {
    const shelf = parseThemeShelf(stored([{ source: 'x' }, null, 3, curated('good')]), GROUP);
    expect(shelf.map((theme) => theme.definition.id)).toEqual(['good']);
  });

  it('keeps 12 themes at most, and one theme for each key', () => {
    const many = Array.from({ length: 20 }, (_, i) => curated(`t${i}`));
    expect(parseThemeShelf(stored(many), GROUP)).toHaveLength(MAX_SHELF_THEMES);
    expect(parseThemeShelf(stored([curated('a'), curated('a')]), GROUP)).toHaveLength(1);
  });

  it('replaces a source of Moss with the group', () => {
    const shelf = parseThemeShelf(stored([made('Mine'), defaultTheme()]), GROUP);
    expect(shelf.map((theme) => theme.source)).toEqual([`group:${GROUP}`, `group:${GROUP}`]);
  });

  it('replaces the group that a theme claims with the group that stores it', () => {
    const other = { ...made('Mine'), source: 'group:uhC0kOther' };
    expect(parseThemeShelf(stored([other]), GROUP)[0].source).toBe(`group:${GROUP}`);
  });
});

describe('shelfWith', () => {
  it('adds a theme under the source of the group', () => {
    const shelf = shelfWith([], made('Mine'), GROUP)!;
    expect(shelf).toHaveLength(1);
    expect(shelf[0].source).toBe(`group:${GROUP}`);
    expect(parseThemeShelf(stored(shelf), GROUP)).toEqual(shelf);
  });

  it('replaces a theme of the same key in its place', () => {
    const first = shelfWith([curated('one')], made('Mine'), GROUP)!;
    const second = shelfWith(first, renameTheme(made('Mine'), 'Mine 2'), GROUP)!;
    expect(second.map((theme) => theme.definition.name)).toEqual(['one', 'Mine 2']);
  });

  it('refuses a new theme on a full shelf, and still replaces one', () => {
    const full = Array.from({ length: MAX_SHELF_THEMES }, (_, i) => curated(`t${i}`));
    expect(shelfWith(full, curated('more'), GROUP)).toBeUndefined();
    expect(shelfWith(full, curated('t3'), GROUP)).toHaveLength(MAX_SHELF_THEMES);
  });
});

describe('shelfWithout and onShelf', () => {
  it('takes a theme off by its key', () => {
    const shelf = [curated('one'), shelfTheme(made('Mine'), GROUP)];
    expect(shelfWithout(shelf, shelf[1]).map(themeKey)).toEqual([themeKey(shelf[0])]);
  });

  it('sees a theme of the user on the shelf only with the same content', () => {
    const mine = made('Mine');
    const shelf = shelfWith([], mine, GROUP)!;
    expect(onShelf(shelf, mine, GROUP)).toBe(true);
    expect(onShelf(shelf, renameTheme(mine, 'Changed'), GROUP)).toBe(false);
    expect(onShelf(shelf, curated('one'), GROUP)).toBe(false);
  });
});

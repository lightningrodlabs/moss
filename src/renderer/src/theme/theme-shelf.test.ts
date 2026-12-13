import { describe, expect, it } from 'vitest';
import { cloneTheme, renameTheme } from './theme-authoring';
import { setRoleColor } from './theme-edit';
import { defaultTheme, themeKey, type LibraryTheme } from './theme-library';
import {
  MAX_SHELF_LENGTH,
  MAX_SHELF_THEMES,
  onShelf,
  parseThemeShelf,
  shelfWith,
  storedShelf,
  shelfWithout,
} from './theme-shelf';

const GROUP = 'uhC0kGroup';
const made = (name: string) => cloneTheme(defaultTheme(), name, () => 'aaaa');
const curated = (id: string): LibraryTheme => ({
  source: 'https://example.org/curations.json',
  definition: { ...defaultTheme().definition, id, name: id },
});
const stored = (themes: unknown[]) => JSON.stringify({ schemaVersion: 1, savedAt: 1, themes });

const ME = `uhCAk${'a'.repeat(48)}`;

describe('parseThemeShelf', () => {
  const themes = (text: string | undefined) =>
    parseThemeShelf(text, GROUP).map((entry) => entry.theme);

  it('gives the themes of a stored shelf', () => {
    const shelf = themes(stored([curated('one'), curated('two')]));
    expect(shelf.map((theme) => theme.definition.id)).toEqual(['one', 'two']);
    expect(shelf[0].source).toBe('https://example.org/curations.json');
  });

  it('gives no themes for a missing shelf, bad JSON or another shape', () => {
    for (const text of [undefined, '', 'not json', 'null', '[]', '{"themes":"x"}']) {
      expect(themes(text), String(text)).toEqual([]);
    }
  });

  it('does not parse a text over the size limit', () => {
    expect(themes(stored([curated('one'), 'x'.repeat(MAX_SHELF_LENGTH)]))).toEqual([]);
  });

  it('drops a bad entry and keeps the others', () => {
    const shelf = themes(stored([{ source: 'x' }, null, 3, curated('good')]));
    expect(shelf.map((theme) => theme.definition.id)).toEqual(['good']);
  });

  it('keeps 12 themes at most, and one theme for each key', () => {
    const many = Array.from({ length: 20 }, (_, i) => curated(`t${i}`));
    expect(themes(stored(many))).toHaveLength(MAX_SHELF_THEMES);
    expect(themes(stored([curated('a'), curated('a')]))).toHaveLength(1);
  });

  it('replaces a source of Moss with the group', () => {
    const shelf = themes(stored([made('Mine'), defaultTheme()]));
    expect(shelf.map((theme) => theme.source)).toEqual([`group:${GROUP}`, `group:${GROUP}`]);
  });

  it('replaces the group that a theme claims with the group that stores it', () => {
    const other = { ...made('Mine'), source: 'group:uhC0kOther' };
    expect(themes(stored([other]))[0].source).toBe(`group:${GROUP}`);
  });

  it('keeps who shared a theme only if it is an agent key', () => {
    const shelf = parseThemeShelf(
      stored([
        { ...curated('one'), sharedBy: ME },
        { ...curated('two'), sharedBy: '<b>Zippy</b>' },
        { ...curated('three'), sharedBy: 7 },
      ]),
      GROUP,
    );
    expect(shelf.map((entry) => entry.sharedBy)).toEqual([ME, undefined, undefined]);
  });
});

describe('shelfWith', () => {
  it('adds a theme under the source of the group, with who shared it', () => {
    const shelf = shelfWith([], made('Mine'), GROUP, ME)!;
    expect(shelf).toHaveLength(1);
    expect(shelf[0].theme.source).toBe(`group:${GROUP}`);
    expect(shelf[0].sharedBy).toBe(ME);
    expect(parseThemeShelf(stored(storedShelf(shelf)), GROUP)).toEqual(shelf);
  });

  it('replaces a theme of the same key in its place', () => {
    const first = shelfWith([{ theme: curated('one') }], made('Mine'), GROUP, ME)!;
    const second = shelfWith(first, renameTheme(made('Mine'), 'Mine 2'), GROUP, ME)!;
    expect(second.map((entry) => entry.theme.definition.name)).toEqual(['one', 'Mine 2']);
  });

  it('refuses a new theme on a full shelf, and still replaces one', () => {
    const full = Array.from({ length: MAX_SHELF_THEMES }, (_, i) => ({ theme: curated(`t${i}`) }));
    expect(shelfWith(full, curated('more'), GROUP, ME)).toBeUndefined();
    expect(shelfWith(full, curated('t3'), GROUP, ME)).toHaveLength(MAX_SHELF_THEMES);
  });
});

describe('shelfWithout and onShelf', () => {
  it('takes a theme off by its content, whatever its source', () => {
    const mine = made('Mine');
    const shelf = shelfWith([{ theme: curated('one') }], mine, GROUP, ME)!;
    expect(shelfWithout(shelf, mine).map((entry) => themeKey(entry.theme))).toEqual([
      themeKey(curated('one')),
    ]);
  });

  it('sees a theme of the user on the shelf only with the same colors', () => {
    const mine = made('Mine');
    const shelf = shelfWith([], mine, GROUP, ME)!;
    expect(onShelf(shelf, mine)).toBe(true);
    expect(onShelf(shelf, setRoleColor(mine, 'light', 'accent', '#123456')!)).toBe(false);
    expect(onShelf(shelf, curated('one'))).toBe(false);
  });
});

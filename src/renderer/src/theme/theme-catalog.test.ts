import { describe, expect, it } from 'vitest';
import { cloneTheme, themeFromGroup } from './theme-authoring';
import { shareTargets, themeCatalog, type GroupThemes } from './theme-catalog';
import { defaultTheme, type LibraryTheme } from './theme-library';
import { shelfTheme } from './theme-shelf';

const curated = (id: string): LibraryTheme => ({
  source: 'https://example.org/curations.json',
  definition: { ...defaultTheme().definition, id, name: id },
});
const made = (name: string) => cloneTheme(defaultTheme(), name, () => 'aaaa');
const group = (name: string, fields: Partial<GroupThemes> = {}): GroupThemes => ({
  groupDnaHash: `uhC0k${name}`,
  name,
  canWrite: false,
  shelf: [],
  ...fields,
});
const names = (cards: { theme: LibraryTheme }[]) => cards.map((card) => card.theme.definition.name);
const ZIPPY = `uhCAk${'z'.repeat(48)}`;

describe('themeCatalog', () => {
  it('shows a theme of the user in My Themes only', () => {
    const catalog = themeCatalog(
      [defaultTheme(), curated('dusk')],
      [curated('dusk'), curated('sand')],
      [],
    );
    expect(names(catalog.mine)).toEqual(['Moss', 'dusk']);
    expect(names(catalog.toAdd)).toEqual(['sand']);
  });

  it('does not offer another version of a theme that the user has', () => {
    const newer = {
      ...curated('dusk'),
      definition: { ...curated('dusk').definition, description: 'New.' },
    };
    expect(themeCatalog([curated('dusk')], [newer], []).toAdd).toEqual([]);
  });

  it('treats a copy with other words and the same id and colors as the same theme', () => {
    const dusk = curated('dusk');
    const reworded: LibraryTheme = {
      source: 'group:uhC0kGarden',
      definition: { ...dusk.definition, description: 'A sample theme.' },
    };
    const groups = [group('Garden', { groupTheme: reworded })];
    const { toAdd } = themeCatalog([defaultTheme()], [dusk], groups);
    expect(names(toAdd)).toEqual(['dusk']);
    expect(toAdd[0].uses.map((use) => use.type)).toEqual(['group-theme']);
    expect(themeCatalog([reworded], [dusk], groups).toAdd).toEqual([]);
  });

  it('names the groups that use a theme on its one card', () => {
    const dusk = curated('dusk');
    const groups = [
      group('Book Club', { groupTheme: dusk }),
      group('Garden', { shelf: [{ theme: dusk, sharedBy: ZIPPY }] }),
    ];
    const catalog = themeCatalog([defaultTheme()], [dusk], groups);
    expect(names(catalog.toAdd)).toEqual(['dusk']);
    expect(catalog.toAdd[0].theme.source).toBe(dusk.source);
    expect(catalog.toAdd[0].uses).toEqual([
      { type: 'group-theme', groupDnaHash: 'uhC0kBook Club', groupName: 'Book Club' },
      { type: 'shared', groupDnaHash: 'uhC0kGarden', groupName: 'Garden', sharedBy: ZIPPY },
    ]);
  });

  it('offers a theme that only a group holds, once', () => {
    const theirs = made('Team colors');
    const onShelf = shelfTheme(theirs, 'uhC0kGarden');
    const groups = [
      group('Garden', { groupTheme: theirs, shelf: [{ theme: onShelf, sharedBy: ZIPPY }] }),
    ];
    const { toAdd } = themeCatalog([defaultTheme()], [], groups);
    expect(names(toAdd)).toEqual(['Team colors']);
    expect(toAdd[0].theme.source).toBe('group:uhC0kGarden');
    expect(toAdd[0].uses.map((use) => use.type)).toEqual(['group-theme', 'shared']);
  });

  it('offers the group theme of a group with an empty shelf under the source of the group', () => {
    const { toAdd } = themeCatalog([], [], [group('Garden', { groupTheme: made('Team colors') })]);
    expect(toAdd[0].theme).toEqual(themeFromGroup(made('Team colors'), 'uhC0kGarden'));
  });

  it('marks the theme that the user made and shared, and does not offer its copy', () => {
    const mine = made('Mine');
    const groups = [group('Garden', { shelf: [{ theme: shelfTheme(mine, 'uhC0kGarden') }] })];
    const catalog = themeCatalog([mine], [], groups);
    expect(catalog.toAdd).toEqual([]);
    expect(catalog.mine[0].theme).toBe(mine);
    expect(catalog.mine[0].uses).toEqual([
      { type: 'shared', groupDnaHash: 'uhC0kGarden', groupName: 'Garden' },
    ]);
  });
});

describe('shareTargets', () => {
  it('lists the groups that the user can write to, with the state of the theme', () => {
    const mine = made('Mine');
    const groups = [
      group('Read only'),
      group('Garden', { canWrite: true, shelf: [{ theme: shelfTheme(mine, 'uhC0kGarden') }] }),
      group('Book Club', { canWrite: true }),
    ];
    expect(shareTargets(mine, groups).map((t) => [t.group.name, t.shared])).toEqual([
      ['Garden', true],
      ['Book Club', false],
    ]);
  });

  it('gives no group for the Moss default theme', () => {
    expect(shareTargets(defaultTheme(), [group('Garden', { canWrite: true })])).toEqual([]);
  });
});

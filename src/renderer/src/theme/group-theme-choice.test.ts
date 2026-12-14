import { describe, expect, it } from 'vitest';
import { colorTokenFromHex } from '@theweave/api';

import {
  GROUP_THEME_CHOICES_STORAGE_KEY,
  groupThemeForMember,
  readGroupThemeChoice,
  refreshGroupThemeChoices,
  storeGroupThemeChoice,
} from './group-theme-choice';
import { defaultTheme, type LibraryTheme } from './theme-library';

const base = defaultTheme().definition;
const themed = (id: string, appBg: string): LibraryTheme => ({
  source: 'moss:mine',
  definition: {
    ...base,
    id,
    name: id,
    schemes: {
      light: { color: { ...base.schemes.light!.color, 'app-bg': colorTokenFromHex(appBg) } },
    },
  },
});
const sand = themed('sand', '#f4ecd8');
const dusk = themed('dusk', '#202040');

function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe('the theme a member selects for one group', () => {
  it('is none until the member selects one', () => {
    expect(readGroupThemeChoice(memory(), 'groupA')).toBeUndefined();
  });

  it('is kept for that group only', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', sand);
    expect(readGroupThemeChoice(storage, 'groupA')).toEqual(sand);
    expect(readGroupThemeChoice(storage, 'groupB')).toBeUndefined();
  });

  it('can be the Moss default, against a group theme', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', defaultTheme());
    expect(readGroupThemeChoice(storage, 'groupA')).toEqual(defaultTheme());
  });

  it('goes away when the member returns to the default of the group', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', sand);
    storeGroupThemeChoice(storage, 'groupB', dusk);
    storeGroupThemeChoice(storage, 'groupA', undefined);
    expect(readGroupThemeChoice(storage, 'groupA')).toBeUndefined();
    expect(readGroupThemeChoice(storage, 'groupB')).toEqual(dusk);
  });

  it('ignores stored text that is not a list of themes', () => {
    const storage = memory();
    storage.setItem(GROUP_THEME_CHOICES_STORAGE_KEY, '{"groupA": {"nonsense": true}, "groupB"');
    expect(readGroupThemeChoice(storage, 'groupA')).toBeUndefined();
    storage.setItem(GROUP_THEME_CHOICES_STORAGE_KEY, '{"groupA": {"nonsense": true}}');
    expect(readGroupThemeChoice(storage, 'groupA')).toBeUndefined();
  });

  it('takes the new colors of a theme that the member edits', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', sand);
    storeGroupThemeChoice(storage, 'groupB', dusk);
    const edited = themed('sand', '#ffffff');
    refreshGroupThemeChoices(storage, edited);
    expect(readGroupThemeChoice(storage, 'groupA')).toEqual(edited);
    expect(readGroupThemeChoice(storage, 'groupB')).toEqual(dusk);
  });
});

describe('groupThemeForMember', () => {
  it('is the default of the group for a member with no choice', () => {
    expect(groupThemeForMember(memory(), 'groupA', dusk, true)).toEqual(dusk);
  });

  it('is the choice of the member, before the default of the group', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', sand);
    expect(groupThemeForMember(storage, 'groupA', dusk, true)).toEqual(sand);
  });

  it('is none for a member who turned group themes off', () => {
    expect(groupThemeForMember(memory(), 'groupA', dusk, false)).toBeUndefined();
  });

  it('keeps the choice of a member who turned group themes off', () => {
    const storage = memory();
    storeGroupThemeChoice(storage, 'groupA', sand);
    expect(groupThemeForMember(storage, 'groupA', dusk, false)).toEqual(sand);
  });
});

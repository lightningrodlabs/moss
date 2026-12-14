import { describe, expect, it } from 'vitest';
import { cloneTheme } from './theme-authoring';
import {
  addScheme,
  checkedForSave,
  clearRole,
  cssToHex,
  expandHex,
  removeScheme,
  roleColor,
  setRoleColor,
} from './theme-edit';
import { defaultTheme, resolveLibraryTheme } from './theme-library';

const mine = () => cloneTheme(defaultTheme(), 'Mine', () => 'mine');

describe('expandHex', () => {
  it('gives the long form of each hex color', () => {
    expect(expandHex('#abc')).toBe('#aabbcc');
    expect(expandHex('#ABCD')).toBe('#aabbccdd');
    expect(expandHex('#A1b2C3')).toBe('#a1b2c3');
    expect(expandHex('#a1b2c380')).toBe('#a1b2c380');
    expect(expandHex(' #abc ')).toBe('#aabbcc');
  });

  it('gives nothing for any other text', () => {
    for (const bad of ['', 'abc', '#ab', '#abcde', '#ggg', 'red', '#abc; color: red']) {
      expect(expandHex(bad), bad).toBeUndefined();
    }
  });
});

describe('cssToHex', () => {
  it('turns the sRGB colors that Moss writes into hex', () => {
    expect(cssToHex('rgb(1 2 3)')).toBe('#010203');
    expect(cssToHex('rgb(255 128.5 0 / 0.5)')).toBe('#ff810080');
    expect(cssToHex('oklch(0.5 0.1 200)')).toBeUndefined();
    expect(cssToHex(undefined)).toBeUndefined();
  });
});

describe('setRoleColor', () => {
  it('writes an sRGB token for the role, in that scheme only', () => {
    const theme = mine();
    const edited = setRoleColor(theme, 'light', 'app-bg', '#123')!;
    expect(resolveLibraryTheme(edited, 'light')!.colors['app-bg']).toBe('rgb(17 34 51)');
    expect(edited.definition.schemes.dark).toEqual(theme.definition.schemes.dark);
    expect(edited.definition.schemes.light!.color['app-bg']).toEqual({
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0.0667, 0.1333, 0.2], hex: '#112233' },
    });
  });

  it('writes no alpha for a fully opaque color, and keeps a real one', () => {
    const opaque = setRoleColor(mine(), 'light', 'text', '#112233ff')!;
    expect(roleColor(opaque, 'light', 'text').hex).toBe('#112233');
    const half = setRoleColor(mine(), 'light', 'text', '#11223380')!;
    expect(roleColor(half, 'light', 'text').hex).toBe('#11223380');
  });

  it('leaves the other tokens and the given theme untouched', () => {
    const theme = mine();
    const before = JSON.stringify(theme);
    theme.definition.schemes.light!.color.text.$description = 'kept';
    const withNote = JSON.stringify(theme);
    const edited = setRoleColor(theme, 'light', 'app-bg', '#112233')!;
    expect(JSON.stringify(theme)).toBe(withNote);
    expect(withNote).not.toBe(before);
    expect(edited.definition.schemes.light!.color.text).toBe(
      theme.definition.schemes.light!.color.text,
    );
  });

  it('replaces an alias with a color', () => {
    const theme = mine();
    theme.definition.schemes.light!.color.border = { $type: 'color', $value: '{color.text}' };
    expect(roleColor(theme, 'light', 'border').alias).toBe('text');
    const edited = setRoleColor(theme, 'light', 'border', '#ff0000')!;
    expect(roleColor(edited, 'light', 'border')).toEqual({ css: 'rgb(255 0 0)', hex: '#ff0000' });
  });

  it('refuses a bad color, a bad role and a scheme that the theme lacks', () => {
    const theme = mine();
    delete theme.definition.schemes.dark;
    expect(setRoleColor(theme, 'light', 'app-bg', 'red')).toBeUndefined();
    expect(setRoleColor(theme, 'light', 'Bad Role', '#fff')).toBeUndefined();
    expect(setRoleColor(theme, 'dark', 'app-bg', '#fff')).toBeUndefined();
  });
});

describe('roleColor', () => {
  it('gives the resolved color of a role and its hex form', () => {
    const theme = setRoleColor(mine(), 'dark', 'text', '#abcdef')!;
    expect(roleColor(theme, 'dark', 'text')).toEqual({ css: 'rgb(171 205 239)', hex: '#abcdef' });
  });

  it('is empty for a role that the theme does not set', () => {
    const theme = mine();
    delete theme.definition.schemes.light!.color.panel;
    expect(roleColor(theme, 'light', 'panel')).toEqual({});
  });
});

describe('checkedForSave', () => {
  it('gives the theme if Moss would read it back', () => {
    const theme = mine();
    expect(checkedForSave(theme)).toEqual(theme);
  });

  it('refuses a theme that Moss would drop', () => {
    const theme = mine();
    theme.definition.name = '';
    expect(checkedForSave(theme)).toBeUndefined();
  });
});

describe('addScheme and removeScheme', () => {
  const lightOnly = () => {
    const theme = mine();
    delete theme.definition.schemes.dark;
    return theme;
  };

  it('adds a scheme with the Moss default colors of that scheme', () => {
    const added = addScheme(lightOnly(), 'dark');
    expect(added.definition.schemes.dark).toEqual(defaultTheme().definition.schemes.dark);
    expect(added.definition.schemes.dark).not.toBe(defaultTheme().definition.schemes.dark);
    expect(added.definition.schemes.light).toEqual(lightOnly().definition.schemes.light);
    expect(checkedForSave(added)).toBeDefined();
  });

  it('leaves a scheme that the theme has', () => {
    const theme = setRoleColor(mine(), 'dark', 'text', '#123456')!;
    expect(addScheme(theme, 'dark')).toBe(theme);
  });

  it('removes one of two schemes, and never the last one', () => {
    const removed = removeScheme(mine(), 'dark');
    expect(Object.keys(removed.definition.schemes)).toEqual(['light']);
    expect(removeScheme(removed, 'light')).toBe(removed);
    expect(removeScheme(removed, 'dark')).toBe(removed);
  });
});

describe('clearRole', () => {
  it('takes the token of a role off, so that Moss derives the color again', () => {
    const theme = mine();
    expect(roleColor(theme, 'light', 'panel').css).toBeDefined();
    const cleared = clearRole(theme, 'light', 'panel');
    expect(roleColor(cleared, 'light', 'panel')).toEqual({});
    expect(roleColor(cleared, 'dark', 'panel').css).toBeDefined();
    expect(clearRole(cleared, 'light', 'panel')).toBe(cleared);
  });
});

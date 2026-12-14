import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { THEME_COLOR_ROLES, type ColorScheme } from '@theweave/api';
import { cloneTheme, USER_THEME_SOURCE } from './theme-authoring';
import { setRoleColor } from './theme-edit';
import {
  exportMossTheme,
  exportTokens,
  importThemeFile,
  importTokensInto,
  MAX_IMPORT_BYTES,
  TOKENS_MEDIA_TYPE,
  type ImportResult,
} from './theme-file';
import { defaultTheme, resolveLibraryTheme, type LibraryTheme } from './theme-library';

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf-8');
const random = () => 'abcd1234';
const importFixture = (name: string, scheme?: ColorScheme) =>
  importThemeFile(fixture(name), name, scheme, random);

function imported(result: ImportResult): Extract<ImportResult, { ok: true }> {
  if (!result.ok) throw new Error(`import failed: ${result.error}`);
  return result;
}
const colors = (theme: LibraryTheme, scheme: ColorScheme) =>
  resolveLibraryTheme(theme, scheme)?.colors ?? {};

const mine = () => cloneTheme(defaultTheme(), 'My Theme', () => 'mine');

describe('importThemeFile', () => {
  it('reads a Moss theme file as a new theme of the user', () => {
    const { theme, found } = imported(importFixture('sunset.moss-theme.json'));
    expect(theme.source).toBe(USER_THEME_SOURCE);
    expect(theme.definition.id).toBe('sunset-abcd1234');
    expect(theme.definition.name).toBe('Sunset');
    expect(theme.definition.description).toBe('Warm colors for the evening.');
    expect(Object.keys(theme.definition.schemes)).toEqual(['dark']);
    expect(colors(theme, 'dark')['button-bg']).toBe(colors(theme, 'dark').accent);
    expect(found.sort()).toEqual(['accent', 'app-bg', 'button-bg', 'text']);
  });

  it('reads a 2025.10 token file and fills the other roles from the Moss default', () => {
    const { theme, scheme, found, filled } = imported(importFixture('brand.light.tokens.json'));
    expect(scheme).toBe('light');
    expect(theme.definition.name).toBe('Brand');
    expect(theme.definition.id).toBe('brand-abcd1234');
    expect(found.sort()).toEqual(['accent', 'app-bg', 'button-bg', 'text']);
    expect(filled).toHaveLength(THEME_COLOR_ROLES.length - 4);
    const light = colors(theme, 'light');
    expect(light['app-bg']).toBe('rgb(255 255 255)');
    expect(light.accent).toBe('oklch(0.6 0.2 250 / 0.5)');
    expect(light['button-bg']).toBe(light.accent);
    expect(light.border).toBe(colors(defaultTheme(), 'light').border);
    for (const role of THEME_COLOR_ROLES) expect(light[role], role).toBeTruthy();
    // An alias between two roles stays an alias, so a later edit of the accent moves the button.
    expect(theme.definition.schemes.light?.color['button-bg'].$value).toBe('{color.accent}');
  });

  it('reads hex strings, takes the scheme from the file name, and drops a bad value', () => {
    const { theme, scheme, found } = imported(importFixture('hex.dark.tokens.json'));
    expect(scheme).toBe('dark');
    expect(theme.definition.name).toBe('hex');
    expect(found.sort()).toEqual(['accent', 'app-bg', 'text']);
    const dark = colors(theme, 'dark');
    expect(dark['app-bg']).toBe('rgb(17 34 51)');
    expect(dark.text).toBe('rgb(255 238 221)');
    expect(dark.accent).toBe('rgb(17 34 51 / 0.502)');
    expect(dark.border).toBe(colors(defaultTheme(), 'dark').border);
    expect(JSON.stringify(theme)).not.toContain('url(');
  });

  it('asks for the scheme of a token file that does not name one', () => {
    expect(importFixture('foreign.tokens.json')).toEqual({ ok: false, error: 'no-scheme' });
  });

  it('reads tokens at the root and follows aliases to tokens outside the roles', () => {
    const { theme, found } = imported(importFixture('foreign.tokens.json', 'light'));
    expect(found.sort()).toEqual(['accent', 'app-bg', 'button-bg']);
    const light = colors(theme, 'light');
    expect(light['app-bg']).toBe('rgb(250 250 250)');
    expect(light.accent).toBe('rgb(0 85 255)');
    expect(light['button-bg']).toBe('rgb(0 85 255)');
    expect(theme.definition.schemes.light?.color['button-bg'].$value).toBe('{color.accent}');
    expect(theme.definition.schemes.light?.color).not.toHaveProperty('not-a-role');
    expect(light.text).toBe(colors(defaultTheme(), 'light').text);
  });

  it('refuses a file whose only role tokens form a cycle', () => {
    expect(importFixture('cycle.light.tokens.json')).toEqual({ ok: false, error: 'no-roles' });
  });

  it('refuses a file over the limit before it parses it', () => {
    const big = `{"color":{"accent":{"$value":"#000000"}},"pad":"${'x'.repeat(MAX_IMPORT_BYTES)}"}`;
    expect(importThemeFile(big, 'big.light.tokens.json')).toEqual({
      ok: false,
      error: 'too-large',
    });
  });

  it('refuses text that is not a JSON object', () => {
    for (const text of ['not json', '[]', '"text"', 'null', '']) {
      expect(importThemeFile(text, 'x.json'), text).toEqual({ ok: false, error: 'not-json' });
    }
  });

  it('refuses a Moss theme file with no usable scheme', () => {
    const text = JSON.stringify({ id: 'x', name: 'X', vocabulary: 1, schemes: {} });
    expect(importThemeFile(text, 'x.json')).toEqual({ ok: false, error: 'not-a-theme' });
  });

  it('names a theme after the file if the file holds no name', () => {
    const text = JSON.stringify({ accent: { $value: '#ff0000' } });
    const { theme } = imported(importThemeFile(text, 'My Colors.tokens.json', 'dark', random));
    expect(theme.definition.name).toBe('My Colors');
    expect(theme.definition.id).toBe('my-colors-abcd1234');
  });
});

describe('export', () => {
  it('gives a Moss theme file that imports with the same colors', () => {
    const theme = setRoleColor(mine(), 'dark', 'accent', '#123456')!;
    const file = exportMossTheme(theme);
    expect(file.name).toBe('my-theme.moss-theme.json');
    expect(file.mediaType).toBe('application/json');
    const back = imported(importThemeFile(file.text, file.name, undefined, random)).theme;
    expect(back.definition.name).toBe('My Theme');
    for (const scheme of ['light', 'dark'] as const) {
      expect(colors(back, scheme)).toEqual(colors(theme, scheme));
    }
  });

  it('gives a token file of one scheme that imports with the same colors', () => {
    const theme = setRoleColor(mine(), 'dark', 'accent', '#123456')!;
    const file = exportTokens(theme, 'dark');
    expect(file.name).toBe('my-theme.dark.tokens.json');
    expect(file.mediaType).toBe(TOKENS_MEDIA_TYPE);
    const parsed = JSON.parse(file.text);
    expect(parsed.color.$type).toBe('color');
    expect(parsed.color.accent.$value.hex).toBe('#123456');
    const back = imported(importThemeFile(file.text, 'renamed.json', undefined, random));
    expect(back.scheme).toBe('dark');
    expect(back.theme.definition.name).toBe('My Theme');
    expect(back.filled).toEqual([]);
    expect(colors(back.theme, 'dark')).toEqual(colors(theme, 'dark'));
  });
});

describe('importTokensInto', () => {
  it('changes the roles that the file holds and leaves the others', () => {
    const theme = setRoleColor(mine(), 'light', 'border', '#010203')!;
    const result = imported(importTokensInto(theme, 'light', fixture('hex.dark.tokens.json')));
    expect(result.theme.definition.id).toBe(theme.definition.id);
    expect(result.found.sort()).toEqual(['accent', 'app-bg', 'text']);
    expect(result.filled).toEqual([]);
    const light = colors(result.theme, 'light');
    expect(light['app-bg']).toBe('rgb(17 34 51)');
    expect(light.border).toBe('rgb(1 2 3)');
    expect(colors(result.theme, 'dark')).toEqual(colors(theme, 'dark'));
  });

  it('refuses a Moss theme file and a file with no role', () => {
    expect(importTokensInto(mine(), 'light', fixture('sunset.moss-theme.json'))).toEqual({
      ok: false,
      error: 'no-roles',
    });
    expect(importTokensInto(mine(), 'light', '{"spacing":{}}')).toEqual({
      ok: false,
      error: 'no-roles',
    });
  });
});

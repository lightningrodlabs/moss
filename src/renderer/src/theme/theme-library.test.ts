import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { THEME_COLOR_ROLES, type ThemeDefinition } from '@theweave/api';
import {
  BUILTIN_THEME_SOURCE,
  defaultTheme,
  effectiveTheme,
  fetchLibraryThemes,
  isDefaultTheme,
  MAX_THEME_BYTES,
  parseLibraryTheme,
  parseThemeDefinition,
  resolveLibraryTheme,
  themeKey,
  themeSchemes,
  themesFromCuration,
} from './theme-library';
import { MOSS_ROLES, mossRoleColors, toolTheme } from './moss-roles';
import {
  applyMossTheme,
  parseMyThemes,
  readMyThemes,
  readThemeChoice,
  readUseGroupThemes,
} from './theme-choice';

/** A token that has only a hex value, valid or not. */
const color = (hex: string) => ({
  $type: 'color' as const,
  $value: { colorSpace: 'hex-only', components: [], hex },
});
const definition = (extra: Partial<ThemeDefinition> = {}): ThemeDefinition => ({
  id: 'night',
  name: 'Night',
  vocabulary: 1,
  schemes: { dark: { color: { surface: color('#101010'), text: color('#eeeeee') } } },
  ...extra,
});
const URL = 'https://example.org/curations.json';

/** The themes of the curation file that the e2e fixture serves: the ones the library published first. */
const published = themesFromCuration(
  URL,
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '../../../../tests/e2e/fixtures/curation-themes.json'),
      'utf-8',
    ),
  ),
);
/** The Moss default and the published themes. */
const knownThemes = () => [defaultTheme(), ...published];

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('parseThemeDefinition', () => {
  it('accepts a theme with one usable scheme', () => {
    expect(parseThemeDefinition(definition())).toEqual(definition());
  });

  it('refuses a theme without the required fields', () => {
    expect(parseThemeDefinition(null)).toBeUndefined();
    expect(parseThemeDefinition(definition({ id: 'has space' }))).toBeUndefined();
    expect(parseThemeDefinition(definition({ name: '' }))).toBeUndefined();
    expect(parseThemeDefinition(definition({ vocabulary: '1' as any }))).toBeUndefined();
    expect(parseThemeDefinition(definition({ description: 5 as any }))).toBeUndefined();
  });

  it('refuses a theme with no usable color', () => {
    expect(parseThemeDefinition(definition({ schemes: {} }))).toBeUndefined();
    expect(
      parseThemeDefinition(
        definition({ schemes: { light: { color: { surface: color('red;}') } } } }),
      ),
    ).toBeUndefined();
  });

  it('refuses a theme over the size limit', () => {
    expect(
      parseThemeDefinition(definition({ description: 'x'.repeat(MAX_THEME_BYTES) })),
    ).toBeUndefined();
  });
});

describe('themesFromCuration', () => {
  it('gives the valid themes, the first of each id', () => {
    const themes = themesFromCuration(URL, {
      themes: [definition(), { id: 'broken' }, definition({ name: 'Second' })],
    });
    expect(themes.map((t) => t.definition.name)).toEqual(['Night']);
    expect(themeKey(themes[0])).toBe(`${URL}#night`);
  });

  it('gives nothing for a curation file without themes', () => {
    expect(themesFromCuration(URL, { curationLists: {} })).toEqual([]);
    expect(themesFromCuration(URL, null)).toEqual([]);
    expect(themesFromCuration(URL, { themes: 'x' })).toEqual([]);
  });
});

describe('fetchLibraryThemes', () => {
  it('gives the themes of each curation file that can be read, and not the Moss default', async () => {
    const themes = await fetchLibraryThemes(['bad', URL], async (url) => {
      if (url === 'bad') throw new Error('offline');
      return { themes: [definition()] };
    });
    expect(themes).toEqual([{ source: URL, definition: definition() }]);
  });

  it('is empty with no curation file in reach', async () => {
    const themes = await fetchLibraryThemes([URL], async () => {
      throw new Error('offline');
    });
    expect(themes).toEqual([]);
  });
});

describe('the Moss default and the published themes', () => {
  it('are valid, and only the default is built in', () => {
    expect(published.map((theme) => theme.definition.id)).toEqual(['dusk', 'sand']);
    expect(defaultTheme().source).toBe(BUILTIN_THEME_SOURCE);
    for (const theme of knownThemes()) {
      expect(parseThemeDefinition(theme.definition), theme.definition.id).toBeDefined();
    }
  });

  it('define every role of the vocabulary in each scheme they have', () => {
    for (const theme of knownThemes()) {
      for (const scheme of themeSchemes(theme.definition)) {
        const colors = resolveLibraryTheme(theme, scheme)!.colors;
        const missing = THEME_COLOR_ROLES.filter((role) => !colors[role]);
        expect(missing, `${theme.definition.id} ${scheme}`).toEqual([]);
      }
    }
  });

  it('have readable text', () => {
    const pairs: [string, string, number][] = [
      ['text', 'surface', 4.5],
      ['text', 'app-bg', 4.5],
      ['text-muted', 'surface', 4.5],
      ['text-subtle', 'surface', 3],
      ['text-on-accent', 'button-bg', 4.5],
      ['text-on-accent', 'accent', 3],
    ];
    for (const theme of knownThemes()) {
      for (const scheme of themeSchemes(theme.definition)) {
        const tokens = theme.definition.schemes[scheme]!.color;
        const hex = (role: string): string => {
          const value = tokens[role].$value;
          return typeof value === 'string' ? hex(value.slice(7, -1)) : value.hex!;
        };
        for (const [fg, bg, min] of pairs) {
          expect(
            contrast(hex(fg), hex(bg)),
            `${theme.definition.id} ${scheme}: ${fg} on ${bg}`,
          ).toBeGreaterThanOrEqual(min);
        }
      }
    }
  });
});

describe('effectiveTheme', () => {
  const night = { source: URL, definition: definition() };

  it('takes the first candidate that has the scheme', () => {
    expect(effectiveTheme([undefined, night], 'dark').theme).toBe(night);
  });

  it('falls back to the Moss default for a scheme no candidate has', () => {
    const { theme, resolved } = effectiveTheme([night], 'light');
    expect(isDefaultTheme(theme)).toBe(true);
    expect(resolved.scheme).toBe('light');
  });
});

describe('Moss roles', () => {
  it('derives the roles a theme does not define', () => {
    const colors = mossRoleColors({
      'app-bg': '#111',
      text: '#eee',
      surface: '#222',
      'surface-sunken': '#000',
      'nav-selected': '#333',
      unknown: '#f0f',
    });
    expect(colors['surface-muted']).toBe('#000');
    expect(colors['nav-selected']).toBe('#333');
    expect(colors.panel).toBe('color-mix(in srgb, #111 85%, #eee)');
    expect(colors.unknown).toBeUndefined();
    expect(colors.border).toBeUndefined();
  });

  it('gives every Moss role for a theme with the whole vocabulary', () => {
    const dusk = published.find((t) => t.definition.id === 'dusk')!;
    const colors = mossRoleColors(resolveLibraryTheme(dusk, 'dark')!.colors);
    expect(Object.keys(colors).sort()).toEqual([...MOSS_ROLES].sort());
  });

  it('tells Tools only the roles of the vocabulary', () => {
    const colors = toolTheme(resolveLibraryTheme(defaultTheme(), 'light')!).colors;
    expect(Object.keys(colors).sort()).toEqual([...THEME_COLOR_ROLES].sort());
  });
});

describe('theme choice', () => {
  const storage = (values: Record<string, string>) => ({
    getItem: (key: string) => values[key] ?? null,
  });
  const night = { source: URL, definition: definition() };

  it('reads a saved theme and ignores damaged data', () => {
    expect(readThemeChoice(storage({ 'moss-theme': JSON.stringify(night) }))).toEqual(night);
    expect(readThemeChoice(storage({ 'moss-theme': '{' }))).toBeUndefined();
    expect(readThemeChoice(storage({ 'moss-theme': '{"source":"x"}' }))).toBeUndefined();
    expect(readThemeChoice(storage({}))).toBeUndefined();
    expect(parseLibraryTheme({ source: '', definition: definition() })).toBeUndefined();
  });

  it('lists the Moss default first, then the themes the user added, each once', () => {
    const saved = JSON.stringify([night, { source: 'x' }, night, defaultTheme()]);
    expect(readMyThemes(storage({ 'moss-my-themes': saved }))).toEqual([defaultTheme(), night]);
    expect(readMyThemes(storage({}))).toEqual([defaultTheme()]);
    expect(parseMyThemes('{')).toEqual([]);
    expect(parseMyThemes('{"a":1}')).toEqual([]);
  });

  it('uses group themes unless the user turned them off', () => {
    expect(readUseGroupThemes(storage({}))).toBe(true);
    expect(readUseGroupThemes(storage({ 'moss-use-group-themes': 'false' }))).toBe(false);
  });

  function fakeStyle() {
    const props = new Map<string, string>();
    return {
      props,
      setProperty: (k: string, v: string) => void props.set(k, v),
      removeProperty: (k: string) => (props.delete(k), ''),
    };
  }

  it('writes the Moss role properties of a theme', () => {
    const style = fakeStyle();
    applyMossTheme(style, night, 'dark');
    expect(style.props.get('--moss-color-surface')).toBe('#101010');
    expect(style.props.get('--moss-color-nav-selected')).toBe('#101010');
  });

  it('writes nothing for the default theme or for a scheme the theme lacks', () => {
    const style = fakeStyle();
    applyMossTheme(style, night, 'dark');
    applyMossTheme(style, night, 'light');
    expect(style.props.size).toBe(0);
    applyMossTheme(style, defaultTheme(), 'dark');
    expect(style.props.size).toBe(0);
  });

  it('writes the default theme where the caller does not inherit it', () => {
    const style = fakeStyle();
    applyMossTheme(style, defaultTheme(), 'dark', () => false);
    expect(style.props.get('--moss-color-panel')).toBe('rgb(38 50 42)');
  });
});

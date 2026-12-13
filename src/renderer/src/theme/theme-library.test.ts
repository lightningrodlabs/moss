import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { THEME_COLOR_ROLES, type ThemeDefinition } from '@theweave/api';
import {
  BUILTIN_THEME_SOURCE,
  curatorOfCuration,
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
import { themeContrastProblems } from './contrast';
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
  const curator = { name: 'Example Labs', contact: { website: 'https://example.org' } };

  it('gives the themes of each curation file that can be read, and not the Moss default', async () => {
    const offer = await fetchLibraryThemes(['bad', URL], async (url) => {
      if (url === 'bad') throw new Error('offline');
      return { curator, themes: [definition()] };
    });
    expect(offer.themes).toEqual([{ source: URL, definition: definition() }]);
    expect(offer.curators).toEqual({
      [URL]: { name: 'Example Labs', website: 'https://example.org/' },
    });
  });

  it('is empty with no curation file in reach', async () => {
    const offer = await fetchLibraryThemes([URL], async () => {
      throw new Error('offline');
    });
    expect(offer).toEqual({ themes: [], curators: {} });
  });
});

describe('curatorOfCuration', () => {
  it('keeps the website only if it is a web address', () => {
    const withSite = (website: unknown) =>
      curatorOfCuration({ curator: { name: 'Labs', contact: { website } } });
    expect(withSite('https://example.org/a')).toEqual({
      name: 'Labs',
      website: 'https://example.org/a',
    });
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'not a url', 7, undefined]) {
      expect(withSite(bad), String(bad)).toEqual({ name: 'Labs' });
    }
  });

  it('gives nothing for a file with no usable curator name', () => {
    expect(curatorOfCuration({})).toBeUndefined();
    expect(curatorOfCuration(null)).toBeUndefined();
    expect(curatorOfCuration({ curator: { name: '' } })).toBeUndefined();
    expect(curatorOfCuration({ curator: { name: 'n'.repeat(101) } })).toBeUndefined();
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
    for (const theme of knownThemes()) {
      for (const scheme of themeSchemes(theme.definition)) {
        expect(themeContrastProblems(theme, scheme), `${theme.definition.id} ${scheme}`).toEqual(
          [],
        );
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

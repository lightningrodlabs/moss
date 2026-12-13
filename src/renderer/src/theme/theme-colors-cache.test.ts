import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { colorTokenFromHex, type ThemeDefinition } from '@theweave/api';

import { COLOR_SCHEME_ATTRIBUTE } from './color-scheme';
import { MOSS_ROLES } from './moss-roles';
import {
  THEME_COLORS_QUERY_KEY,
  THEME_COLORS_STORAGE_KEY,
  USER_THEME_ATTRIBUTE,
  applyThemeColorCache,
  markUserTheme,
  parseThemeColorCache,
  readThemeColorCache,
  removeThemeColorCache,
} from './theme-colors-cache';
import { themeColorCache } from './theme-choice';
import { defaultTheme, type LibraryTheme } from './theme-library';

const base = defaultTheme().definition;
const night: LibraryTheme = {
  source: 'test',
  definition: {
    id: 'night',
    name: 'Night',
    vocabulary: 1,
    schemes: {
      dark: {
        color: { ...base.schemes.dark!.color, 'app-bg': colorTokenFromHex('#010203') },
      },
    },
  } as ThemeDefinition,
};

function fakeStyle() {
  const values: Record<string, string> = {};
  return {
    values,
    setProperty: (name: string, value: string) => void (values[name] = value),
    removeProperty: (name: string) => {
      delete values[name];
      return '';
    },
  };
}

describe('themeColorCache', () => {
  it('is empty for the Moss default, which the stylesheet already draws', () => {
    expect(themeColorCache(undefined)).toEqual({});
    expect(themeColorCache(defaultTheme())).toEqual({});
  });

  it('holds every Moss role for each scheme that the theme has', () => {
    const cache = themeColorCache(night);
    expect(cache.light).toBeUndefined();
    expect(Object.keys(cache.dark!).sort()).toEqual([...MOSS_ROLES].sort());
    expect(cache.dark!['app-bg']).toBe('rgb(1 2 3)');
  });
});

describe('parseThemeColorCache', () => {
  it('reads back what was stored', () => {
    const cache = themeColorCache(night);
    expect(parseThemeColorCache(JSON.stringify(cache))).toEqual(cache);
  });

  it('drops what is not a color of a role', () => {
    expect(parseThemeColorCache(null)).toEqual({});
    expect(parseThemeColorCache('junk')).toEqual({});
    expect(parseThemeColorCache('[1]')).toEqual({});
    expect(
      parseThemeColorCache(
        JSON.stringify({
          dark: { text: 'rgb(1 2 3)', 'Bad Role': 'red', border: 4 },
          sepia: { text: 'red' },
          light: 'red',
        }),
      ),
    ).toEqual({ dark: { text: 'rgb(1 2 3)' } });
  });
});

describe('readThemeColorCache', () => {
  const stored = JSON.stringify({ dark: { text: 'rgb(1 2 3)' } });
  const inUrl = JSON.stringify({ dark: { text: 'rgb(4 5 6)' } });

  it('prefers the window URL, for windows that cannot read the main window storage', () => {
    const search = `?${THEME_COLORS_QUERY_KEY}=${encodeURIComponent(inUrl)}`;
    expect(readThemeColorCache({ getItem: () => stored }, search).dark!.text).toBe('rgb(4 5 6)');
    expect(readThemeColorCache({ getItem: () => stored }, '').dark!.text).toBe('rgb(1 2 3)');
    expect(readThemeColorCache({ getItem: () => null }, '')).toEqual({});
  });
});

describe('applyThemeColorCache', () => {
  it('writes the colors of the scheme, and takes away the ones of the other scheme', () => {
    const style = fakeStyle();
    const cache = { dark: { text: 'rgb(1 2 3)', border: 'rgb(7 8 9)' }, light: { text: 'red' } };
    applyThemeColorCache(style, cache, 'dark');
    expect(style.values).toEqual({
      '--moss-color-text': 'rgb(1 2 3)',
      '--moss-color-border': 'rgb(7 8 9)',
    });
    applyThemeColorCache(style, cache, 'light');
    expect(style.values).toEqual({ '--moss-color-text': 'red' });
    removeThemeColorCache(style, cache);
    expect(style.values).toEqual({});
  });
});

describe('the script that draws the theme before the first paint', () => {
  const dir = path.join(__dirname, '..', '..');
  const pages = [
    'index.html',
    'about.html',
    'walwindow.html',
    'splashscreen.html',
    'screenarea.html',
    'selectmediasource.html',
  ];
  const snippet = (file: string) => {
    const html = fs.readFileSync(path.join(dir, file), 'utf-8');
    return /<script data-moss-theme-init>([\s\S]*?)<\/script>/.exec(html)?.[1].trim();
  };
  const position = (file: string, marker: string) =>
    fs.readFileSync(path.join(dir, file), 'utf-8').indexOf(marker);

  it('is in the head of every window, the same in each, after the scheme script', () => {
    const first = snippet(pages[0]);
    expect(first).toBeTruthy();
    for (const page of pages) {
      expect(snippet(page), page).toBe(first);
      expect(position(page, 'data-moss-theme-init'), page).toBeGreaterThan(
        position(page, 'data-moss-color-scheme-init'),
      );
    }
  });

  it('writes what this module writes, for any stored value', () => {
    const code = snippet(pages[0])!;
    expect(code).toContain(`'${THEME_COLORS_STORAGE_KEY}'`);
    expect(code).toContain(`'${THEME_COLORS_QUERY_KEY}'`);
    expect(code).toContain(`'${COLOR_SCHEME_ATTRIBUTE}'`);
    const run = (saved: string | null, scheme: 'light' | 'dark', search = '') => {
      const style = fakeStyle();
      new Function('localStorage', 'document', 'location', code)(
        { getItem: () => saved },
        { documentElement: { style, getAttribute: () => scheme } },
        { search },
      );
      return style.values;
    };
    const values = [
      null,
      'junk',
      '[1]',
      JSON.stringify(themeColorCache(night)),
      JSON.stringify({ dark: { text: 'rgb(1 2 3)', 'Bad Role': 'red', border: 4 }, light: 'red' }),
    ];
    for (const saved of values) {
      for (const scheme of ['light', 'dark'] as const) {
        for (const search of [
          '',
          `?${THEME_COLORS_QUERY_KEY}=${encodeURIComponent('{"dark":{"text":"blue"}}')}`,
        ]) {
          const style = fakeStyle();
          applyThemeColorCache(
            style,
            readThemeColorCache({ getItem: () => saved }, search),
            scheme,
          );
          expect(run(saved, scheme, search), `${saved} ${scheme} ${search}`).toEqual(style.values);
        }
      }
    }
  });
});

describe('markUserTheme', () => {
  const root = (appBg: string) => {
    const attributes = new Set<string>();
    return {
      attributes,
      style: { getPropertyValue: (name: string) => (name === '--moss-color-app-bg' ? appBg : '') },
      toggleAttribute: (name: string, on?: boolean) => {
        if (on) attributes.add(name);
        else attributes.delete(name);
        return !!on;
      },
    };
  };

  it('marks a root that carries the colors of a theme', () => {
    const themed = root('#f4ecd8');
    markUserTheme(themed);
    expect(themed.attributes.has(USER_THEME_ATTRIBUTE)).toBe(true);
  });

  it('takes the mark off a root that the stylesheet draws', () => {
    const plain = root('');
    plain.attributes.add(USER_THEME_ATTRIBUTE);
    markUserTheme(plain);
    expect(plain.attributes.has(USER_THEME_ATTRIBUTE)).toBe(false);
  });

  it('is the attribute that the launch screen reads', () => {
    const app = fs.readFileSync(path.join(__dirname, '../moss-app.ts'), 'utf8');
    expect(app).toContain(`html[${USER_THEME_ATTRIBUTE}]) .launch-bg`);
  });
});

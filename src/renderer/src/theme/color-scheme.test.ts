import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  COLOR_SCHEME_ATTRIBUTE,
  COLOR_SCHEME_STORAGE_KEY,
  DEFAULT_COLOR_SCHEME_PREFERENCE,
  isColorSchemePreference,
  readColorSchemePreference,
  resolveColorScheme,
} from './color-scheme';

describe('isColorSchemePreference', () => {
  it('accepts the three choices and nothing else', () => {
    expect(['system', 'light', 'dark'].every(isColorSchemePreference)).toBe(true);
    expect(isColorSchemePreference('Dark')).toBe(false);
    expect(isColorSchemePreference(null)).toBe(false);
  });
});

describe('readColorSchemePreference', () => {
  const storage = (value: string | null) => ({ getItem: () => value });

  it('gives the saved choice', () => {
    expect(readColorSchemePreference(storage('dark'))).toBe('dark');
  });

  it('gives the default when nothing or something unknown is saved', () => {
    expect(readColorSchemePreference(storage(null))).toBe(DEFAULT_COLOR_SCHEME_PREFERENCE);
    expect(readColorSchemePreference(storage('purple'))).toBe(DEFAULT_COLOR_SCHEME_PREFERENCE);
  });
});

describe('resolveColorScheme', () => {
  it('follows the system only for the system choice', () => {
    expect(resolveColorScheme('system', true)).toBe('dark');
    expect(resolveColorScheme('system', false)).toBe('light');
    expect(resolveColorScheme('light', true)).toBe('light');
    expect(resolveColorScheme('dark', false)).toBe('dark');
  });
});

describe('the script that sets the scheme before the first paint', () => {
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
    return /<script data-moss-color-scheme-init>([\s\S]*?)<\/script>/.exec(html)?.[1].trim();
  };

  it('is in the head of every window, the same in each', () => {
    const first = snippet(pages[0]);
    expect(first).toBeTruthy();
    for (const page of pages) expect(snippet(page), page).toBe(first);
  });

  it('agrees with this module on the storage key, the attribute and the default', () => {
    const code = snippet(pages[0])!;
    expect(code).toContain(`'${COLOR_SCHEME_STORAGE_KEY}'`);
    expect(code).toContain(`'${COLOR_SCHEME_ATTRIBUTE}'`);
    const run = (saved: string | null, systemDark: boolean) => {
      const attributes: Record<string, string> = {};
      new Function('localStorage', 'matchMedia', 'document', code)(
        { getItem: () => saved },
        () => ({ matches: systemDark }),
        { documentElement: { setAttribute: (k: string, v: string) => (attributes[k] = v) } },
      );
      return attributes[COLOR_SCHEME_ATTRIBUTE];
    };
    for (const saved of [null, 'system', 'light', 'dark', 'junk']) {
      for (const systemDark of [true, false]) {
        const preference = readColorSchemePreference({ getItem: () => saved });
        expect(run(saved, systemDark), `${saved} ${systemDark}`).toBe(
          resolveColorScheme(preference, systemDark),
        );
      }
    }
  });
});

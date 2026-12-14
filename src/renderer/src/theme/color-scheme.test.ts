import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  COLOR_SCHEME_ATTRIBUTE,
  COLOR_SCHEME_STORAGE_KEY,
  DEFAULT_COLOR_SCHEME_PREFERENCE,
  isColorSchemePreference,
  COLOR_SCHEME_QUERY_KEY,
  applyColorScheme,
  readColorSchemePreference,
  resolveColorScheme,
  saveColorSchemePreference,
  setColorSchemeOverride,
  withColorSchemeOverride,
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

  it('prefers the choice that the main process put in the URL', () => {
    expect(readColorSchemePreference(storage(null), '?moss-color-scheme=dark')).toBe('dark');
    expect(readColorSchemePreference(storage('light'), '?moss-color-scheme=system')).toBe('system');
  });

  it('ignores an unknown value in the URL', () => {
    expect(readColorSchemePreference(storage('dark'), '?moss-color-scheme=junk')).toBe('dark');
  });

  it('uses the same URL key as the main process', () => {
    const main = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', 'main', 'nativeThemeSource.ts'),
      'utf-8',
    );
    expect(main).toContain(`COLOR_SCHEME_QUERY_KEY = '${COLOR_SCHEME_QUERY_KEY}'`);
  });
});

function fakeRoot() {
  const attributes: Record<string, string> = {};
  const classes = new Set<string>();
  return {
    attributes,
    classes,
    setAttribute: (k: string, v: string) => (attributes[k] = v),
    classList: {
      toggle: (name: string, force?: boolean) => {
        if (force) classes.add(name);
        else classes.delete(name);
        return !!force;
      },
    },
  };
}

describe('applyColorScheme', () => {
  it('sets the attribute and the Shoelace dark theme class', () => {
    const root = fakeRoot();
    applyColorScheme(root, 'dark');
    expect(root.attributes[COLOR_SCHEME_ATTRIBUTE]).toBe('dark');
    expect(root.classes.has('sl-theme-dark')).toBe(true);
    applyColorScheme(root, 'light');
    expect(root.attributes[COLOR_SCHEME_ATTRIBUTE]).toBe('light');
    expect(root.classes.has('sl-theme-dark')).toBe(false);
  });
});

describe('saveColorSchemePreference', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets the theme source of the main process before any window follows the choice', async () => {
    const steps: string[] = [];
    vi.stubGlobal('window', {
      localStorage: { setItem: () => steps.push('storage') },
      dispatchEvent: () => steps.push('event'),
      electronAPI: { setNativeThemeSource: async () => steps.push('main') },
    });
    await saveColorSchemePreference('dark');
    expect(steps).toEqual(['main', 'storage', 'event']);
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
    const run = (saved: string | null, systemDark: boolean, search = '') => {
      const root = fakeRoot();
      new Function('localStorage', 'matchMedia', 'document', 'location', code)(
        { getItem: () => saved },
        () => ({ matches: systemDark }),
        { documentElement: root },
        { search },
      );
      const scheme = root.attributes[COLOR_SCHEME_ATTRIBUTE];
      // The Shoelace class always agrees with the attribute.
      expect(root.classes.has('sl-theme-dark')).toBe(scheme === 'dark');
      return scheme;
    };
    for (const saved of [null, 'system', 'light', 'dark', 'junk']) {
      for (const systemDark of [true, false]) {
        const preference = readColorSchemePreference({ getItem: () => saved });
        expect(run(saved, systemDark), `${saved} ${systemDark}`).toBe(
          resolveColorScheme(preference, systemDark),
        );
        for (const search of ['?moss-color-scheme=dark', '?moss-color-scheme=junk']) {
          const fromUrl = readColorSchemePreference({ getItem: () => saved }, search);
          expect(run(saved, systemDark, search), `${saved} ${systemDark} ${search}`).toBe(
            resolveColorScheme(fromUrl, systemDark),
          );
        }
      }
    }
  });
});

describe('setColorSchemeOverride', () => {
  it('replaces the scheme until it is cleared, and announces each change once', () => {
    let announced = 0;
    const announce = () => announced++;
    expect(withColorSchemeOverride('light')).toBe('light');
    setColorSchemeOverride('dark', announce);
    setColorSchemeOverride('dark', announce);
    expect(withColorSchemeOverride('light')).toBe('dark');
    expect(withColorSchemeOverride('dark')).toBe('dark');
    setColorSchemeOverride(undefined, announce);
    expect(withColorSchemeOverride('light')).toBe('light');
    expect(announced).toBe(2);
  });
});

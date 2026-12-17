import { describe, expect, it } from 'vitest';
import {
  applyThemeToStyle,
  colorTokenFromHex,
  vocabularyTheme,
  dtcgColorToCss,
  resolveTheme,
  THEME_COLOR_ROLES,
  type ThemeDefinition,
} from './theme';
import { applyUiHintsToDocument, THEME_ATTRIBUTE } from './ui-hints';

const srgb = (r: number, g: number, b: number, hex?: string) => ({
  $type: 'color' as const,
  $value: { colorSpace: 'srgb', components: [r, g, b], ...(hex ? { hex } : {}) },
});

function fullScheme(base: number) {
  return {
    color: Object.fromEntries(THEME_COLOR_ROLES.map((role) => [role, srgb(base, base, base)])),
  };
}

const URL = 'https://example.org/curations.json';

describe('dtcgColorToCss', () => {
  it('writes a CSS function for the color space', () => {
    expect(dtcgColorToCss({ colorSpace: 'oklch', components: [0.7, 0.1, 140] })).toBe(
      'oklch(0.7 0.1 140)',
    );
    expect(dtcgColorToCss({ colorSpace: 'srgb', components: [1, 0, 0], alpha: 0.5 })).toBe(
      'rgb(255 0 0 / 0.5)',
    );
  });

  it('falls back to hex for a color space CSS lacks', () => {
    expect(dtcgColorToCss({ colorSpace: 'hsv', components: [0, 0, 0], hex: '#ABCDEF' })).toBe(
      '#abcdef',
    );
  });

  it('refuses anything that is not numbers or a valid hex', () => {
    expect(
      dtcgColorToCss({ colorSpace: 'srgb', components: ['1); x: y' as any, 0, 0] }),
    ).toBeUndefined();
    expect(dtcgColorToCss({ colorSpace: 'x', components: [], hex: 'red;}' })).toBeUndefined();
  });
});

describe('colorTokenFromHex', () => {
  it('writes the sRGB components, the hex and the alpha', () => {
    expect(colorTokenFromHex('#FF0000')).toEqual({
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [1, 0, 0], hex: '#ff0000' },
    });
    expect(colorTokenFromHex('#00000080').$value).toMatchObject({ hex: '#000000', alpha: 0.502 });
  });

  it('refuses other text', () => {
    expect(() => colorTokenFromHex('red')).toThrow();
  });
});

describe('vocabularyTheme', () => {
  it('keeps only the roles of the vocabulary', () => {
    const theme = {
      id: 'x#y',
      vocabulary: 1,
      scheme: 'light' as const,
      colors: { surface: '#fff', panel: '#eee' },
    };
    expect(vocabularyTheme(theme).colors).toEqual({ surface: '#fff' });
  });
});

describe('resolveTheme', () => {
  it('resolves every role of a complete scheme without problems', () => {
    const def: ThemeDefinition = {
      id: 'grey',
      name: 'Grey',
      vocabulary: 1,
      schemes: { light: fullScheme(1), dark: fullScheme(0) },
    };
    const { theme, problems } = resolveTheme(URL, def, 'dark');
    expect(problems).toEqual([]);
    expect(theme?.id).toBe(`${URL}#grey`);
    expect(theme?.colors.surface).toBe('rgb(0 0 0)');
    expect(Object.keys(theme!.colors)).toHaveLength(THEME_COLOR_ROLES.length);
  });

  it('follows aliases and reports cycles and missing roles', () => {
    const def: ThemeDefinition = {
      id: 'partial',
      name: 'Partial',
      vocabulary: 1,
      schemes: {
        light: {
          color: {
            accent: srgb(0.4, 0.3, 0.9),
            'focus-ring': { $value: '{color.accent}' },
            a: { $value: '{color.b}' },
            b: { $value: '{color.a}' },
          },
        },
      },
    };
    const { theme, problems } = resolveTheme(URL, def, 'light');
    expect(theme?.colors['focus-ring']).toBe(theme?.colors.accent);
    expect(theme?.colors.a).toBeUndefined();
    expect(problems.some((p) => p.problem.startsWith('circular'))).toBe(true);
    expect(problems).toContainEqual({ role: 'surface', problem: 'missing' });
  });

  it('reports a scheme the theme does not have', () => {
    const def: ThemeDefinition = { id: 'x', name: 'X', vocabulary: 1, schemes: {} };
    expect(resolveTheme(URL, def, 'dark').theme).toBeUndefined();
  });
});

function fakeRoot() {
  const attrs = new Map<string, string>();
  const props = new Map<string, string>();
  return {
    attrs,
    props,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
    hasAttribute: (k: string) => attrs.has(k),
    style: {
      setProperty: (k: string, v: string) => void props.set(k, v),
      removeProperty: (k: string) => (props.delete(k), ''),
    },
  };
}

describe('applying a theme', () => {
  const theme = (colors: Record<string, string>) => ({
    id: `${URL}#t`,
    vocabulary: 1,
    scheme: 'light' as const,
    colors,
  });

  it('sets the role properties and removes the ones a new theme lacks', () => {
    const root = fakeRoot();
    applyUiHintsToDocument(root, { locale: 'en', theme: theme({ surface: '#fff', text: '#000' }) });
    expect(root.props.get('--weave-color-surface')).toBe('#fff');
    expect(root.attrs.get(THEME_ATTRIBUTE)).toBe(`${URL}#t`);

    applyUiHintsToDocument(root, { locale: 'en', theme: theme({ surface: '#eee' }) });
    expect([...root.props.keys()]).toEqual(['--weave-color-surface']);

    applyUiHintsToDocument(root, { locale: 'en' });
    expect(root.props.size).toBe(0);
    expect(root.attrs.has(THEME_ATTRIBUTE)).toBe(false);
  });

  it('can write the host-side prefix', () => {
    const root = fakeRoot();
    applyThemeToStyle(root.style, theme({ accent: '#7461eb' }), 'moss');
    expect(root.props.get('--moss-color-accent')).toBe('#7461eb');
  });

  it('sets no colors on a Tool that does not follow the theme, and removes earlier ones', () => {
    const root = fakeRoot();
    applyUiHintsToDocument(root, { locale: 'en', theme: theme({ surface: '#fff' }) });
    root.setAttribute('data-weave-no-theme', '');
    applyUiHintsToDocument(root, { locale: 'en', theme: theme({ surface: '#222' }) });
    expect([...root.props.keys()]).toEqual([]);
    expect(root.attrs.has(THEME_ATTRIBUTE)).toBe(false);
  });

  it('still works on a root without style', () => {
    const attrs = new Map<string, string>();
    applyUiHintsToDocument(
      {
        setAttribute: (k, v) => void attrs.set(k, v),
        removeAttribute: (k) => void attrs.delete(k),
      },
      { locale: 'en', colorScheme: 'dark' },
    );
    expect(attrs.get('data-weave-color-scheme')).toBe('dark');
  });
});

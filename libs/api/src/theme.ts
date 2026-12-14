import type { ColorScheme } from './ui-hints.js';

/**
 * Themes for Weave hosts and Tools.
 *
 * A theme is published in a curation library as a {@link ThemeDefinition}.
 * The host resolves it for the current color scheme and sends the result to
 * every Tool as `UiHints.theme` ({@link ResolvedTheme}). The Tool sees CSS
 * custom properties on its root element, `--weave-color-<role>`, and needs no
 * script to follow the theme:
 *
 *   background: var(--weave-color-surface, white);
 *
 * Rules that keep this open for later versions:
 * - Tools only ever receive resolved values. How the host computes them
 *   (aliases, derived colors, group or Tool overrides) can change without a
 *   change to Tools.
 * - Role names are never renamed or removed. New roles may appear. A Tool
 *   gives every `var()` a fallback, because any role may be absent.
 * - Token values follow the W3C Design Tokens format (DTCG 2025.10). Fields
 *   the host does not know, such as `$extensions`, are kept and ignored.
 */

/** The version of the role vocabulary below. Raised only when roles are added. */
export const THEME_VOCABULARY_VERSION = 1;

/**
 * The color roles of vocabulary 1: what a color is for, not what it is.
 * A theme should define all of them, and must define them in both schemes it
 * declares.
 */
export const THEME_COLOR_ROLES = [
  'app-bg', // window background
  'surface', // cards, dialogs, inputs
  'surface-raised', // menus, tooltips, popovers
  'surface-sunken', // fields, wells
  'surface-hover', // row and item hover
  'text', // main text
  'text-muted', // secondary text
  'text-subtle', // placeholders, hints
  'text-on-accent', // text on accent and on strong buttons
  'border', // default border
  'border-strong', // input hover and focus border
  'button-bg', // primary button
  'button-bg-hover', // primary button hover
  'accent', // selection, focus ring, links
  'accent-subtle', // accent tint background
  'success',
  'warning',
  'danger',
  'overlay', // dialog backdrop
  'shadow', // box shadows
] as const;

export type ThemeColorRole = (typeof THEME_COLOR_ROLES)[number];

/** The CSS custom property that carries a role, e.g. `--weave-color-surface`. */
export function themeColorProperty(role: string, prefix = 'weave'): string {
  return `--${prefix}-color-${role}`;
}

// --- DTCG 2025.10 shapes (the subset that themes use) ---

/** A DTCG color value. `hex` is the sRGB fallback that DTCG allows. */
export type DtcgColor = {
  colorSpace: 'srgb' | 'srgb-linear' | 'display-p3' | 'oklch' | 'oklab' | 'lab' | 'lch' | string;
  components: (number | 'none')[];
  alpha?: number;
  hex?: string;
};

/** A DTCG token: a color value, or an alias such as `"{color.accent}"`. */
export type DtcgColorToken = {
  $type?: 'color';
  $value: DtcgColor | string;
  $description?: string;
  $extensions?: Record<string, unknown>;
};

/** The tokens of one color scheme. Roles live under `color`. */
export type ThemeTokens = {
  color: Record<string, DtcgColorToken>;
  [group: string]: unknown;
};

/**
 * A theme as published in a curation library.
 *
 * MUST NOT CHANGE ONCE PUBLISHED: `id`. A host names a theme by the URL of
 * the curation file and this id.
 */
export type ThemeDefinition = {
  /** No whitespace. */
  id: string;
  name: string;
  description?: string;
  /** The role vocabulary the theme was written for. */
  vocabulary: number;
  /** At least one scheme. A theme with both follows the user's light/dark choice. */
  schemes: Partial<Record<ColorScheme, ThemeTokens>>;
  $extensions?: Record<string, unknown>;
};

/** What a Tool receives: the theme as it applies right now. */
export type ResolvedTheme = {
  /** `<curation url>#<theme id>`, for a Tool that keys behavior on it. */
  id: string;
  vocabulary: number;
  scheme: ColorScheme;
  /** Role to CSS color. Roles the theme does not define are absent. */
  colors: Record<string, string>;
};

const ROLE_NAME = /^[a-z][a-z0-9-]*$/;
const ALIAS = /^\{color\.([a-z][a-z0-9-]*)\}$/;
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * CSS function per DTCG color space, except sRGB, which is written as `rgb()`.
 * Spaces CSS lacks fall back to `hex`.
 */
const CSS_FUNCTION: Record<string, (c: string, a: string) => string> = {
  'srgb-linear': (c, a) => `color(srgb-linear ${c}${a})`,
  'display-p3': (c, a) => `color(display-p3 ${c}${a})`,
  oklch: (c, a) => `oklch(${c}${a})`,
  oklab: (c, a) => `oklab(${c}${a})`,
  lab: (c, a) => `lab(${c}${a})`,
  lch: (c, a) => `lch(${c}${a})`,
};

/** `rgb()` reads the same in every CSS tool, old ones included. */
const srgbFunction = (c: string, a: string) => `rgb(${c}${a})`;
const srgbChannel = (p: number | 'none') => (p === 'none' ? p : Math.round(p * 2550) / 10);

/**
 * Turns a DTCG color into a CSS color string. The output is built only from
 * numbers and fixed names, never from text in the input, so a theme from the
 * network cannot inject CSS.
 */
export function dtcgColorToCss(color: DtcgColor): string | undefined {
  const { colorSpace, components, alpha } = color ?? ({} as DtcgColor);
  const fn = colorSpace === 'srgb' ? srgbFunction : CSS_FUNCTION[colorSpace];
  const parts = Array.isArray(components) ? components : [];
  const valid =
    parts.length === 3 &&
    parts.every((p) => p === 'none' || (typeof p === 'number' && isFinite(p)));
  const alphaOk = alpha === undefined || (typeof alpha === 'number' && alpha >= 0 && alpha <= 1);
  if (fn && valid && alphaOk) {
    const channels = colorSpace === 'srgb' ? parts.map(srgbChannel) : parts;
    return fn(channels.join(' '), alpha === undefined || alpha === 1 ? '' : ` / ${alpha}`);
  }
  if (typeof color?.hex === 'string' && HEX.test(color.hex)) return color.hex.toLowerCase();
  return undefined;
}

/**
 * The DTCG token for an sRGB hex color (`#rrggbb` or `#rrggbbaa`), for theme
 * authors who start from hex values.
 */
export function colorTokenFromHex(hex: string): DtcgColorToken {
  const match = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(hex);
  if (!match) throw new Error(`Not a 6 or 8 digit hex color: ${hex}`);
  const channel = (i: number) =>
    Math.round((parseInt(match[1].slice(i, i + 2), 16) / 255) * 10000) / 10000;
  const value: DtcgColor = {
    colorSpace: 'srgb',
    components: [channel(0), channel(2), channel(4)],
    hex: `#${match[1].toLowerCase()}`,
  };
  if (match[2]) value.alpha = Math.round((parseInt(match[2], 16) / 255) * 1000) / 1000;
  return { $type: 'color', $value: value };
}

/**
 * The theme with only the roles of the vocabulary. A host sends this form to
 * Tools, so that a role it uses for itself does not become one that Tools
 * rely on.
 */
export function vocabularyTheme(theme: ResolvedTheme): ResolvedTheme {
  const roles: readonly string[] = THEME_COLOR_ROLES;
  return {
    ...theme,
    colors: Object.fromEntries(
      Object.entries(theme.colors).filter(([role]) => roles.includes(role)),
    ),
  };
}

export type ThemeProblem = { role: string; problem: string };

/**
 * Resolves one scheme of a theme to role colors. Aliases may point to other
 * roles of the same scheme. Bad or circular entries are left out and reported,
 * so one mistake does not cost the whole theme.
 */
export function resolveTheme(
  source: string,
  definition: ThemeDefinition,
  scheme: ColorScheme,
): { theme?: ResolvedTheme; problems: ThemeProblem[] } {
  const problems: ThemeProblem[] = [];
  const tokens = definition?.schemes?.[scheme]?.color;
  if (!tokens || typeof tokens !== 'object') {
    return { problems: [{ role: '*', problem: `theme has no ${scheme} scheme` }] };
  }

  const colors: Record<string, string> = {};
  const resolve = (role: string, seen: string[]): string | undefined => {
    if (role in colors) return colors[role];
    if (seen.includes(role)) {
      problems.push({ role, problem: `circular alias ${[...seen, role].join(' -> ')}` });
      return undefined;
    }
    const token = tokens[role];
    if (!token || typeof token !== 'object') {
      problems.push({ role, problem: 'not defined' });
      return undefined;
    }
    let css: string | undefined;
    if (typeof token.$value === 'string') {
      const alias = ALIAS.exec(token.$value);
      if (alias) css = resolve(alias[1], [...seen, role]);
      else problems.push({ role, problem: `unsupported value ${JSON.stringify(token.$value)}` });
    } else {
      css = dtcgColorToCss(token.$value);
      if (!css) problems.push({ role, problem: 'invalid color' });
    }
    if (css) colors[role] = css;
    return css;
  };

  for (const role of Object.keys(tokens)) {
    if (!ROLE_NAME.test(role)) {
      problems.push({ role, problem: 'invalid role name' });
      continue;
    }
    resolve(role, []);
  }
  for (const role of THEME_COLOR_ROLES) {
    if (!(role in tokens)) problems.push({ role, problem: 'missing' });
  }

  return {
    theme: {
      id: `${source}#${definition.id}`,
      vocabulary: definition.vocabulary,
      scheme,
      colors,
    },
    problems,
  };
}

/** The part of an element's style that theme application needs. */
export type ThemeStyleTarget = Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;

const appliedProperties = new WeakMap<object, string[]>();

/**
 * Writes the theme's colors as custom properties on an element, and removes
 * the ones an earlier call set that the new theme lacks. `undefined` removes
 * them all, which returns the element to its own defaults.
 */
export function applyThemeToStyle(
  style: ThemeStyleTarget,
  theme: ResolvedTheme | undefined,
  prefix = 'weave',
): void {
  const next = theme ? Object.entries(theme.colors).filter(([role]) => ROLE_NAME.test(role)) : [];
  const nextNames = next.map(([role]) => themeColorProperty(role, prefix));
  for (const name of appliedProperties.get(style) ?? []) {
    if (!nextNames.includes(name)) style.removeProperty(name);
  }
  next.forEach(([, value], i) => style.setProperty(nextNames[i], value));
  appliedProperties.set(style, nextNames);
}

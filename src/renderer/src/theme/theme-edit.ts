import { colorTokenFromHex, type ColorScheme } from '@theweave/api';
import {
  defaultTheme,
  parseLibraryTheme,
  resolveLibraryTheme,
  type LibraryTheme,
} from './theme-library.js';

const ROLE_NAME = /^[a-z][a-z0-9-]*$/;
const ALIAS = /^\{color\.([a-z][a-z0-9-]*)\}$/;

/**
 * The 6 or 8 digit form of a hex color that a person typed or a file held.
 * Undefined for any other text.
 */
export function expandHex(value: string): string | undefined {
  const match = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(value.trim());
  if (!match) return undefined;
  const digits = match[1].toLowerCase();
  return `#${digits.length <= 4 ? [...digits].map((d) => d + d).join('') : digits}`;
}

/** The hex form of an sRGB color as Moss writes it, `rgb(R G B / A)`. */
export function cssToHex(css: string | undefined): string | undefined {
  const match =
    css && /^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?\)$/.exec(css);
  if (!match) return undefined;
  const byte = (value: number) =>
    Math.min(255, Math.max(0, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  const rgb = [match[1], match[2], match[3]].map((channel) => byte(Number(channel))).join('');
  const alpha = match[4] === undefined ? '' : byte(Number(match[4]) * 255);
  return `#${rgb}${alpha}`;
}

/** What the editor shows for a role: its color, and the role it copies if it is an alias. */
export type RoleColor = { css?: string; hex?: string; alias?: string };

export function roleColor(theme: LibraryTheme, scheme: ColorScheme, role: string): RoleColor {
  const token = theme.definition.schemes[scheme]?.color[role];
  if (!token) return {};
  const css = resolveLibraryTheme(theme, scheme)?.colors[role];
  const alias = typeof token.$value === 'string' ? ALIAS.exec(token.$value)?.[1] : undefined;
  const hex = cssToHex(css);
  return { ...(css ? { css } : {}), ...(hex ? { hex } : {}), ...(alias ? { alias } : {}) };
}

/**
 * The theme with one role set to an sRGB color in one scheme. Every other
 * token stays as it is. Undefined if the color, the role or the scheme is not usable.
 */
export function setRoleColor(
  theme: LibraryTheme,
  scheme: ColorScheme,
  role: string,
  color: string,
): LibraryTheme | undefined {
  // A fully opaque color needs no alpha part.
  const hex = expandHex(color)?.replace(/^(#[0-9a-f]{6})ff$/, '$1');
  const tokens = theme.definition.schemes[scheme];
  if (!hex || !tokens || !ROLE_NAME.test(role)) return undefined;
  return {
    source: theme.source,
    definition: {
      ...theme.definition,
      schemes: {
        ...theme.definition.schemes,
        [scheme]: { ...tokens, color: { ...tokens.color, [role]: colorTokenFromHex(hex) } },
      },
    },
  };
}

/** The theme as Moss would read it back from storage. Undefined if Moss would drop it. */
export function checkedForSave(theme: LibraryTheme): LibraryTheme | undefined {
  return parseLibraryTheme(JSON.parse(JSON.stringify(theme)));
}

function withSchemes(theme: LibraryTheme, schemes: LibraryTheme['definition']['schemes']) {
  return { source: theme.source, definition: { ...theme.definition, schemes } };
}

/**
 * The theme with a scheme it lacked, in the Moss default colors of that
 * scheme. A copy of the theme's other scheme would put dark text on a dark
 * background, so the default is the usable start.
 */
export function addScheme(theme: LibraryTheme, scheme: ColorScheme): LibraryTheme {
  if (theme.definition.schemes[scheme]) return theme;
  const start = defaultTheme().definition.schemes[scheme];
  return withSchemes(theme, {
    ...theme.definition.schemes,
    [scheme]: JSON.parse(JSON.stringify(start)),
  });
}

/** The theme without one of its two schemes. A theme keeps its last scheme. */
export function removeScheme(theme: LibraryTheme, scheme: ColorScheme): LibraryTheme {
  const { [scheme]: removed, ...rest } = theme.definition.schemes;
  return removed && Object.keys(rest).length > 0 ? withSchemes(theme, rest) : theme;
}

/** The theme without its own color for a role in one scheme. Moss then derives that color. */
export function clearRole(theme: LibraryTheme, scheme: ColorScheme, role: string): LibraryTheme {
  const tokens = theme.definition.schemes[scheme];
  if (!tokens || !(role in tokens.color)) return theme;
  const { [role]: _cleared, ...color } = tokens.color;
  return withSchemes(theme, { ...theme.definition.schemes, [scheme]: { ...tokens, color } });
}

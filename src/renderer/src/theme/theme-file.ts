import {
  colorTokenFromHex,
  dtcgColorToCss,
  THEME_COLOR_ROLES,
  THEME_VOCABULARY_VERSION,
  type ColorScheme,
  type DtcgColor,
  type DtcgColorToken,
} from '@theweave/api';
import { MOSS_ROLES } from './moss-roles.js';
import { newThemeId, USER_THEME_SOURCE } from './theme-authoring.js';
import { expandHex } from './theme-edit.js';
import {
  defaultTheme,
  parseLibraryTheme,
  resolveLibraryTheme,
  themeSchemes,
  type LibraryTheme,
} from './theme-library.js';

/** The media type that the Design Tokens format registers for its files. */
export const TOKENS_MEDIA_TYPE = 'application/design-tokens+json';

/** A token file of another tool holds tokens that Moss does not use, so the limit is above a theme's. */
export const MAX_IMPORT_BYTES = 1_000_000;

/** Where a token file says which theme and scheme it came from. */
const EXTENSION = 'social.theweave.theme';

const MAX_NAME_LENGTH = 80;
const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];

/** A file that Moss offers for download. */
export type ThemeFile = { name: string; mediaType: string; text: string };

export type ImportError =
  /** The file is over `MAX_IMPORT_BYTES`. */
  | 'too-large'
  | 'not-json'
  /** A Moss theme file that Moss cannot use. */
  | 'not-a-theme'
  /** A token file with no color for any role. */
  | 'no-roles'
  /** A token file that does not say which scheme it is. The caller asks the user and imports again. */
  | 'no-scheme';

export type ImportResult =
  | {
      ok: true;
      theme: LibraryTheme;
      /** The scheme that a token file went into. Absent for a Moss theme file. */
      scheme?: ColorScheme;
      /** The roles that the file gave a color. */
      found: string[];
      /** The roles that took the Moss default color because the file lacked them. */
      filled: string[];
    }
  | { ok: false; error: ImportError };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const own = (object: Json, key: string): unknown =>
  Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
const failed = (error: ImportError): ImportResult => ({ ok: false, error });

function fileSlug(theme: LibraryTheme): string {
  // The id of a user-made theme ends in a random part that means nothing to a person.
  return newThemeId(theme.definition.name, () => '').replace(/-$/, '');
}

/** The whole theme in the form that a curation file holds. */
export function exportMossTheme(theme: LibraryTheme): ThemeFile {
  return {
    name: `${fileSlug(theme)}.moss-theme.json`,
    mediaType: 'application/json',
    text: `${JSON.stringify(theme.definition, null, 2)}\n`,
  };
}

/** One scheme of the theme as a Design Tokens file, for a color tool. */
export function exportTokens(theme: LibraryTheme, scheme: ColorScheme): ThemeFile {
  const { id, name, vocabulary, schemes } = theme.definition;
  const file = {
    $extensions: { [EXTENSION]: { id, name, vocabulary, scheme } },
    color: { $type: 'color', ...(schemes[scheme]?.color ?? {}) },
  };
  return {
    name: `${fileSlug(theme)}.${scheme}.tokens.json`,
    mediaType: TOKENS_MEDIA_TYPE,
    text: `${JSON.stringify(file, null, 2)}\n`,
  };
}

function parseObject(text: string): Json | ImportError {
  if (text.length > MAX_IMPORT_BYTES) return 'too-large';
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : 'not-json';
  } catch {
    return 'not-json';
  }
}

/**
 * A color of a file as a token that Moss stores. The token is built from
 * checked numbers and fixed names, so no text of the file reaches CSS.
 */
function colorToken(value: unknown): DtcgColorToken | undefined {
  if (typeof value === 'string') {
    const hex = expandHex(value);
    return hex ? colorTokenFromHex(hex) : undefined;
  }
  if (!isObject(value)) return undefined;
  const color = value as DtcgColor;
  const css = dtcgColorToCss(color);
  if (!css) return undefined;
  // A color that only its hex fallback can draw is stored as that hex color.
  if (css.startsWith('#')) return colorToken(css);
  const hex = typeof color.hex === 'string' ? expandHex(color.hex) : undefined;
  return {
    $type: 'color',
    $value: {
      colorSpace: color.colorSpace,
      components: [...color.components],
      ...(color.alpha === undefined ? {} : { alpha: color.alpha }),
      ...(hex ? { hex } : {}),
    },
  };
}

const ALIAS = /^\{([^{}]+)\}$/;

/** The role tokens of a token file. Roles sit in the `color` group, else at the root. */
function roleTokens(file: Json): Record<string, DtcgColorToken> {
  const group = own(file, 'color');
  const inGroup = isObject(group) && own(group, '$value') === undefined;
  const roles: Json = inGroup ? group : file;
  const rolePath = (role: string) => (inGroup ? `color.${role}` : role);

  const tokenAt = (path: string): unknown =>
    path.split('.').reduce<unknown>((at, part) => (isObject(at) ? own(at, part) : undefined), file);

  /** The color at a path, after its aliases. `seen` stops a cycle. */
  const colorAt = (path: string, seen: string[]): DtcgColorToken | undefined => {
    if (seen.includes(path)) return undefined;
    const token = tokenAt(path);
    const value = isObject(token) ? own(token, '$value') : undefined;
    const alias = typeof value === 'string' ? ALIAS.exec(value)?.[1] : undefined;
    return alias ? colorAt(alias, [...seen, path]) : colorToken(value);
  };

  const result: Record<string, DtcgColorToken> = {};
  for (const role of MOSS_ROLES) {
    const color = colorAt(rolePath(role), []);
    if (!color) continue;
    const token = own(roles, role);
    const value = isObject(token) ? own(token, '$value') : undefined;
    const alias = typeof value === 'string' ? ALIAS.exec(value)?.[1] : undefined;
    // An alias from one role to another stays an alias, so the two keep moving together.
    const target = MOSS_ROLES.find((other) => other !== role && rolePath(other) === alias);
    result[role] = target ? { $value: `{color.${target}}` } : color;
  }
  return result;
}

function nameFromFile(fileName: string): string {
  const base = fileName
    .replace(/^.*[\\/]/, '')
    .replace(/(\.(light|dark|tokens|moss-theme|json))+$/i, '');
  return base.trim() || 'Theme';
}

function schemeFromFile(file: Json, fileName: string): ColorScheme | undefined {
  const extensions = own(file, '$extensions');
  const extension = isObject(extensions) ? own(extensions, EXTENSION) : undefined;
  const named = isObject(extension) ? own(extension, 'scheme') : undefined;
  return (
    SCHEMES.find((scheme) => scheme === named) ??
    SCHEMES.find((scheme) => fileName.toLowerCase().includes(`.${scheme}.`))
  );
}

function nameFromTokens(file: Json): string | undefined {
  const extensions = own(file, '$extensions');
  const extension = isObject(extensions) ? own(extensions, EXTENSION) : undefined;
  const name = isObject(extension) ? own(extension, 'name') : undefined;
  return typeof name === 'string' && name.trim() ? name : undefined;
}

function importMossTheme(file: Json, fileName: string, random?: () => string): ImportResult {
  const name = (typeof file.name === 'string' && file.name.trim()) || nameFromFile(fileName);
  const cut = name.slice(0, MAX_NAME_LENGTH);
  const theme = parseLibraryTheme({
    source: USER_THEME_SOURCE,
    definition: { ...file, id: newThemeId(cut, random), name: cut },
  });
  if (!theme) return failed('not-a-theme');
  const found = new Set<string>();
  for (const scheme of themeSchemes(theme.definition)) {
    for (const role of Object.keys(resolveLibraryTheme(theme, scheme)?.colors ?? {})) {
      found.add(role);
    }
  }
  return { ok: true, theme, found: [...found], filled: [] };
}

/**
 * A new theme of the user from the text of a file: a Moss theme file, or a
 * Design Tokens file of one scheme. `scheme` is the user's answer for a token
 * file that does not name its scheme.
 */
export function importThemeFile(
  text: string,
  fileName: string,
  scheme?: ColorScheme,
  random?: () => string,
): ImportResult {
  const file = parseObject(text);
  if (typeof file === 'string') return failed(file);
  if (own(file, 'schemes') !== undefined) return importMossTheme(file, fileName, random);

  const tokens = roleTokens(file);
  const found = Object.keys(tokens);
  if (found.length === 0) return failed('no-roles');
  const target = schemeFromFile(file, fileName) ?? scheme;
  if (!target) return failed('no-scheme');

  const defaults = defaultTheme().definition.schemes[target]?.color ?? {};
  const filled = THEME_COLOR_ROLES.filter((role) => !(role in tokens) && role in defaults);
  const color = { ...tokens };
  for (const role of filled) color[role] = JSON.parse(JSON.stringify(defaults[role]));

  const name = (nameFromTokens(file) ?? nameFromFile(fileName)).trim().slice(0, MAX_NAME_LENGTH);
  const theme = parseLibraryTheme({
    source: USER_THEME_SOURCE,
    definition: {
      id: newThemeId(name, random),
      name,
      vocabulary: THEME_VOCABULARY_VERSION,
      schemes: { [target]: { color } },
    },
  });
  return theme ? { ok: true, theme, scheme: target, found, filled } : failed('not-a-theme');
}

/**
 * The theme with the role colors of a Design Tokens file in one scheme. A
 * role that the file lacks keeps its color.
 */
export function importTokensInto(
  theme: LibraryTheme,
  scheme: ColorScheme,
  text: string,
): ImportResult {
  const file = parseObject(text);
  if (typeof file === 'string') return failed(file);
  const tokens = own(file, 'schemes') === undefined ? roleTokens(file) : {};
  const found = Object.keys(tokens);
  if (found.length === 0) return failed('no-roles');
  const current = theme.definition.schemes[scheme];
  const changed = parseLibraryTheme({
    source: theme.source,
    definition: {
      ...theme.definition,
      schemes: {
        ...theme.definition.schemes,
        [scheme]: { ...current, color: { ...current?.color, ...tokens } },
      },
    },
  });
  return changed ? { ok: true, theme: changed, scheme, found, filled: [] } : failed('not-a-theme');
}

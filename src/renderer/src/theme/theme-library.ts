import {
  resolveTheme,
  type ColorScheme,
  type ResolvedTheme,
  type ThemeDefinition,
} from '@theweave/api';
import { MOSS_DEFAULT_THEME, SAMPLE_THEME_DEFINITIONS } from './builtin-themes.js';

/** Where the themes that Moss carries itself come from, in place of a curation URL. */
export const BUILTIN_THEME_SOURCE = 'moss:builtin';
export const DEFAULT_THEME_ID = 'moss-default';

/** A theme and the curation file (or Moss itself) that offers it. */
export type LibraryTheme = { source: string; definition: ThemeDefinition };

/** A theme is stored in the browser and in group data, so its size has a limit. */
export const MAX_THEME_BYTES = 64_000;

const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];

export function themeKey(theme: LibraryTheme): string {
  return `${theme.source}#${theme.definition.id}`;
}

export function themeSchemes(definition: ThemeDefinition): ColorScheme[] {
  return SCHEMES.filter((scheme) => !!definition.schemes?.[scheme]);
}

/**
 * Checks data from a curation file, a group or storage. Gives the theme if it
 * has the required fields and at least one scheme with a usable color.
 */
export function parseThemeDefinition(value: unknown): ThemeDefinition | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as ThemeDefinition;
  const { id, name, vocabulary, schemes } = candidate;
  if (typeof id !== 'string' || !/^\S{1,64}$/.test(id)) return undefined;
  if (typeof name !== 'string' || name.trim() === '' || name.length > 80) return undefined;
  if (typeof vocabulary !== 'number') return undefined;
  if (!schemes || typeof schemes !== 'object') return undefined;
  if (candidate.description !== undefined && typeof candidate.description !== 'string') {
    return undefined;
  }
  if (JSON.stringify(candidate).length > MAX_THEME_BYTES) return undefined;
  const usable = SCHEMES.some((scheme) => {
    const colors = resolveTheme('', candidate, scheme).theme?.colors;
    return !!colors && Object.keys(colors).length > 0;
  });
  return usable ? candidate : undefined;
}

export function parseLibraryTheme(value: unknown): LibraryTheme | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { source, definition } = value as LibraryTheme;
  const parsed = parseThemeDefinition(definition);
  return typeof source === 'string' && source !== '' && parsed
    ? { source, definition: parsed }
    : undefined;
}

/** The valid themes of one curation file. `curation` is the parsed file. */
export function themesFromCuration(source: string, curation: unknown): LibraryTheme[] {
  const themes = (curation as { themes?: unknown } | null)?.themes;
  if (!Array.isArray(themes)) return [];
  const seen = new Set<string>();
  const result: LibraryTheme[] = [];
  for (const entry of themes) {
    const definition = parseThemeDefinition(entry);
    if (!definition || seen.has(definition.id)) continue;
    seen.add(definition.id);
    result.push({ source, definition });
  }
  return result;
}

const builtin = (definition: ThemeDefinition): LibraryTheme => ({
  source: BUILTIN_THEME_SOURCE,
  definition,
});

/** The Moss default theme. It is always one of the user's themes. */
export function defaultTheme(): LibraryTheme {
  return builtin(MOSS_DEFAULT_THEME);
}

/** The themes that the Library offers with no network. */
export function sampleThemes(): LibraryTheme[] {
  return SAMPLE_THEME_DEFINITIONS.map(builtin);
}

/** Every theme that Moss carries itself. */
export function builtinThemes(): LibraryTheme[] {
  return [defaultTheme(), ...sampleThemes()];
}

export function isDefaultTheme(theme: LibraryTheme | undefined): boolean {
  return !theme || themeKey(theme) === themeKey(defaultTheme());
}

/**
 * The themes that the Library offers: the samples Moss carries, then the ones
 * of each curation file that can be read. A file that fails costs only its
 * own themes. The Moss default is not among them, because every user has it.
 */
export async function fetchLibraryThemes(
  curationUrls: string[],
  fetchJson: (url: string) => Promise<unknown>,
): Promise<LibraryTheme[]> {
  const fetched = await Promise.all(
    curationUrls.map(async (url) => {
      try {
        return themesFromCuration(url, await fetchJson(url));
      } catch (e) {
        console.warn('Failed to read the themes of curation file', url, ':', e);
        return [];
      }
    }),
  );
  return [...sampleThemes(), ...fetched.flat()];
}

/** The theme's colors in one scheme. Undefined if the theme lacks that scheme. */
export function resolveLibraryTheme(
  theme: LibraryTheme,
  scheme: ColorScheme,
): ResolvedTheme | undefined {
  if (!theme.definition.schemes?.[scheme]) return undefined;
  return resolveTheme(theme.source, theme.definition, scheme).theme;
}

/**
 * The theme that is drawn in a scheme: the first of the candidates that has
 * the scheme, else the Moss default. Candidates go from most to least specific,
 * for example the group's theme before the user's own.
 */
export function effectiveTheme(
  candidates: (LibraryTheme | undefined)[],
  scheme: ColorScheme,
): { theme: LibraryTheme; resolved: ResolvedTheme } {
  for (const theme of [...candidates, defaultTheme()]) {
    const resolved = theme && resolveLibraryTheme(theme, scheme);
    if (theme && resolved) return { theme, resolved };
  }
  throw new Error('The default theme lacks a color scheme.');
}

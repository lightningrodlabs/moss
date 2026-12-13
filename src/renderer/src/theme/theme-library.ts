import {
  resolveTheme,
  type ColorScheme,
  type ResolvedTheme,
  type ThemeDefinition,
} from '@theweave/api';
import { MOSS_DEFAULT_THEME } from './builtin-themes.js';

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

/**
 * What makes two copies the same theme for the user, wherever each is stored:
 * the id and the colors. A copy whose name or description was reworded is
 * still the same theme, and a clone has another id.
 */
export function themeIdentity(theme: LibraryTheme): string {
  return `${theme.definition.id}#${JSON.stringify(theme.definition.schemes)}`;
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

/** A source is a URL or a short name. The limit keeps a made-up one from growing without end. */
const MAX_SOURCE_LENGTH = 200;

export function parseLibraryTheme(value: unknown): LibraryTheme | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { source, definition } = value as LibraryTheme;
  const parsed = parseThemeDefinition(definition);
  return typeof source === 'string' && source !== '' && source.length <= MAX_SOURCE_LENGTH && parsed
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

/** The Moss default theme. It is always one of the user's themes. */
export function defaultTheme(): LibraryTheme {
  return { source: BUILTIN_THEME_SOURCE, definition: MOSS_DEFAULT_THEME };
}

export function isDefaultTheme(theme: LibraryTheme | undefined): boolean {
  return !theme || themeKey(theme) === themeKey(defaultTheme());
}

/** Who published a curation file, as shown on its themes. */
export type ThemeCurator = { name: string; website?: string };

/**
 * The curator of a curation file, checked like every other part of the file.
 * The website is kept only if it is a web address, because it becomes a link.
 */
export function curatorOfCuration(curation: unknown): ThemeCurator | undefined {
  const curator = (curation as { curator?: { name?: unknown; contact?: { website?: unknown } } })
    ?.curator;
  const name = curator?.name;
  if (typeof name !== 'string' || name.trim() === '' || name.length > 100) return undefined;
  const website = curator?.contact?.website;
  let link: string | undefined;
  if (typeof website === 'string' && website.length <= 500) {
    try {
      const url = new URL(website);
      if (url.protocol === 'https:' || url.protocol === 'http:') link = url.href;
    } catch {
      // Not an address: the curator shows without a link.
    }
  }
  return { name: name.trim(), ...(link ? { website: link } : {}) };
}

/** The themes that the Library offers, and the curator of each source that named one. */
export type LibraryOffer = { themes: LibraryTheme[]; curators: Record<string, ThemeCurator> };

/**
 * The themes that the Library offers: the ones of each curation file that can
 * be read. A file that fails costs only its own themes. The Moss default is
 * not among them, because every user has it.
 */
export async function fetchLibraryThemes(
  curationUrls: string[],
  fetchJson: (url: string) => Promise<unknown>,
): Promise<LibraryOffer> {
  const offer: LibraryOffer = { themes: [], curators: {} };
  const fetched = await Promise.all(
    curationUrls.map(async (url) => {
      try {
        const curation = await fetchJson(url);
        return {
          url,
          themes: themesFromCuration(url, curation),
          curator: curatorOfCuration(curation),
        };
      } catch (e) {
        console.warn('Failed to read the themes of curation file', url, ':', e);
        return undefined;
      }
    }),
  );
  for (const file of fetched) {
    if (!file) continue;
    offer.themes.push(...file.themes);
    if (file.curator) offer.curators[file.url] = file.curator;
  }
  return offer;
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

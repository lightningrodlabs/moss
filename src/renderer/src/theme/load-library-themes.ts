import type { MossStore } from '../moss-store.js';
import { activeToolCurationConfigs } from '../tool-library/fetch-unified-tools.js';
import { toolLibraryFetch } from '../tool-library/library-fetch.js';
import { fetchLibraryThemes, themeKey, type LibraryTheme } from './theme-library.js';

/**
 * The themes that the Library offers: the samples Moss carries and those of
 * the curation files that Moss reads Tools from.
 */
export async function loadLibraryThemes(mossStore: MossStore): Promise<LibraryTheme[]> {
  const urls = activeToolCurationConfigs(mossStore).map((config) => config.url);
  return fetchLibraryThemes(urls, async (url) =>
    (await toolLibraryFetch.fetch(url, { cache: 'no-cache' })).json(),
  );
}

/** The list with `current` on it. A theme in use stays selectable after it left the list. */
export function withTheme(themes: LibraryTheme[], current?: LibraryTheme): LibraryTheme[] {
  if (!current || themes.some((theme) => themeKey(theme) === themeKey(current))) return themes;
  return [...themes, current];
}

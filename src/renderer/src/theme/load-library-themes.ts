import type { MossStore } from '../moss-store.js';
import { activeToolCurationConfigs } from '../tool-library/fetch-unified-tools.js';
import { toolLibraryFetch } from '../tool-library/library-fetch.js';
import { fetchLibraryThemes, themeKey, type LibraryTheme } from './theme-library.js';

/**
 * The themes the user can pick from: the built-in ones and those of the
 * curation files that Moss reads Tools from. `current` is a theme in use; it
 * stays on offer when its curation file no longer lists it.
 */
export async function loadLibraryThemes(
  mossStore: MossStore,
  current?: LibraryTheme,
): Promise<LibraryTheme[]> {
  const urls = activeToolCurationConfigs(mossStore).map((config) => config.url);
  const themes = await fetchLibraryThemes(urls, async (url) =>
    (await toolLibraryFetch.fetch(url, { cache: 'no-cache' })).json(),
  );
  return withTheme(themes, current);
}

export function withTheme(themes: LibraryTheme[], current?: LibraryTheme): LibraryTheme[] {
  if (!current || themes.some((theme) => themeKey(theme) === themeKey(current))) return themes;
  return [...themes, current];
}

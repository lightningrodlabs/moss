import { AppClient } from '@holochain/client';
import type { WeaveServices } from './api.js';
import type { AppletHash, AssetInfo, WAL } from './types.js';

/**
 * The part of an item's text that matched a search, with the text around it.
 * Moss shows `before`, `match` and `after` on one line and highlights `match`.
 */
export interface SearchSnippet {
  before: string;
  match: string;
  after: string;
}

/**
 * One search result of a Tool, with everything Moss needs to show it.
 */
export interface SearchHit {
  wal: WAL;
  /** Name and icon of the item. Moss shows them without a second request to the Tool. */
  assetInfo: AssetInfo;
  /** Where the search text matched, if it matched in the content and not only in the name. */
  snippet?: SearchSnippet;
  /** A short label for where the match is, for example 'Comment' or 'Page 3'. */
  context?: string;
}

export interface SearchOptions {
  /** The largest number of hits Moss will show for this Tool. Return the best hits first. */
  limit: number;
}

export type SearchAssetsFn = (
  appletClient: AppClient,
  appletHash: AppletHash,
  weaveServices: WeaveServices,
  searchFilter: string,
  options: SearchOptions,
) => Promise<Array<SearchHit>>;

/**
 * A search request from Moss to a Tool's iframe. Used by Moss's iframe script, not by Tool
 * authors.
 * @internal
 */
export type SearchAssetsMessage = { type: 'search-assets'; filter: string; limit: number };

/**
 * A search result as it travels from a Tool's iframe to Moss. A Tool that only implements
 * `search` gives no asset info. Used by Moss's iframe script, not by Tool authors.
 * @internal
 */
export type ToolSearchEntry = Omit<SearchHit, 'assetInfo'> & { assetInfo?: AssetInfo };

/**
 * Runs a search request from Moss against the search functions a Tool registered. Used by
 * Moss's iframe script, not by Tool authors.
 * @internal
 */
export async function handleSearchAssetsMessage(
  services: {
    search: (
      appletClient: AppClient,
      appletHash: AppletHash,
      weaveServices: WeaveServices,
      searchFilter: string,
    ) => Promise<Array<WAL>>;
    searchAssets?: SearchAssetsFn;
  },
  appletClient: AppClient,
  appletHash: AppletHash,
  weaveServices: WeaveServices,
  message: SearchAssetsMessage,
): Promise<Array<ToolSearchEntry>> {
  if (services.searchAssets) {
    const hits = await services.searchAssets(
      appletClient,
      appletHash,
      weaveServices,
      message.filter,
      { limit: message.limit },
    );
    return hits.slice(0, message.limit);
  }
  const wals = await services.search(appletClient, appletHash, weaveServices, message.filter);
  return wals.slice(0, message.limit).map((wal) => ({ wal }));
}

/**
 * Finds the first place where `searchFilter` occurs in `text`, ignoring case, and returns it
 * as a snippet with at most `radius` characters of text on each side. Returns undefined if
 * `searchFilter` does not occur in `text`.
 */
export function snippetAround(
  text: string,
  searchFilter: string,
  radius = 40,
): SearchSnippet | undefined {
  if (searchFilter.length === 0) return undefined;
  const escaped = searchFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = new RegExp(escaped, 'i').exec(text);
  if (!found) return undefined;
  const start = found.index;
  const end = start + found[0].length;
  return {
    before: text.slice(Math.max(0, start - radius), start),
    match: found[0],
    after: text.slice(end, end + radius),
  };
}

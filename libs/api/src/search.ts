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
 * One place in an item where the search text matched.
 */
export interface SearchMatch {
  snippet: SearchSnippet;
  /** A short label for where the match is, for example 'Comment' or 'Page 3'. */
  label?: string;
  /**
   * When the matched part was written, in milliseconds since the Unix epoch, for example the
   * time of a chat message. Moss ranks a hit by its newest match. A Holochain action timestamp
   * counts microseconds, so divide it by 1000.
   */
  timestamp?: number;
  /**
   * What the Tool needs to show this match when Moss opens the item, for example a text
   * offset. Moss opens the item with this value as the context of the WAL. Moss does not put
   * it into the WAL that the user copies to the pocket, so the pocket holds the item itself.
   */
  openContext?: unknown;
}

/**
 * One item that a search found, with everything Moss needs to show it. Return one hit per
 * item, with the item's own WAL, and put the places where the text matched into `matches`.
 */
export interface SearchHit {
  wal: WAL;
  /** Name and icon of the item. Moss shows them without a second request to the Tool. */
  assetInfo: AssetInfo;
  /**
   * The places where the search text matched in the item's content, best first. At most
   * `options.maxMatchesPerHit` of them. Leave it out when the match is only in the name.
   * Moss decides how many of them it shows and how.
   */
  matches?: SearchMatch[];
  /** How many matches the item has in total, if that is more than `matches` holds. */
  matchCount?: number;
  /**
   * When the item last changed, in milliseconds since the Unix epoch. Moss shows the hits of
   * all Tools in one list with the most recent first, and puts hits without a time last. A
   * Holochain action timestamp counts microseconds, so divide it by 1000.
   */
  lastModified?: number;
}

export interface SearchOptions {
  /**
   * The largest number of hits Moss will show for this Tool. If more items match, return the
   * most recent ones, most recent first.
   */
  limit: number;
  /** The largest number of matches Moss keeps for one hit. */
  maxMatchesPerHit: number;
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
export type SearchAssetsMessage = {
  type: 'search-assets';
  filter: string;
  limit: number;
  maxMatchesPerHit: number;
};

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
      { limit: message.limit, maxMatchesPerHit: message.maxMatchesPerHit },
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

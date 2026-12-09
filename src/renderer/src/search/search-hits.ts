import { encodeHashToBase64 } from '@holochain/client';
import { AppletHash, AssetInfo, SearchSnippet, stringifyWal, WAL } from '@theweave/api';

/** The largest number of hits Moss asks one Tool for and shows from it. */
export const SEARCH_HIT_LIMIT = 50;

/**
 * The longest text Moss keeps before and after a snippet's match. The text before the match is
 * short so that the match stays visible on the one line a result has for its snippet.
 */
export const SNIPPET_BEFORE_MAX = 30;
export const SNIPPET_AFTER_MAX = 80;
const SNIPPET_MATCH_MAX = 120;
const CONTEXT_MAX = 80;

/**
 * One search result as Moss holds it. `assetInfo` is absent when the Tool only implements
 * `search`, or when the hit comes from the cache. Moss then asks the Tool for it.
 */
export interface MossSearchHit {
  appletHash: AppletHash;
  wal: WAL;
  assetInfo?: AssetInfo;
  snippet?: SearchSnippet;
  context?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asWal(value: unknown): WAL | undefined {
  if (!isRecord(value) || !Array.isArray(value.hrl) || value.hrl.length !== 2) return undefined;
  const [dnaHash, hash] = value.hrl as unknown[];
  if (!(dnaHash instanceof Uint8Array) || !(hash instanceof Uint8Array)) return undefined;
  return 'context' in value
    ? { hrl: [dnaHash, hash], context: value.context }
    : { hrl: [dnaHash, hash] };
}

function asAssetInfo(value: unknown): AssetInfo | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.name !== 'string' || typeof value.icon_src !== 'string') return undefined;
  return { name: value.name, icon_src: value.icon_src };
}

function asSnippet(value: unknown): SearchSnippet | undefined {
  if (!isRecord(value)) return undefined;
  const { before, match, after } = value;
  if (typeof before !== 'string' || typeof match !== 'string' || typeof after !== 'string') {
    return undefined;
  }
  return {
    before: before.length > SNIPPET_BEFORE_MAX ? `…${before.slice(-SNIPPET_BEFORE_MAX)}` : before,
    match: match.slice(0, SNIPPET_MATCH_MAX),
    after: after.slice(0, SNIPPET_AFTER_MAX),
  };
}

/**
 * Turns what a Tool returned for a search into hits that are safe to store and show: at most
 * `limit` of them, each with a well-formed WAL, and with text of bounded length.
 */
export function sanitizeSearchEntries(
  raw: unknown,
  appletHash: AppletHash,
  limit: number,
): MossSearchHit[] {
  if (!Array.isArray(raw)) return [];
  const hits: MossSearchHit[] = [];
  for (const entry of raw as unknown[]) {
    if (hits.length >= limit) break;
    if (!isRecord(entry)) continue;
    const wal = asWal(entry.wal);
    if (!wal) continue;
    const hit: MossSearchHit = { appletHash, wal };
    const assetInfo = asAssetInfo(entry.assetInfo);
    if (assetInfo) hit.assetInfo = assetInfo;
    const snippet = asSnippet(entry.snippet);
    if (snippet) hit.snippet = snippet;
    if (typeof entry.context === 'string') hit.context = entry.context.slice(0, CONTEXT_MAX);
    hits.push(hit);
  }
  return hits;
}

/**
 * Puts the hits of one Tool into a result list. Hits that the list already holds for that
 * Tool are replaced, so a fresh answer takes the place of a cached one. The list keeps one
 * hit per WAL.
 */
export function mergeSearchHits(
  existing: MossSearchHit[],
  appletHash: AppletHash,
  incoming: MossSearchHit[],
): MossSearchHit[] {
  const appletId = encodeHashToBase64(appletHash);
  const merged: MossSearchHit[] = [];
  const seen = new Set<string>();
  const fromOtherTools = existing.filter((hit) => encodeHashToBase64(hit.appletHash) !== appletId);
  for (const hit of [...fromOtherTools, ...incoming]) {
    const key = stringifyWal(hit.wal);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(hit);
  }
  return merged;
}

/** The form in which hits go to the cache. Icons can be large, and asset info has its own cache. */
export function withoutAssetInfo(hits: MossSearchHit[]): MossSearchHit[] {
  return hits.map(({ assetInfo: _assetInfo, ...rest }) => rest);
}

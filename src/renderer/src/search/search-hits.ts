import { encodeHashToBase64 } from '@holochain/client';
import { AppletHash, AssetInfo, SearchSnippet, stringifyWal, WAL } from '@theweave/api';

/** One match of a hit as Moss holds it. */
export interface MossSearchMatch {
  snippet: SearchSnippet;
  label?: string;
  openContext?: unknown;
  /** When the matched part was written, in milliseconds since the Unix epoch. */
  timestamp?: number;
}

/** The largest number of hits Moss asks one Tool for and shows from it. */
export const SEARCH_HIT_LIMIT = 50;

/** The largest number of matches Moss asks for and keeps for one hit. */
export const SEARCH_MATCH_LIMIT = 5;

/**
 * The longest text Moss keeps before and after a snippet's match. The text before the match is
 * short so that the match stays visible on the one line a result has for its snippet.
 */
export const SNIPPET_BEFORE_MAX = 30;
export const SNIPPET_AFTER_MAX = 80;
const SNIPPET_MATCH_MAX = 120;
const LABEL_MAX = 80;

/**
 * One search result as Moss holds it. `assetInfo` is absent when the Tool only implements
 * `search`, or when the hit comes from the cache. Moss then asks the Tool for it.
 */
export interface MossSearchHit {
  appletHash: AppletHash;
  wal: WAL;
  assetInfo?: AssetInfo;
  matches?: MossSearchMatch[];
  /** The number of matches in the item. Never less than the number of `matches`. */
  matchCount?: number;
  /** When the item last changed, in milliseconds since the Unix epoch. */
  lastModified?: number;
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

/**
 * A time that a Tool gave, in milliseconds since the Unix epoch. A time after `now` becomes
 * `now`, so that a wrong clock cannot hold a hit at the top of the list.
 */
function asTime(value: unknown, now: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.min(value, now);
}

/** Keeps the end of the text before a match, marked with one ellipsis when text is left out. */
function clipBefore(before: string): string {
  const text = before.replace(/^(…|\.{3})\s*/, '');
  const marked = text.length !== before.length;
  if (text.length > SNIPPET_BEFORE_MAX) return `…${text.slice(-SNIPPET_BEFORE_MAX)}`;
  return marked ? `…${text}` : text;
}

function asMatches(value: unknown, limit: number, now: number): MossSearchMatch[] {
  if (!Array.isArray(value)) return [];
  const matches: MossSearchMatch[] = [];
  for (const entry of value as unknown[]) {
    if (matches.length >= limit) break;
    if (!isRecord(entry)) continue;
    const snippet = asSnippet(entry.snippet);
    if (!snippet) continue;
    const match: MossSearchMatch = { snippet };
    if (typeof entry.label === 'string') match.label = entry.label.slice(0, LABEL_MAX);
    if (entry.openContext !== undefined) match.openContext = entry.openContext;
    const timestamp = asTime(entry.timestamp, now);
    if (timestamp !== undefined) match.timestamp = timestamp;
    matches.push(match);
  }
  return matches;
}

function asSnippet(value: unknown): SearchSnippet | undefined {
  if (!isRecord(value)) return undefined;
  const { before, match, after } = value;
  if (typeof before !== 'string' || typeof match !== 'string' || typeof after !== 'string') {
    return undefined;
  }
  return {
    before: clipBefore(before),
    match: match.slice(0, SNIPPET_MATCH_MAX),
    after: after.slice(0, SNIPPET_AFTER_MAX),
  };
}

/**
 * Turns what a Tool returned for a search into hits that are safe to store and show: at most
 * `limit` of them, each with a well-formed WAL, at most `matchLimit` matches, text of
 * bounded length, and no time after `now`.
 */
export function sanitizeSearchEntries(
  raw: unknown,
  appletHash: AppletHash,
  limit: number,
  matchLimit: number,
  now: number = Date.now(),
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
    const matches = asMatches(entry.matches, matchLimit, now);
    if (matches.length > 0) {
      hit.matches = matches;
      const reported = Number.isInteger(entry.matchCount) ? (entry.matchCount as number) : 0;
      hit.matchCount = Math.max(reported, matches.length);
    }
    const lastModified = asTime(entry.lastModified, now);
    if (lastModified !== undefined) hit.lastModified = lastModified;
    hits.push(hit);
  }
  return hits;
}

/** The time a hit is ranked by: the newest of the item's own time and the times of its matches. */
function rankTime(hit: MossSearchHit): number | undefined {
  let newest = hit.lastModified;
  for (const match of hit.matches ?? []) {
    if (match.timestamp !== undefined && (newest === undefined || match.timestamp > newest)) {
      newest = match.timestamp;
    }
  }
  return newest;
}

/**
 * The order in which Moss shows the hits of all Tools: the most recent first, then the hits
 * that have no time. Hits that rank the same keep the order they have in `hits`.
 */
export function rankSearchHits(hits: MossSearchHit[]): MossSearchHit[] {
  return hits
    .map((hit) => ({ hit, time: rankTime(hit) ?? -Infinity }))
    .sort((a, b) => (a.time === b.time ? 0 : b.time - a.time))
    .map(({ hit }) => hit);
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

/**
 * The WAL to open when the user selects a hit: the item's WAL, with the context that takes
 * the Tool to the first match when the Tool gave one. The hit's own WAL stays the identity of
 * the item, for example in the pocket.
 */
export function walToOpen(hit: MossSearchHit): WAL {
  const openContext = hit.matches?.[0]?.openContext;
  return openContext === undefined ? hit.wal : { hrl: hit.wal.hrl, context: openContext };
}

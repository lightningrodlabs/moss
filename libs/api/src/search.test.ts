import { AppClient } from '@holochain/client';
import { describe, expect, it, vi } from 'vitest';
import { handleSearchAssetsMessage, SearchHit, snippetAround } from './search.js';
import type { WeaveServices } from './api.js';
import type { WAL } from './types.js';

const client = {} as AppClient;
const weaveServices = {} as WeaveServices;
const hash = new Uint8Array(39);
const wal = (n: number): WAL => ({ hrl: [new Uint8Array([n]), new Uint8Array([n])] });
const hit = (n: number): SearchHit => ({
  wal: wal(n),
  assetInfo: { name: `item ${n}`, icon_src: '' },
  matches: [{ snippet: { before: 'a ', match: 'b', after: ' c' }, label: 'Comment' }],
  matchCount: 3,
});

describe('handleSearchAssetsMessage', () => {
  it('calls searchAssets with the filter and limit and returns its hits', async () => {
    const searchAssets = vi.fn(async () => [hit(1)]);
    const search = vi.fn(async () => [wal(9)]);
    const result = await handleSearchAssetsMessage(
      { search, searchAssets },
      client,
      hash,
      weaveServices,
      { type: 'search-assets', filter: 'b', limit: 50, maxMatchesPerHit: 5 },
    );
    expect(searchAssets).toHaveBeenCalledWith(client, hash, weaveServices, 'b', {
      limit: 50,
      maxMatchesPerHit: 5,
    });
    expect(search).not.toHaveBeenCalled();
    expect(result).toEqual([hit(1)]);
  });

  it('cuts the hits of searchAssets to the limit', async () => {
    const result = await handleSearchAssetsMessage(
      { search: async () => [], searchAssets: async () => [hit(1), hit(2), hit(3)] },
      client,
      hash,
      weaveServices,
      { type: 'search-assets', filter: 'b', limit: 2, maxMatchesPerHit: 5 },
    );
    expect(result).toEqual([hit(1), hit(2)]);
  });

  it('falls back to search and returns its WALs without asset info', async () => {
    const search = vi.fn(async () => [wal(1), wal(2), wal(3)]);
    const result = await handleSearchAssetsMessage({ search }, client, hash, weaveServices, {
      type: 'search-assets',
      filter: 'b',
      limit: 2,
      maxMatchesPerHit: 5,
    });
    expect(search).toHaveBeenCalledWith(client, hash, weaveServices, 'b');
    expect(result).toEqual([{ wal: wal(1) }, { wal: wal(2) }]);
  });
});

describe('snippetAround', () => {
  it('returns the match with the text before and after it', () => {
    expect(snippetAround('The quick brown fox', 'quick')).toEqual({
      before: 'The ',
      match: 'quick',
      after: ' brown fox',
    });
  });

  it('ignores case and keeps the case of the text', () => {
    expect(snippetAround('The QUICK brown fox', 'quick')?.match).toBe('QUICK');
  });

  it('keeps at most `radius` characters on each side', () => {
    expect(snippetAround('0123456789match0123456789', 'match', 3)).toEqual({
      before: '789',
      match: 'match',
      after: '012',
    });
  });

  it('treats the filter as plain text', () => {
    expect(snippetAround('cost (a.b) total', 'a.b')?.match).toBe('a.b');
    expect(snippetAround('cost axb total', 'a.b')).toBeUndefined();
  });

  it('returns undefined when there is no match or the filter is empty', () => {
    expect(snippetAround('abc', 'x')).toBeUndefined();
    expect(snippetAround('abc', '')).toBeUndefined();
  });
});

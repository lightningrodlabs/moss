import { describe, expect, it } from 'vitest';
import type { WAL } from '@theweave/api';
import {
  mergeSearchHits,
  MossSearchHit,
  sanitizeSearchEntries,
  SNIPPET_AFTER_MAX,
  SNIPPET_BEFORE_MAX,
  withoutAssetInfo,
} from './search-hits';

const appletA = new Uint8Array(39).fill(1);
const appletB = new Uint8Array(39).fill(2);
const wal = (n: number): WAL => ({ hrl: [new Uint8Array([n]), new Uint8Array([n, n])] });
const hit = (applet: Uint8Array, n: number, name = `item ${n}`): MossSearchHit => ({
  appletHash: applet,
  wal: wal(n),
  assetInfo: { name, icon_src: '' },
});

describe('sanitizeSearchEntries', () => {
  it('keeps a complete hit and adds the applet hash', () => {
    const entry = {
      wal: wal(1),
      assetInfo: { name: 'Note', icon_src: 'data:x' },
      snippet: { before: 'a ', match: 'b', after: ' c' },
      context: 'Comment',
    };
    expect(sanitizeSearchEntries([entry], appletA, 50)).toEqual([
      { ...entry, appletHash: appletA },
    ]);
  });

  it('keeps an entry that only has a WAL', () => {
    expect(sanitizeSearchEntries([{ wal: wal(1) }], appletA, 50)).toEqual([
      { appletHash: appletA, wal: wal(1) },
    ]);
  });

  it('returns no hits when the tool does not return an array', () => {
    expect(sanitizeSearchEntries(undefined, appletA, 50)).toEqual([]);
    expect(sanitizeSearchEntries({ wal: wal(1) }, appletA, 50)).toEqual([]);
  });

  it('drops entries without a usable WAL', () => {
    const entries = [null, 'x', {}, { wal: { hrl: ['a', 'b'] } }, { wal: wal(2) }];
    expect(sanitizeSearchEntries(entries, appletA, 50)).toEqual([
      { appletHash: appletA, wal: wal(2) },
    ]);
  });

  it('drops asset info, snippet and context of the wrong type', () => {
    const entry = {
      wal: wal(1),
      assetInfo: { name: 5, icon_src: '' },
      snippet: { before: 'a', match: 'b' },
      context: 7,
    };
    expect(sanitizeSearchEntries([entry], appletA, 50)).toEqual([
      { appletHash: appletA, wal: wal(1) },
    ]);
  });

  it('keeps no more than `limit` hits', () => {
    const entries = [1, 2, 3].map((n) => ({ wal: wal(n) }));
    expect(sanitizeSearchEntries(entries, appletA, 2)).toHaveLength(2);
  });

  it('keeps the snippet text nearest to the match', () => {
    const long = 'x'.repeat(SNIPPET_AFTER_MAX) + 'END';
    const [result] = sanitizeSearchEntries(
      [{ wal: wal(1), snippet: { before: 'START' + long, match: 'm', after: long } }],
      appletA,
      50,
    );
    expect(result.snippet?.before).toBe(`…${'x'.repeat(SNIPPET_BEFORE_MAX - 3)}END`);
    expect(result.snippet?.after).toBe('x'.repeat(SNIPPET_AFTER_MAX));
  });
});

describe('mergeSearchHits', () => {
  it('adds the hits of another tool after the existing ones', () => {
    const merged = mergeSearchHits([hit(appletA, 1)], appletB, [hit(appletB, 2)]);
    expect(merged).toEqual([hit(appletA, 1), hit(appletB, 2)]);
  });

  it('replaces the earlier hits of the same tool', () => {
    const cached = [hit(appletA, 1, 'old name'), hit(appletA, 2)];
    const merged = mergeSearchHits([...cached, hit(appletB, 3)], appletA, [
      hit(appletA, 1, 'new name'),
    ]);
    expect(merged).toEqual([hit(appletB, 3), hit(appletA, 1, 'new name')]);
  });

  it('keeps one hit per WAL', () => {
    const merged = mergeSearchHits([hit(appletA, 1)], appletB, [hit(appletB, 1), hit(appletB, 1)]);
    expect(merged).toEqual([hit(appletA, 1)]);
  });
});

describe('withoutAssetInfo', () => {
  it('removes the asset info and keeps the rest', () => {
    const full: MossSearchHit = { ...hit(appletA, 1), context: 'Comment' };
    expect(withoutAssetInfo([full])).toEqual([
      { appletHash: appletA, wal: wal(1), context: 'Comment' },
    ]);
  });
});

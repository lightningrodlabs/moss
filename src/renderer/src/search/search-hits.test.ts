import { describe, expect, it } from 'vitest';
import type { WAL } from '@theweave/api';
import {
  mergeSearchHits,
  MossSearchHit,
  sanitizeSearchEntries,
  SNIPPET_AFTER_MAX,
  SNIPPET_BEFORE_MAX,
  walToOpen,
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
const snippet = { before: '', match: 'm', after: '' };
const sanitize = (entries: unknown, limit = 50, matchLimit = 5) =>
  sanitizeSearchEntries(entries, appletA, limit, matchLimit);

describe('sanitizeSearchEntries', () => {
  it('keeps a complete hit and adds the applet hash', () => {
    const entry = {
      wal: wal(1),
      assetInfo: { name: 'Note', icon_src: 'data:x' },
      matches: [
        {
          snippet: { before: 'a ', match: 'b', after: ' c' },
          label: 'Comment',
          openContext: { offset: 4 },
        },
      ],
      matchCount: 7,
    };
    expect(sanitize([entry])).toEqual([{ ...entry, appletHash: appletA }]);
  });

  it('keeps an entry that only has a WAL', () => {
    expect(sanitize([{ wal: wal(1) }])).toEqual([{ appletHash: appletA, wal: wal(1) }]);
  });

  it('returns no hits when the tool does not return an array', () => {
    expect(sanitize(undefined)).toEqual([]);
    expect(sanitize({ wal: wal(1) })).toEqual([]);
  });

  it('drops entries without a usable WAL', () => {
    const entries = [null, 'x', {}, { wal: { hrl: ['a', 'b'] } }, { wal: wal(2) }];
    expect(sanitize(entries)).toEqual([{ appletHash: appletA, wal: wal(2) }]);
  });

  it('drops asset info and matches of the wrong type', () => {
    const entry = {
      wal: wal(1),
      assetInfo: { name: 5, icon_src: '' },
      matches: [{ snippet: { before: 'a', match: 'b' } }, 'x'],
      matchCount: 9,
    };
    expect(sanitize([entry])).toEqual([{ appletHash: appletA, wal: wal(1) }]);
  });

  it('keeps no more than `limit` hits', () => {
    const entries = [1, 2, 3].map((n) => ({ wal: wal(n) }));
    expect(sanitize(entries, 2)).toHaveLength(2);
  });

  it('keeps the snippet text nearest to the match', () => {
    const long = 'x'.repeat(SNIPPET_AFTER_MAX) + 'END';
    const [result] = sanitize([
      { wal: wal(1), matches: [{ snippet: { before: 'START' + long, match: 'm', after: long } }] },
    ]);
    const kept = result.matches?.[0].snippet;
    expect(kept?.before).toBe(`…${'x'.repeat(SNIPPET_BEFORE_MAX - 3)}END`);
    expect(kept?.after).toBe('x'.repeat(SNIPPET_AFTER_MAX));
  });

  it('shows one ellipsis when the tool already marked the text before the match as cut', () => {
    const before = (text: string) =>
      sanitize([{ wal: wal(1), matches: [{ snippet: { ...snippet, before: text } }] }])[0]
        .matches?.[0].snippet.before;
    expect(before('…short text ')).toBe('…short text ');
    expect(before('...short text ')).toBe('…short text ');
    expect(before(`…${'x'.repeat(SNIPPET_BEFORE_MAX + 10)}`)).toBe(
      `…${'x'.repeat(SNIPPET_BEFORE_MAX)}`,
    );
  });

  it('keeps at most `matchLimit` matches and the match count the tool gave', () => {
    const [result] = sanitize(
      [{ wal: wal(1), matches: [{ snippet }, { snippet }, { snippet }], matchCount: 12 }],
      50,
      2,
    );
    expect(result.matches).toHaveLength(2);
    expect(result.matchCount).toBe(12);
  });

  it('gives a match count that is not below the number of matches', () => {
    const [low] = sanitize([{ wal: wal(1), matches: [{ snippet }, { snippet }], matchCount: 1 }]);
    expect(low.matchCount).toBe(2);
    const [none] = sanitize([{ wal: wal(1), matches: [{ snippet }] }]);
    expect(none.matchCount).toBe(1);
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
    const full: MossSearchHit = { ...hit(appletA, 1), matches: [{ snippet }], matchCount: 2 };
    expect(withoutAssetInfo([full])).toEqual([
      { appletHash: appletA, wal: wal(1), matches: [{ snippet }], matchCount: 2 },
    ]);
  });
});

describe('walToOpen', () => {
  it('is the WAL of the item when no match has an open context', () => {
    expect(walToOpen(hit(appletA, 1))).toEqual(wal(1));
    expect(walToOpen({ ...hit(appletA, 1), matches: [{ snippet }] })).toEqual(wal(1));
  });

  it('carries the open context of the first match and leaves the WAL of the hit as it is', () => {
    const withContext: MossSearchHit = {
      ...hit(appletA, 1),
      matches: [
        { snippet, openContext: { offset: 4 } },
        { snippet, openContext: { offset: 9 } },
      ],
    };
    expect(walToOpen(withContext)).toEqual({ ...wal(1), context: { offset: 4 } });
    expect(withContext.wal).toEqual(wal(1));
  });
});

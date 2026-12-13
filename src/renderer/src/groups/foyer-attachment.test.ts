import { describe, expect, it } from 'vitest';
import { fallbackText, MAX_FILE_BYTES, parseAttachment } from './foyer-attachment.js';
import { fitWithin } from './elements/scale-image.js';

describe('parseAttachment for images', () => {
  const ok = { kind: 'image', dataUrl: 'data:image/webp;base64,AAAA', width: 10, height: 5 };

  it('accepts a small raster image and drops unknown fields', () => {
    expect(parseAttachment(ok)).toEqual(ok);
    expect(parseAttachment({ ...ok, onload: 'x' })).toEqual(ok);
  });

  it('rejects anything that is not an inline raster image', () => {
    for (const dataUrl of [
      'data:image/svg+xml;base64,AAAA',
      'data:text/html;base64,AAAA',
      'https://example.org/x.png',
      'data:image/png;base64,AA" onerror="x',
      undefined,
    ]) {
      expect(parseAttachment({ ...ok, dataUrl })).toBeUndefined();
    }
  });

  it('rejects an image over the limit', () => {
    const dataUrl = 'data:image/png;base64,' + 'A'.repeat(500_000);
    expect(parseAttachment({ ...ok, dataUrl })).toBeUndefined();
  });

  it('rejects impossible dimensions and unknown kinds', () => {
    expect(parseAttachment({ ...ok, width: -1 })).toBeUndefined();
    expect(parseAttachment({ ...ok, height: '5' })).toBeUndefined();
    expect(parseAttachment({ kind: 'other' })).toBeUndefined();
    expect(parseAttachment(null)).toBeUndefined();
    expect(parseAttachment('image')).toBeUndefined();
  });

  it('has a text for a Moss that cannot show images', () => {
    expect(fallbackText(parseAttachment(ok)!)).toBe('[image]');
  });
});

describe('parseAttachment for files', () => {
  const ok = { kind: 'file', fileId: 'f-1', name: 'a.pdf', size: 5, sha256: 'a'.repeat(64) };
  const nameOf = (name: unknown) => {
    const parsed = parseAttachment({ ...ok, name });
    return parsed?.kind === 'file' ? parsed.name : undefined;
  };

  it('accepts an offer, also for an empty file', () => {
    expect(parseAttachment(ok)).toEqual(ok);
    expect(parseAttachment({ ...ok, size: 0 })).toEqual({ ...ok, size: 0 });
    expect(fallbackText(parseAttachment(ok)!)).toBe('[file: a.pdf]');
  });

  it('rejects an impossible size, hash or id', () => {
    for (const size of [-1, 1.5, MAX_FILE_BYTES + 1, '5', undefined]) {
      expect(parseAttachment({ ...ok, size })).toBeUndefined();
    }
    for (const sha256 of ['a'.repeat(63), 'z'.repeat(64), 5]) {
      expect(parseAttachment({ ...ok, sha256 })).toBeUndefined();
    }
    expect(parseAttachment({ ...ok, fileId: '' })).toBeUndefined();
  });

  it('cleans the name', () => {
    expect(nameOf('../../a\u202egnp.exe')).toBe('agnp.exe');
    expect(nameOf('C:\\dir\\b.txt')).toBe('b.txt');
    expect(nameOf('a\nb.txt')).toBe('ab.txt');
    for (const empty of ['', '..', '  ', '/', 7]) expect(nameOf(empty)).toBe('file');
    const long = nameOf('x'.repeat(500) + '.pdf')!;
    expect(long).toHaveLength(200);
    expect(long.endsWith('.pdf')).toBe(true);
  });
});

describe('fitWithin', () => {
  it('scales the longest side down and never up', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
    expect(fitWithin(300, 200, 1280)).toEqual({ width: 300, height: 200 });
  });

  it('keeps at least one pixel', () => {
    expect(fitWithin(5000, 2, 1280)).toEqual({ width: 1280, height: 1 });
  });
});

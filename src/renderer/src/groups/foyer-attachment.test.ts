import { describe, expect, it } from 'vitest';
import { fallbackText, parseAttachment } from './foyer-attachment.js';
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

import { describe, expect, it } from 'vitest';
import { fallbackText, MAX_FILE_BYTES, parseAttachment } from './foyer-attachment.js';
import { fitWithin } from './elements/scale-image.js';

/** The start of a WebP file in each of its three forms. */
function webp(form: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): string {
  const bytes = new Uint8Array(40);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, text: string) =>
    [...text].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
  ascii(0, 'RIFF');
  ascii(8, 'WEBP');
  ascii(12, form);
  if (form === 'VP8 ') {
    bytes.set([0x9d, 0x01, 0x2a], 23);
    view.setUint16(26, width, true);
    view.setUint16(28, height, true);
  } else if (form === 'VP8L') {
    bytes[20] = 0x2f;
    view.setUint32(21, (width - 1) | ((height - 1) << 14), true);
  } else {
    view.setUint32(24, width - 1, true);
    view.setUint16(27, (height - 1) & 0xffff, true);
    bytes[29] = (height - 1) >> 16;
  }
  return `data:image/webp;base64,${btoa(String.fromCharCode(...bytes))}`;
}

describe('parseAttachment for images', () => {
  const ok = { kind: 'image', dataUrl: webp('VP8 ', 10, 5), width: 10, height: 5 };

  it('accepts a small WebP image and drops unknown fields', () => {
    expect(parseAttachment(ok)).toEqual(ok);
    expect(parseAttachment({ ...ok, onload: 'x' })).toEqual(ok);
  });

  it('takes the dimensions from the image, not from the sender', () => {
    for (const form of ['VP8 ', 'VP8L', 'VP8X'] as const) {
      const dataUrl = webp(form, 1280, 853);
      expect(parseAttachment({ kind: 'image', dataUrl, width: 1, height: 9999 })).toEqual({
        kind: 'image',
        dataUrl,
        width: 1280,
        height: 853,
      });
    }
  });

  it('rejects an image that is larger than a Moss sends', () => {
    for (const form of ['VP8 ', 'VP8L', 'VP8X'] as const) {
      expect(parseAttachment({ ...ok, dataUrl: webp(form, 16000, 100) })).toBeUndefined();
      expect(parseAttachment({ ...ok, dataUrl: webp(form, 100, 16000) })).toBeUndefined();
    }
  });

  it('rejects anything that is not an inline WebP image', () => {
    for (const dataUrl of [
      'data:image/svg+xml;base64,AAAA',
      'data:text/html;base64,AAAA',
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/webp;base64,AAAA',
      'https://example.org/x.webp',
      ok.dataUrl + '" onerror="x',
      undefined,
    ]) {
      expect(parseAttachment({ ...ok, dataUrl })).toBeUndefined();
    }
  });

  it('rejects an image over the limit', () => {
    const start = ok.dataUrl.replace(/=+$/, '');
    expect(parseAttachment({ ...ok, dataUrl: start + 'A'.repeat(500_000) })).toBeUndefined();
  });

  it('rejects unknown kinds', () => {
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

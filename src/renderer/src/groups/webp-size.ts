const HEADER_BYTES = 30;

/**
 * Reads the pixel size from the start of a WebP file without decoding it.
 * Decoding is what a small file with huge dimensions makes expensive.
 */
export function webpSize(base64: string): { width: number; height: number } | undefined {
  let header: string;
  try {
    header = atob(base64.slice(0, (HEADER_BYTES / 3) * 4));
  } catch {
    return undefined;
  }
  if (header.length < HEADER_BYTES) return undefined;
  if (header.slice(0, 4) !== 'RIFF' || header.slice(8, 12) !== 'WEBP') return undefined;
  const view = new DataView(Uint8Array.from(header, (c) => c.charCodeAt(0)).buffer);
  switch (header.slice(12, 16)) {
    case 'VP8 ': // lossy
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    case 'VP8L': {
      // lossless: two sizes of 14 bits, each less one
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8X': // extended: two sizes of 24 bits, each less one
      return {
        width: (view.getUint16(24, true) | (view.getUint8(26) << 16)) + 1,
        height: (view.getUint16(27, true) | (view.getUint8(29) << 16)) + 1,
      };
    default:
      return undefined;
  }
}

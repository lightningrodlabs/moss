import { describe, it, expect } from 'vitest';
import { Jimp } from 'jimp';
import { detectRasterIconType, toolIconToBase64 } from './toolIcon';

const ASF_HEADER_GUID = [
  0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, 0x00, 0xaa, 0x00, 0x62, 0xce, 0x6c,
];

/**
 * An ASF header whose first sub-object declares a size of zero. file-type 16 (used by
 * jimp 1.x) never advances past such a sub-object, which hangs the main process.
 */
function zeroSizeAsfSubHeader(): ArrayBuffer {
  const buf = new Uint8Array(30 + 24 + 16);
  buf.set(ASF_HEADER_GUID, 0);
  buf.set(ASF_HEADER_GUID, 30);
  return buf.buffer;
}

async function pngBytes(): Promise<ArrayBuffer> {
  const image = new Jimp({ width: 4, height: 4, color: 0xff0000ff });
  const buf = await image.getBuffer('image/png');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function jpegBytes(): Promise<ArrayBuffer> {
  const image = new Jimp({ width: 4, height: 4, color: 0x00ff00ff });
  const buf = await image.getBuffer('image/jpeg');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

describe('detectRasterIconType', () => {
  it('recognizes PNG and JPEG by their signatures', async () => {
    expect(detectRasterIconType(await pngBytes())).toBe('image/png');
    expect(detectRasterIconType(await jpegBytes())).toBe('image/jpeg');
  });

  it('rejects anything else', () => {
    expect(detectRasterIconType(zeroSizeAsfSubHeader())).toBeUndefined();
    expect(detectRasterIconType(new TextEncoder().encode('<svg/>').buffer)).toBeUndefined();
    expect(detectRasterIconType(new ArrayBuffer(0))).toBeUndefined();
  });
});

describe('toolIconToBase64', () => {
  it('returns a 300x300 data URL of the same type', async () => {
    const dataUrl = await toolIconToBase64(await pngBytes());
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    const decoded = await Jimp.read(Buffer.from(dataUrl.split(',')[1], 'base64'));
    expect(decoded.width).toBe(300);
    expect(decoded.height).toBe(300);

    const jpegUrl = await toolIconToBase64(await jpegBytes());
    expect(jpegUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('rejects a crafted ASF buffer before it reaches the image decoder', async () => {
    await expect(toolIconToBase64(zeroSizeAsfSubHeader())).rejects.toThrow(
      'Only jpg and png icons are supported.',
    );
  });
});

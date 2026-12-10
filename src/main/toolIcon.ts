import { Jimp } from 'jimp';

export type RasterIconType = 'image/png' | 'image/jpeg';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return bytes.length >= signature.length && signature.every((b, i) => bytes[i] === b);
}

/**
 * Identifies a PNG or JPEG by its leading bytes. Tool icons come from URLs that any group
 * member or Tool curator controls, and the image decoder's own format sniffing can hang on
 * crafted input of other formats, so only these two signatures may reach it.
 */
export function detectRasterIconType(data: ArrayBuffer): RasterIconType | undefined {
  const bytes = new Uint8Array(data);
  if (startsWith(bytes, PNG_SIGNATURE)) return 'image/png';
  if (startsWith(bytes, JPEG_SIGNATURE)) return 'image/jpeg';
  return undefined;
}

/**
 * Turns a fetched Tool icon into the 300x300 base64 data URL that Moss stores for the Tool.
 */
export async function toolIconToBase64(data: ArrayBuffer): Promise<string> {
  const mimeType = detectRasterIconType(data);
  if (!mimeType) throw new Error('Only jpg and png icons are supported.');
  const image = await Jimp.fromBuffer(data);
  image.resize({ w: 300, h: 300 });
  return image.getBase64(mimeType);
}

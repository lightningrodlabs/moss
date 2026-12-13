import type { ImageAttachment } from '../foyer-attachment.js';

/** Every online member receives a pasted image without being asked, so it has to be small. */
export const MAX_IMAGE_SIDE = 1280;
export const MAX_IMAGE_BYTES = 300_000;

const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45];

/** Scales down, never up, so that the longest side is at most `max`. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Rejects when the blob is not an image that the browser can read. */
export async function scaleImage(blob: Blob): Promise<ImageAttachment> {
  const bitmap = await createImageBitmap(blob);
  try {
    for (let max = MAX_IMAGE_SIDE; max >= 1; max = Math.floor(max / 2)) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const encoded = await canvas.convertToBlob({ type: 'image/webp', quality });
        if (encoded.size <= MAX_IMAGE_BYTES) {
          return { kind: 'image', dataUrl: await toDataUrl(encoded), width, height };
        }
      }
    }
    throw new Error('The image cannot be made small enough');
  } finally {
    bitmap.close();
  }
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

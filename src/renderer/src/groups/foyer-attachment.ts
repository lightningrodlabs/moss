// What a Hearth message can carry besides its text. Peers are not trusted, so
// everything received goes through `parseAttachment` before it is shown.

export type ImageAttachment = { kind: 'image'; dataUrl: string; width: number; height: number };

export type Attachment = ImageAttachment;

export const MAX_IMAGE_DATA_URL_LENGTH = 500_000;
const MAX_DIMENSION = 10_000;
// No SVG: it is a document that can carry scripts and links.
const IMAGE_DATA_URL = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Returns undefined for anything malformed. */
export function parseAttachment(value: unknown): Attachment | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const fields = value as Record<string, unknown>;
  return fields.kind === 'image' ? parseImage(fields) : undefined;
}

function parseImage(fields: Record<string, unknown>): ImageAttachment | undefined {
  const { dataUrl, width, height } = fields;
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) return undefined;
  if (!IMAGE_DATA_URL.test(dataUrl)) return undefined;
  if (!isDimension(width) || !isDimension(height)) return undefined;
  return { kind: 'image', dataUrl, width, height };
}

function isDimension(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_DIMENSION;
}

/** Message text that a Moss without attachments shows when the sender wrote none. */
export function fallbackText(_attachment: Attachment): string {
  return '[image]';
}

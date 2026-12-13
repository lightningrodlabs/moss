// What a Hearth message can carry besides its text. Peers are not trusted, so
// everything received goes through `parseAttachment` before it is shown.

import { webpSize } from './webp-size.js';

export type ImageAttachment = { kind: 'image'; dataUrl: string; width: number; height: number };

/** Announces a file. The bytes go only to members who accept it. */
export type FileOffer = {
  kind: 'file';
  fileId: string;
  name: string;
  size: number;
  sha256: string;
};

export type Attachment = ImageAttachment | FileOffer;

/** The receiver assembles the file in memory. */
export const MAX_FILE_BYTES = 100_000_000;
const MAX_FILE_NAME_LENGTH = 200;

export const MAX_IMAGE_DATA_URL_LENGTH = 500_000;
/** The longest side of an image, in pixels. */
export const MAX_IMAGE_SIDE = 1280;
/** Moss sends every image as WebP. */
const IMAGE_DATA_URL = /^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/;

/** Returns undefined for anything malformed. */
export function parseAttachment(value: unknown): Attachment | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const fields = value as Record<string, unknown>;
  if (fields.kind === 'image') return parseImage(fields);
  if (fields.kind === 'file') return parseFileOffer(fields);
  return undefined;
}

function parseFileOffer(fields: Record<string, unknown>): FileOffer | undefined {
  const { fileId, name, size, sha256 } = fields;
  if (typeof fileId !== 'string' || !/^[\w-]{1,64}$/.test(fileId)) return undefined;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return undefined;
  if (!Number.isInteger(size)) return undefined;
  if ((size as number) < 0 || (size as number) > MAX_FILE_BYTES) return undefined;
  return {
    kind: 'file',
    fileId,
    name: cleanFileName(typeof name === 'string' ? name : ''),
    size: size as number,
    sha256,
  };
}

/**
 * A name without folders and without invisible characters. Some of those
 * reverse the reading direction and can make `exe.jpg` out of `gpj.exe`.
 */
export function cleanFileName(name: string): string {
  const base = name.split(/[/\\]/).pop()!;
  const cleaned = base.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  if (/^\.*$/.test(cleaned)) return 'file';
  if (cleaned.length <= MAX_FILE_NAME_LENGTH) return cleaned;
  const extension = /\.[^.]{1,20}$/.exec(cleaned)?.[0] ?? '';
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH - extension.length) + extension;
}

function parseImage(fields: Record<string, unknown>): ImageAttachment | undefined {
  const { dataUrl } = fields;
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) return undefined;
  const base64 = IMAGE_DATA_URL.exec(dataUrl)?.[1];
  // The sender can claim any size, so the size comes from the image itself.
  const size = base64 && webpSize(base64);
  if (!size || Math.min(size.width, size.height) < 1) return undefined;
  if (Math.max(size.width, size.height) > MAX_IMAGE_SIDE) return undefined;
  return { kind: 'image', dataUrl, ...size };
}

/** Message text that a Moss without attachments shows when the sender wrote none. */
export function fallbackText(attachment: Attachment): string {
  return attachment.kind === 'image' ? '[image]' : `[file: ${attachment.name}]`;
}

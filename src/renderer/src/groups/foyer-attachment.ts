// What a Hearth message can carry besides its text. Peers are not trusted, so
// everything received goes through `parseAttachment` before it is shown.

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
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_FILE_NAME_LENGTH = 200;

export const MAX_IMAGE_DATA_URL_LENGTH = 500_000;
const MAX_DIMENSION = 10_000;
// No SVG: it is a document that can carry scripts and links.
const IMAGE_DATA_URL = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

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
export function fallbackText(attachment: Attachment): string {
  return attachment.kind === 'image' ? '[image]' : `[file: ${attachment.name}]`;
}

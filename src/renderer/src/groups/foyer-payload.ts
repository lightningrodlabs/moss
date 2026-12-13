import { parseAttachment } from './foyer-attachment.js';
import type { Payload } from './stream.js';

/**
 * Reads what a peer sent. Peers are not trusted, and a message is stored and
 * shown again after a restart, so anything malformed stops here.
 */
export function parsePayload(content: string): Payload | undefined {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { type, created, text, attachment } = value as Record<string, unknown>;
  if (typeof created !== 'number' || !Number.isSafeInteger(created)) return undefined;
  if (type === 'Ack' || type === 'Ping') return { type, created };
  if (type !== 'Msg' || typeof text !== 'string') return undefined;
  const parsed = parseAttachment(attachment);
  return parsed ? { type, created, text, attachment: parsed } : { type, created, text };
}

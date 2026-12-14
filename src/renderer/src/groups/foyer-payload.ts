import { parseAttachment } from './foyer-attachment.js';
import type { Payload } from './stream.js';

/** The longest text that this Moss sends: a bit more than one screen of the narrow Hearth. */
export const MAX_MESSAGE_CHARACTERS = 2000;
/** Higher, because older versions of Moss have no limit. */
export const MAX_RECEIVED_CHARACTERS = 10_000;
/** The clocks of members can differ, also by a wrong time zone. */
export const MAX_CLOCK_DIFFERENCE_MS = 24 * 60 * 60 * 1000;

/**
 * Reads what a peer sent. Peers are not trusted, and a message is stored and
 * shown again after a restart, so anything malformed stops here.
 */
export function parsePayload(content: string, now: number = Date.now()): Payload | undefined {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { type, created, text: fullText, attachment } = value as Record<string, unknown>;
  if (typeof created !== 'number' || !Number.isSafeInteger(created)) return undefined;
  if (type === 'Ack' || type === 'Ping') return { type, created };
  if (type !== 'Msg' || typeof fullText !== 'string') return undefined;
  // Messages are ordered by this time, so one from the future would stay the last one.
  if (created > now + MAX_CLOCK_DIFFERENCE_MS) return undefined;
  const text =
    fullText.length > MAX_RECEIVED_CHARACTERS
      ? `${fullText.slice(0, MAX_RECEIVED_CHARACTERS)}…`
      : fullText;
  const parsed = parseAttachment(attachment);
  return parsed ? { type, created, text, attachment: parsed } : { type, created, text };
}

import type { ImageAttachment } from '../foyer-attachment.js';

/** What the user wants to send, before it becomes a message. */
export type FoyerDraft = { text: string; image?: ImageAttachment; file?: File };

/** Puts a draft that was not sent back in front of what the user wrote since. */
export function giveBack(unsent: FoyerDraft, current: FoyerDraft): FoyerDraft {
  const text = [unsent.text, current.text].filter((part) => part !== '').join('\n');
  const attached = current.image || current.file ? current : unsent;
  return {
    text,
    ...(attached.image ? { image: attached.image } : {}),
    ...(attached.file ? { file: attached.file } : {}),
  };
}

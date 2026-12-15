// Turns a Hearth message's markdown into the HTML shown in the stream.
// Members write the messages, so raw HTML is shown as text, an image is shown
// as a link (a message must never make the reader fetch a remote file, which
// would tell the sender the reader's IP address), and only safe link schemes
// become links. The stream also runs the result through DOMPurify.

import type { Config } from 'dompurify';
import { Marked, type Token, type TokensList } from 'marked';

/** The schemes that the window-open handler of the main process opens. */
const LINK_SCHEME = /^(?:https?|weave-\d+\.\d+):/i;

/** DOMPurify allow-list for Hearth messages: the tags that foyerMessageHtml makes. */
export const HEARTH_MARKDOWN_SANITIZE = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'a',
    'code',
    'pre',
    'em',
    'strong',
    'del',
    'blockquote',
    'ul',
    'ol',
    'li',
  ],
  ALLOWED_ATTR: ['href'],
  ALLOW_DATA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOWED_URI_REGEXP: LINK_SCHEME,
} satisfies Config;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function anchor(href: string, text: string): string {
  if (!LINK_SCHEME.test(href)) return text;
  return `<a href="${escapeHtml(href)}">${text}</a>`;
}

const hearthMarked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: (html: string) => escapeHtml(html),
    link: (href: string, _title: string | null | undefined, text: string) => anchor(href, text),
    image: (href: string, _title: string | null, text: string) =>
      anchor(href, text === '' ? 'image' : text),
  },
});

/** Weave links are written out as autolinks, since GFM only links web URLs by itself. */
function linkWeaveUrls(text: string): string {
  return text
    .replace(/https:\/\/theweave\.social\/wal\?weave/g, 'weave')
    .replace(/(?<![\w(<[\]/.:-])(weave-\d+\.\d+:\/\/[^\s<>)]+)/g, '<$1>');
}

export function foyerMessageHtml(text: string): string {
  return (hearthMarked.parse(linkWeaveUrls(text), { async: false }) as string).trim();
}

/**
 * A message as HTML runs and top-level code blocks, so that the stream can
 * draw each code block with a copy button. The text of a code part is raw,
 * for the stream to bind as text.
 */
export type FoyerMessagePart = { type: 'html'; html: string } | { type: 'code'; text: string };

export function foyerMessageParts(text: string): FoyerMessagePart[] {
  const tokens = hearthMarked.lexer(linkWeaveUrls(text));
  const parts: FoyerMessagePart[] = [];
  let run: Token[] = [];
  const flush = () => {
    if (run.length === 0) return;
    // Reference links are defined once for the whole message.
    const list = Object.assign(run, { links: tokens.links }) as TokensList;
    const html = hearthMarked.parser(list).trim();
    if (html !== '') parts.push({ type: 'html', html });
    run = [];
  };
  for (const token of tokens) {
    if (token.type === 'code') {
      flush();
      parts.push({ type: 'code', text: token.text });
    } else {
      run.push(token);
    }
  }
  flush();
  return parts;
}

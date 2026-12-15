// Turns a Hearth message's markdown into the HTML shown in the stream.
// Members write the messages, so raw HTML is shown as text, an image is shown
// as a link (a message must never make the reader fetch a remote file, which
// would tell the sender the reader's IP address), and only safe link schemes
// become links. The stream also runs the result through DOMPurify.

import type { Config } from 'dompurify';
import { Marked } from 'marked';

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

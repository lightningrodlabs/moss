import { describe, expect, it } from 'vitest';

import { foyerMessageHtml, foyerMessageParts } from './foyer-text.js';

describe('foyerMessageHtml', () => {
  it('escapes HTML that a member types', () => {
    const html = foyerMessageHtml('<b onclick="x()">&</b>');
    expect(html).not.toContain('<b');
    expect(html).toContain('&lt;b');
    expect(html).toContain('&amp;');
  });

  it('escapes a block of HTML', () => {
    const html = foyerMessageHtml('<div>\n<script>alert(1)</script>\n</div>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<div');
  });

  it('renders emphasis, code and lists', () => {
    const html = foyerMessageHtml('**bold** _it_ `code`\n\n- one\n- two');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>it</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>one</li>');
  });

  it('renders strikethrough and code blocks', () => {
    expect(foyerMessageHtml('~~gone~~')).toContain('<del>gone</del>');
    expect(foyerMessageHtml('```\n<a>\n```')).toContain('<pre><code>&lt;a&gt;');
  });

  it('links bare URLs', () => {
    expect(foyerMessageHtml('see https://example.org/x now')).toContain(
      '<a href="https://example.org/x">https://example.org/x</a>',
    );
  });

  it('links markdown links', () => {
    expect(foyerMessageHtml('[site](https://example.org)')).toContain(
      '<a href="https://example.org">site</a>',
    );
  });

  it('shortens weave WAL links to the weave scheme and links them', () => {
    expect(foyerMessageHtml('https://theweave.social/wal?weave-0.15://hrl/abc')).toContain(
      '<a href="weave-0.15://hrl/abc">weave-0.15://hrl/abc</a>',
    );
  });

  it('links a weave link that is written out', () => {
    expect(foyerMessageHtml('open weave-0.16://hrl/abc/def please')).toContain(
      '<a href="weave-0.16://hrl/abc/def">weave-0.16://hrl/abc/def</a>',
    );
  });

  it('keeps single line breaks', () => {
    expect(foyerMessageHtml('one\ntwo')).toContain('one<br>two');
  });

  it('keeps a link from adding attributes to its element', () => {
    const html = foyerMessageHtml('[x](https://a.b/"onmouseover="alert(1))');
    expect(html).not.toMatch(/<a [^>]*\sonmouseover=/);
    expect(html).toContain('&quot;onmouseover');
  });

  it('does not link a script', () => {
    const html = foyerMessageHtml('[x](javascript:alert(1)) javascript://%0aalert(1)');
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('x');
  });

  it('shows an image as a link, so that a message never loads a remote file', () => {
    const html = foyerMessageHtml('![pic](https://example.org/a.png)');
    expect(html).not.toContain('<img');
    expect(html).toContain('<a href="https://example.org/a.png">pic</a>');
  });

  it('labels an image without alt text as image', () => {
    expect(foyerMessageHtml('![](https://example.org/a.png)')).toContain('>image</a>');
  });
});

describe('foyerMessageParts', () => {
  it('keeps a message without a code block as one HTML part', () => {
    expect(foyerMessageParts('**hi**')).toEqual([
      { type: 'html', html: '<p><strong>hi</strong></p>' },
    ]);
  });

  it('splits a fenced code block out with its raw text', () => {
    const parts = foyerMessageParts('before\n\n```js\nif (a < b) x();\n```\n\nafter');
    expect(parts.map((p) => p.type)).toEqual(['html', 'code', 'html']);
    expect(parts[1]).toEqual({ type: 'code', text: 'if (a < b) x();' });
    expect(parts[0].type === 'html' && parts[0].html).toContain('before');
    expect(parts[2].type === 'html' && parts[2].html).toContain('after');
  });

  it('gives a message that is only a code block one code part', () => {
    expect(foyerMessageParts('```\n<b>x</b>\n```')).toEqual([{ type: 'code', text: '<b>x</b>' }]);
  });

  it('resolves a reference link in a part after a code block', () => {
    const parts = foyerMessageParts('```\nc\n```\n\n[site][r]\n\n[r]: https://example.org');
    const last = parts[parts.length - 1];
    expect(last.type === 'html' && last.html).toContain('<a href="https://example.org">site</a>');
  });

  it('keeps a code block inside a list in the HTML', () => {
    const parts = foyerMessageParts('- item\n\n  ```\n  c\n  ```');
    expect(parts.map((p) => p.type)).toEqual(['html']);
  });
});

import { describe, expect, it } from 'vitest';
import { feedbackMarkdown } from './feedback-markdown';

const base = { text: 'Hello', mossVersion: '0.16.0', os: 'linux' };

describe('feedbackMarkdown', () => {
  it('includes the screenshot section when a screenshot is attached', () => {
    const md = feedbackMarkdown({ ...base, screenshot: 'data:image/png;base64,AAAA' });
    expect(md).toContain('### Screenshot\n\n![screenshot](data:image/png;base64,AAAA)');
    expect(md.indexOf('### Screenshot')).toBeLessThan(md.indexOf('### Environment'));
  });

  it('leaves the screenshot section out when none is attached', () => {
    const md = feedbackMarkdown({ ...base, screenshot: '' });
    expect(md).not.toContain('Screenshot');
    expect(md).toBe(
      '## Design Feedback\n\nHello\n\n### Environment\n- **Moss version:** 0.16.0\n- **OS:** linux',
    );
  });
});

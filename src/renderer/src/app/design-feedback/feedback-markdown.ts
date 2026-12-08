/** The fields of a feedback report that go into its copied Markdown. */
export interface FeedbackMarkdownInput {
  text: string;
  /** PNG data URL, or empty when no screenshot is attached. */
  screenshot: string;
  mossVersion: string;
  os: string;
}

/** Markdown for sending a feedback report by hand, for example by email. */
export function feedbackMarkdown(f: FeedbackMarkdownInput): string {
  const screenshot = f.screenshot ? `### Screenshot\n\n![screenshot](${f.screenshot})\n\n` : '';
  return `## Design Feedback\n\n${f.text}\n\n${screenshot}### Environment\n- **Moss version:** ${f.mossVersion}\n- **OS:** ${f.os}`;
}

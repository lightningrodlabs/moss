export type IssueBodyInput = {
  text: string;
  /** Absent when the reporter attached no screenshot. */
  screenshotUrl?: string;
  mossVersion: string;
  os: string;
  reporterId: string;
  githubHandle?: string;
};

/** Matches the hidden marker that ties an issue back to its reporter. */
export const REPORTER_MARKER_REGEX = /<!-- moss-feedback reporter=([A-Za-z0-9_-]{12}) -->/;

const TITLE_PREFIX = '[Design Feedback] ';
const TITLE_MAX_TEXT = 60;
const TITLE_KEPT_TEXT = 57;

/** Builds a GitHub issue title from the report text, shortened to stay readable in lists. */
export function buildIssueTitle(text: string): string {
  const snippet = text.length > TITLE_MAX_TEXT ? text.slice(0, TITLE_KEPT_TEXT) + '...' : text;
  return TITLE_PREFIX + snippet;
}

/**
 * Builds the issue body. The reporter marker is the last line so the
 * reporter can be recovered later when checking comment ownership.
 */
export function buildIssueBody(input: IssueBodyInput): string {
  const environment = [
    `- Moss version: ${input.mossVersion}`,
    `- OS: ${input.os}`,
    `- Reporter: \`${input.reporterId}\``,
  ];
  if (input.githubHandle) environment.push(`- GitHub: @${input.githubHandle}`);
  const screenshot = input.screenshotUrl
    ? ['### Screenshot', '', `![screenshot](${input.screenshotUrl})`, '']
    : [];

  return [
    '## Design Feedback',
    '',
    neutralizeComments(input.text),
    '',
    ...screenshot,
    '### Environment',
    '',
    ...environment,
    '',
    '---',
    '*Submitted via Moss Design Feedback Mode*',
    '',
    `<!-- moss-feedback reporter=${input.reporterId} -->`,
    '',
  ].join('\n');
}

/**
 * Breaks up HTML comment openers in user text so it can never contain a
 * reporter marker of its own.
 */
function neutralizeComments(text: string): string {
  return text.replace(/<!--/g, '<!- -');
}

/**
 * Returns the reporter id embedded in an issue body, if any. The builder
 * always places the real marker last, so the last match wins.
 */
export function parseReporterMarker(body: string): string | undefined {
  const globalMarker = new RegExp(REPORTER_MARKER_REGEX.source, 'g');
  let id: string | undefined;
  for (const match of body.matchAll(globalMarker)) id = match[1];
  return id;
}

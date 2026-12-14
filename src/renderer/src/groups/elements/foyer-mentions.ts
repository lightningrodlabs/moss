// Finding, completing and recognizing `@nickname` mentions in plain text.

import type { AgentPubKeyB64 } from '@holochain/client';

export type MentionMember = { agent: AgentPubKeyB64; nickname: string };

const MAX_CANDIDATES = 8;

/** Scripts that are written without spaces between words, so that a name can touch other text. */
const UNSPACED =
  '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}' +
  '\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}';
/** Includes the full-width punctuation of these scripts. */
const QUERY = new RegExp(`(?:^|[\\s${UNSPACED}\\u3000-\\u303F\\uFF00-\\uFF0F])@([^@\\n]*)$`, 'u');
const LONGER_NAME = new RegExp(`^(?![${UNSPACED}])[\\p{L}\\p{N}]`, 'u');

/** The text between an `@` and the caret, or undefined when no mention is being typed. */
export function mentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | undefined {
  const match = QUERY.exec(text.slice(0, caret));
  if (!match) return undefined;
  const query = match[1];
  return { start: Math.min(caret, text.length) - query.length - 1, query };
}

export function mentionCandidates(query: string, members: MentionMember[]): MentionMember[] {
  const wanted = query.toLowerCase();
  return members
    .filter(({ nickname }) => {
      const name = nickname.toLowerCase();
      return name.startsWith(wanted) || name.includes(` ${wanted}`);
    })
    .sort((a, b) => a.nickname.localeCompare(b.nickname))
    .slice(0, MAX_CANDIDATES);
}

/** Completes the mention that starts at `start`, with the caret ready for the next word. */
export function insertMention(
  text: string,
  caret: number,
  start: number,
  nickname: string,
): { text: string; caret: number } {
  const before = `${text.slice(0, start)}@${nickname}`;
  const after = text.slice(caret);
  return {
    text: before + (/^\s/.test(after) ? after : ` ${after}`),
    caret: before.length + 1,
  };
}

/** Whether the text mentions exactly this nickname, not a longer one that starts with it. */
export function mentions(text: string, nickname: string): boolean {
  if (!nickname) return false;
  const haystack = text.toLowerCase();
  const needle = `@${nickname.toLowerCase()}`;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) {
    if (!LONGER_NAME.test(haystack.slice(i + needle.length))) return true;
  }
  return false;
}

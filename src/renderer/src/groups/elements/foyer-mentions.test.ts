import { describe, expect, it } from 'vitest';
import {
  insertMention,
  mentionCandidates,
  type MentionMember,
  mentionQuery,
  mentions,
} from './foyer-mentions.js';

const annaLee: MentionMember = { agent: 'a', nickname: 'Anna Lee' };
const ben: MentionMember = { agent: 'b', nickname: 'Ben' };
const names = (members: MentionMember[]) => members.map((m) => m.nickname);

describe('mentionQuery', () => {
  it('finds the mention being typed at the caret', () => {
    expect(mentionQuery('hi @an', 6)).toEqual({ start: 3, query: 'an' });
    expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQuery('hi @an there', 6)).toEqual({ start: 3, query: 'an' });
    expect(mentionQuery('hi @anna l', 10)).toEqual({ start: 3, query: 'anna l' });
  });

  it('needs the @ to start a word on the same line', () => {
    expect(mentionQuery('me@an', 5)).toBeUndefined();
    expect(mentionQuery('@an\nx', 5)).toBeUndefined();
    expect(mentionQuery('no mention', 10)).toBeUndefined();
  });
});

describe('mentionCandidates', () => {
  it('matches the start of any word of the nickname, in any case', () => {
    expect(names(mentionCandidates('le', [annaLee, ben]))).toEqual(['Anna Lee']);
    expect(names(mentionCandidates('anna l', [annaLee, ben]))).toEqual(['Anna Lee']);
    expect(mentionCandidates('zz', [annaLee, ben])).toEqual([]);
    expect(mentionCandidates('nna', [annaLee, ben])).toEqual([]);
  });

  it('sorts by nickname and returns at most 8', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      agent: `${i}`,
      nickname: `P${String.fromCharCode(76 - i)}`,
    }));
    expect(names(mentionCandidates('', many))).toEqual([
      'PA',
      'PB',
      'PC',
      'PD',
      'PE',
      'PF',
      'PG',
      'PH',
    ]);
  });
});

describe('mentionQuery without spaces', () => {
  it('starts after a script that puts no space before it, but not in an address', () => {
    expect(mentionQuery('こんにちは@田', 7)).toEqual({ start: 5, query: '田' });
    expect(mentionQuery('はい、@田', 5)).toEqual({ start: 3, query: '田' });
    expect(mentionQuery('anna@example', 12)).toBeUndefined();
  });
});

describe('insertMention', () => {
  it('replaces the query and keeps the rest of the text', () => {
    expect(insertMention('hi @an there', 6, 3, 'Anna Lee')).toEqual({
      text: 'hi @Anna Lee there',
      caret: 13,
    });
    expect(insertMention('@an', 3, 0, 'Ann')).toEqual({ text: '@Ann ', caret: 5 });
  });
});

describe('mentions', () => {
  it('finds a whole nickname in any case', () => {
    expect(mentions('hey @ANN!', 'Ann')).toBe(true);
    expect(mentions('hey @Élodie', 'Élodie')).toBe(true);
    expect(mentions('@Anna Lee, look', 'Anna Lee')).toBe(true);
    expect(mentions('@Anna and @Ann', 'Ann')).toBe(true);
  });

  it('finds a nickname in a script that puts no space after it', () => {
    expect(mentions('@田中さん、見て', '田中')).toBe(true);
    expect(mentions('こんにちは@田中さん', '田中')).toBe(true);
    expect(mentions('@Annさん', 'Ann')).toBe(true);
  });

  it('does not match a longer nickname or an empty one', () => {
    expect(mentions('hey @Anna', 'Ann')).toBe(false);
    expect(mentions('hey @Annélie', 'Ann')).toBe(false);
    expect(mentions('@undefined', '')).toBe(false);
  });
});

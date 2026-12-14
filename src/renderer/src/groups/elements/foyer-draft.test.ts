import { describe, expect, it } from 'vitest';
import { giveBack } from './foyer-draft.js';

const file = new File(['a'], 'a.txt');
const other = new File(['b'], 'b.txt');

describe('giveBack', () => {
  it('returns an unsent draft to an empty input', () => {
    expect(giveBack({ text: 'hello', file }, { text: '' })).toEqual({ text: 'hello', file });
  });

  it('puts it before what was typed since, and keeps a newer attachment', () => {
    expect(giveBack({ text: 'hello', file }, { text: 'more', file: other })).toEqual({
      text: 'hello\nmore',
      file: other,
    });
    expect(giveBack({ text: '', file }, { text: 'more' })).toEqual({ text: 'more', file });
  });
});

import { describe, expect, it } from 'vitest';
import { snippetAround } from '@theweave/api';
import { matchPosts } from './search';

const item = (title: string, content: string) => ({ post: { title, content } });

describe('matchPosts', () => {
  it('matches the title without regard to case and gives no snippet', () => {
    expect(matchPosts([item('Hello World', 'text')], 'hello', 10, snippetAround)).toEqual([
      { item: item('Hello World', 'text') },
    ]);
  });

  it('matches the content and gives the snippet', () => {
    expect(matchPosts([item('Title', 'some needle here')], 'needle', 10, snippetAround)).toEqual([
      {
        item: item('Title', 'some needle here'),
        snippet: { before: 'some ', match: 'needle', after: ' here' },
      },
    ]);
  });

  it('leaves out posts that do not match', () => {
    expect(matchPosts([item('Title', 'content')], 'needle', 10, snippetAround)).toEqual([]);
  });

  it('puts the most recent post first and keeps at most `limit` matches', () => {
    const items = [
      { ...item('old', 'needle'), lastModified: 10 },
      { ...item('needle', 'title match'), lastModified: 20 },
      { ...item('new', 'needle'), lastModified: 30 },
    ];
    const matches = matchPosts(items, 'needle', 2, snippetAround);
    expect(matches.map((match) => match.item.post.title)).toEqual(['new', 'needle']);
  });
});

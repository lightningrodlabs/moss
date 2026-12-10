import { describe, expect, it } from 'vitest';
import { decodePosts, encodePosts, partitionNewPosts } from './data-migration';
import type { Post } from './types';

describe('encodePosts / decodePosts', () => {
  it('round-trips posts', () => {
    const posts: Post[] = [{ title: 'a', content: 'b' }];
    expect(decodePosts(encodePosts(posts))).toEqual(posts);
  });
  it('labels the export as format 1 JSON', () => {
    const data = encodePosts([]);
    expect(data.formatVersion).toBe('1');
    expect(data.mimeType).toBe('application/json');
  });
  it('rejects an unknown formatVersion', () => {
    expect(() => decodePosts({ ...encodePosts([]), formatVersion: '99' })).toThrow('formatVersion');
  });
  it('rejects bytes that are not JSON', () => {
    const data = { ...encodePosts([]), bytes: new TextEncoder().encode('not json') };
    expect(() => decodePosts(data)).toThrow('JSON');
  });
  it('rejects JSON that is not an array of posts', () => {
    const encode = (value: unknown) => ({
      ...encodePosts([]),
      bytes: new TextEncoder().encode(JSON.stringify(value)),
    });
    expect(() => decodePosts(encode({ title: 'a' }))).toThrow('posts');
    expect(() => decodePosts(encode([{ title: 'a' }]))).toThrow('posts');
    expect(() => decodePosts(encode([{ title: 1, content: 'b' }]))).toThrow('posts');
  });
});

describe('partitionNewPosts', () => {
  it('skips posts that already exist', () => {
    const existing: Post[] = [{ title: 'a', content: 'b' }];
    const incoming: Post[] = [
      { title: 'a', content: 'b' },
      { title: 'c', content: 'd' },
    ];
    expect(partitionNewPosts(existing, incoming)).toEqual({
      toCreate: [{ title: 'c', content: 'd' }],
      skipped: 1,
    });
  });
  it('skips duplicates inside incoming', () => {
    const incoming: Post[] = [
      { title: 'a', content: 'b' },
      { title: 'a', content: 'b' },
    ];
    expect(partitionNewPosts([], incoming)).toEqual({
      toCreate: [{ title: 'a', content: 'b' }],
      skipped: 1,
    });
  });
  it('distinguishes pairs that share a title or content', () => {
    const incoming: Post[] = [
      { title: 'a', content: 'b' },
      { title: 'a', content: 'c' },
      { title: 'ab', content: '' },
      { title: 'a', content: 'b' },
    ];
    const result = partitionNewPosts([], incoming);
    expect(result.toCreate).toHaveLength(3);
    expect(result.skipped).toBe(1);
  });
});

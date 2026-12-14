import type { SearchSnippet } from '@theweave/api';
import type { Post } from './types';

export interface PostMatch<T> {
  item: T;
  /** Set when the search text occurs in the post's content. */
  snippet?: SearchSnippet;
}

/**
 * Finds the posts whose title or content contains `searchFilter`, ignoring case. The most
 * recent posts come first, by `lastModified` in milliseconds since the Unix epoch. Returns at
 * most `limit` matches. `snippetOf` gives the part of a text that contains `searchFilter`, as
 * `snippetAround` of `@theweave/api` does.
 */
export function matchPosts<T extends { post: Post; lastModified?: number }>(
  items: T[],
  searchFilter: string,
  limit: number,
  snippetOf: (text: string, searchFilter: string) => SearchSnippet | undefined,
): Array<PostMatch<T>> {
  const filter = searchFilter.toLowerCase();
  const matches: Array<PostMatch<T>> = [];
  for (const item of items) {
    const snippet = snippetOf(item.post.content, searchFilter);
    if (snippet) {
      matches.push({ item, snippet });
    } else if (item.post.title.toLowerCase().includes(filter)) {
      matches.push({ item });
    }
  }
  return matches
    .sort((a, b) => (b.item.lastModified ?? 0) - (a.item.lastModified ?? 0))
    .slice(0, limit);
}

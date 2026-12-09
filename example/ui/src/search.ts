import type { SearchSnippet } from '@theweave/api';
import type { Post } from './types';

export interface PostMatch<T> {
  item: T;
  /** Set when the search text occurs in the post's content. */
  snippet?: SearchSnippet;
}

/**
 * Finds the posts whose title or content contains `searchFilter`, ignoring case. Posts that
 * match in the title come first. Returns at most `limit` matches. `snippetOf` gives the part
 * of a text that contains `searchFilter`, as `snippetAround` of `@theweave/api` does.
 */
export function matchPosts<T extends { post: Post }>(
  items: T[],
  searchFilter: string,
  limit: number,
  snippetOf: (text: string, searchFilter: string) => SearchSnippet | undefined,
): Array<PostMatch<T>> {
  const filter = searchFilter.toLowerCase();
  const titleMatches: Array<PostMatch<T>> = [];
  const contentMatches: Array<PostMatch<T>> = [];
  for (const item of items) {
    const snippet = snippetOf(item.post.content, searchFilter);
    if (item.post.title.toLowerCase().includes(filter)) {
      titleMatches.push(snippet ? { item, snippet } : { item });
    } else if (snippet) {
      contentMatches.push({ item, snippet });
    }
  }
  return [...titleMatches, ...contentMatches].slice(0, limit);
}

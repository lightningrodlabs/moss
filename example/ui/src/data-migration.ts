import type { ToolDataExport } from '@theweave/api';
import type { Post } from './types';

const FORMAT_VERSION = '1';
const MIME_TYPE = 'application/json';

export function encodePosts(posts: Post[]): ToolDataExport {
  return {
    formatVersion: FORMAT_VERSION,
    mimeType: MIME_TYPE,
    bytes: new TextEncoder().encode(JSON.stringify(posts)),
  };
}

function isPost(value: unknown): value is Post {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.title === 'string' && typeof candidate.content === 'string';
}

export function decodePosts(data: ToolDataExport): Post[] {
  if (data.formatVersion !== FORMAT_VERSION) {
    throw new Error(`Unknown formatVersion '${data.formatVersion}'.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(data.bytes));
  } catch {
    throw new Error('The exported data is not valid JSON.');
  }
  if (!Array.isArray(parsed) || !parsed.every(isPost)) {
    throw new Error('The exported data is not an array of posts.');
  }
  return parsed.map(({ title, content }) => ({ title, content }));
}

function postKey(post: Post): string {
  return JSON.stringify([post.title, post.content]);
}

/**
 * Picks the incoming posts that do not exist yet, so that importing the same data twice
 * creates nothing the second time. Posts match on title and content, so two identical posts
 * count as one, which is acceptable for this example only.
 */
export function partitionNewPosts(
  existing: Post[],
  incoming: Post[],
): { toCreate: Post[]; skipped: number } {
  const seen = new Set(existing.map(postKey));
  const toCreate: Post[] = [];
  let skipped = 0;
  for (const post of incoming) {
    const key = postKey(post);
    if (seen.has(key)) {
      skipped += 1;
    } else {
      seen.add(key);
      toCreate.push(post);
    }
  }
  return { toCreate, skipped };
}

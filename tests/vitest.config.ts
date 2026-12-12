import { defineConfig, configDefaults } from 'vitest/config';

// why: the Playwright e2e specs under e2e/ are *.spec.ts and would be
// collected by Vitest's default glob, but they use Playwright's test()
// runner, not Vitest's. Exclude them so `yarn test` (tryorama) ignores
// them — they run separately via `yarn test:e2e` / `test:e2e:slow`.
const baseExclude = [...configDefaults.exclude, 'e2e/**'];

// why: CI runs the tryorama suite as parallel jobs, one per shard, selected by
// TRYORAMA_SHARD. Each named shard lists its files, balanced by their CI run
// time. The `rest` shard runs every file no named shard lists, so a new test
// file always runs somewhere. With TRYORAMA_SHARD unset, every file runs.
const SHARDS: Record<string, string[]> = {
  'membrane-steward': ['src/group/group/membrane_proof_steward.test.ts'],
  'membrane-core': [
    'src/group/group/membrane_proof.test.ts',
    'src/group/group/group_profile.test.ts',
  ],
};

function shardFiles(): { include?: string[]; exclude: string[] } {
  const shard = process.env.TRYORAMA_SHARD;
  if (!shard) return { exclude: baseExclude };
  if (shard === 'rest') return { exclude: [...baseExclude, ...Object.values(SHARDS).flat()] };
  const include = SHARDS[shard];
  if (!include) {
    throw new Error(
      `Unknown TRYORAMA_SHARD "${shard}". Use one of: ${[...Object.keys(SHARDS), 'rest'].join(', ')}`,
    );
  }
  return { include, exclude: baseExclude };
}

export default defineConfig({
  test: {
    // Each test file starts its own conductors, so files run one at a time.
    fileParallelism: false,
    testTimeout: 60 * 1_000 * 3, // 3  mins
    ...shardFiles(),
  },
});

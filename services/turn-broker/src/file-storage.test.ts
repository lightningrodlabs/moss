import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';

import { fileStorage } from './file-storage';
import { storageSuite } from './storage-suite';

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'broker-'));
  dirs.push(d);
  return d;
}
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

storageSuite('file', async () => {
  const clock = { now: 1_000_000 };
  return { storage: fileStorage(join(tempDir(), 'data.json'), () => clock.now), clock };
});

it('persists across instances and leaves no temp file behind', async () => {
  const dir = tempDir();
  const path = join(dir, 'data.json');
  const a = fileStorage(path);
  await a.putGroup({ id: 'g', token: 't', blocked: [], dailyQuotaPerAgent: 1 });
  await a.countMint('g', 'x', '2026-12-18');
  const b = fileStorage(path);
  expect((await b.getGroup('g'))?.token).toBe('t');
  expect(await b.usage('g', '2026-12-18')).toEqual({ x: 1 });
  expect(readdirSync(dir)).toEqual(['data.json']);
});

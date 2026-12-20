import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import { electronBinaryPresent } from './ensure-electron.mjs';

const dirs: string[] = [];
function electronDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'electron-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('electronBinaryPresent', () => {
  it('is true when path.txt names a file in dist', () => {
    expect(
      electronBinaryPresent(electronDir({ 'path.txt': 'electron', 'dist/electron': '' })),
    ).toBe(true);
  });

  it('is false without path.txt', () => {
    expect(electronBinaryPresent(electronDir({ 'package.json': '{}' }))).toBe(false);
  });

  it('is false when the file that path.txt names is missing', () => {
    expect(electronBinaryPresent(electronDir({ 'path.txt': 'electron' }))).toBe(false);
  });
});

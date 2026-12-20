import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(__dirname, 'check-esm-imports.mjs');

function runChecker(dir: string): { status: number; output: string } {
  try {
    const output = execFileSync(process.execPath, [SCRIPT, dir], { encoding: 'utf-8' });
    return { status: 0, output };
  } catch (e) {
    const err = e as { status: number; stdout?: string; stderr?: string };
    return { status: err.status, output: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

function makeDist(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'esm-imports-'));
  for (const [file, source] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), source);
  }
  return root;
}

describe('check-esm-imports', () => {
  it('passes when every relative import names an existing file', () => {
    const dir = makeDist({
      'index.js': "export * from './elements/a.js';\nimport './style.css';\n",
      'elements/a.js': "import { x } from '../context.js';\nimport { html } from 'lit';\n",
      'context.js': 'export const x = 1;\n',
      'style.css': '',
    });
    expect(runChecker(dir)).toEqual({ status: 0, output: expect.any(String) });
  });

  it('fails on a relative import without an extension', () => {
    const dir = makeDist({
      'elements/a.js': "import { x } from '../context';\n",
      'context.js': 'export const x = 1;\n',
    });
    const result = runChecker(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("elements/a.js: '../context'");
  });

  it('fails on export-from and dynamic imports that do not resolve', () => {
    const dir = makeDist({
      'index.js': "export { y } from './missing.js';\nconst m = import('./lazy');\n",
    });
    const result = runChecker(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("index.js: './missing.js'");
    expect(result.output).toContain("index.js: './lazy'");
  });

  it('ignores imports inside source maps and declaration files', () => {
    const dir = makeDist({
      'a.d.ts': "import { x } from './context';\n",
      'a.js.map': '{"sources":["from \'./context\'"]}',
    });
    expect(runChecker(dir).status).toBe(0);
  });
});

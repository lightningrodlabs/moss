import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadDevConfigModule } from './loadDevConfigModule';

describe('loadDevConfigModule', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weave-dev-config-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('returns the default export of a TypeScript config that uses types and relative imports', () => {
    fs.writeFileSync(
      path.join(dir, 'helper.ts'),
      `export interface Named { name: string }\nexport const groupName: string = 'Group A';\n`,
    );
    fs.writeFileSync(
      path.join(dir, 'weave.dev.config.ts'),
      [
        `import { groupName, type Named } from './helper';`,
        `const group: Named = { name: groupName };`,
        `export default { groups: [group], tools: [] as Named[] } satisfies { groups: Named[] };`,
      ].join('\n'),
    );

    const config = loadDevConfigModule(path.join(dir, 'weave.dev.config.ts'));

    expect(config).toEqual({ groups: [{ name: 'Group A' }], tools: [] });
  });

  it('resolves a relative path against the given working directory', () => {
    fs.writeFileSync(path.join(dir, 'cfg.ts'), `export default { groups: [] as string[] };`);

    expect(loadDevConfigModule('cfg.ts', dir)).toEqual({ groups: [] });
  });
});

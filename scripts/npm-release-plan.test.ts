import { describe, expect, it } from 'vitest';

import {
  formatPlan,
  lacksRepository,
  nextVersion,
  packageState,
  plannedBumps,
  shippedFieldsDiffer,
} from './npm-release-plan.mjs';

describe('packageState', () => {
  it('is publish when the version is not on npm', () => {
    expect(packageState({ published: null, changedFiles: null })).toBe('publish');
  });

  it('is up-to-date when nothing changed since the published commit', () => {
    expect(packageState({ published: { gitHead: 'abc' }, changedFiles: [] })).toBe('up-to-date');
  });

  it('is needs-bump when a watched file changed since the published commit', () => {
    expect(
      packageState({ published: { gitHead: 'abc' }, changedFiles: ['libs/api/src/api.ts'] }),
    ).toBe('needs-bump');
  });

  it('is unknown when npm has no gitHead or the commit is not in the local history', () => {
    expect(packageState({ published: { gitHead: null }, changedFiles: null })).toBe('unknown');
    expect(packageState({ published: { gitHead: 'abc' }, changedFiles: null })).toBe('unknown');
  });
});

describe('shippedFieldsDiffer', () => {
  const base = { name: 'x', version: '1.0.0', main: 'dist/index.js', dependencies: { a: '^1' } };

  it('ignores the version, scripts and devDependencies', () => {
    expect(
      shippedFieldsDiffer(base, {
        ...base,
        version: '1.0.1',
        scripts: { build: 'tsc' },
        devDependencies: { vitest: '^4' },
      }),
    ).toBe(false);
  });

  it('notices a changed dependency or entry point', () => {
    expect(shippedFieldsDiffer(base, { ...base, dependencies: { a: '^2' } })).toBe(true);
    expect(shippedFieldsDiffer(base, { ...base, main: 'dist/other.js' })).toBe(true);
  });
});

describe('lacksRepository', () => {
  const repository = { type: 'git', url: 'git+https://github.com/lightningrodlabs/moss.git' };

  it('accepts a repository url, as an object or a string', () => {
    expect(lacksRepository({ repository })).toBe(false);
    expect(lacksRepository({ repository: 'github:lightningrodlabs/moss' })).toBe(false);
  });

  it('flags a missing or empty repository url', () => {
    expect(lacksRepository({})).toBe(true);
    expect(lacksRepository({ repository: { type: 'git', url: '' } })).toBe(true);
  });
});

describe('nextVersion', () => {
  it('increases the prerelease number of a prerelease', () => {
    expect(nextVersion('0.7.0-rc.6')).toBe('0.7.0-rc.7');
    expect(nextVersion('0.16.0-rc.13')).toBe('0.16.0-rc.14');
  });

  it('increases the patch number of a release', () => {
    expect(nextVersion('0.1.1')).toBe('0.1.2');
  });
});

describe('plannedBumps', () => {
  const pkg = (
    name: string,
    dir: string,
    version: string,
    state: string,
    publishedVersions: string[] = [],
  ) => ({ name, dir, version, state, publishedVersions });

  it('bumps a library that needs it and leaves the others', () => {
    const bumps = plannedBumps(
      [
        pkg('@theweave/api', 'libs/api', '0.7.0-rc.6', 'needs-bump'),
        pkg('@theweave/utils', 'shared/utils', '0.7.0-rc.5', 'up-to-date'),
      ],
      '0.16.0-rc.13',
    );
    expect(bumps).toEqual([{ dir: 'libs/api', from: '0.7.0-rc.6', to: '0.7.0-rc.7' }]);
  });

  it('bumps Moss, the CLI and wdocker together when either of them needs it', () => {
    const bumps = plannedBumps(
      [
        pkg('@theweave/cli', 'cli', '0.16.0-rc.13', 'needs-bump'),
        pkg('@theweave/wdocker', 'wdocker', '0.16.0-rc.13', 'up-to-date'),
      ],
      '0.16.0-rc.13',
    );
    expect(bumps).toEqual([
      { dir: '.', from: '0.16.0-rc.13', to: '0.16.0-rc.14' },
      { dir: 'cli', from: '0.16.0-rc.13', to: '0.16.0-rc.14' },
      { dir: 'wdocker', from: '0.16.0-rc.13', to: '0.16.0-rc.14' },
    ]);
  });

  it('skips versions that are already on npm', () => {
    const bumps = plannedBumps(
      [
        pkg('@theweave/tool-library-client', 'shared/tool-library-client', '0.1.1', 'needs-bump', [
          '0.1.0',
          '0.1.1',
          '0.1.2',
        ]),
      ],
      '0.16.0-rc.13',
    );
    expect(bumps).toEqual([{ dir: 'shared/tool-library-client', from: '0.1.1', to: '0.1.3' }]);
  });

  it('skips Moss versions that are already on npm for the CLI or wdocker', () => {
    const bumps = plannedBumps(
      [
        pkg('@theweave/cli', 'cli', '0.16.0-rc.13', 'needs-bump', ['0.16.0-rc.13', '0.16.0-rc.14']),
        pkg('@theweave/wdocker', 'wdocker', '0.16.0-rc.13', 'up-to-date', ['0.16.0-rc.13']),
      ],
      '0.16.0-rc.13',
    );
    expect(bumps.map((b) => b.to)).toEqual(['0.16.0-rc.15', '0.16.0-rc.15', '0.16.0-rc.15']);
  });

  it('bumps nothing when nothing needs it', () => {
    expect(
      plannedBumps([pkg('@theweave/cli', 'cli', '0.16.0-rc.14', 'publish')], '0.16.0-rc.14'),
    ).toEqual([]);
  });
});

describe('formatPlan', () => {
  it('prints one line per package with its state and the changed files', () => {
    const text = formatPlan([
      {
        name: '@theweave/api',
        dir: 'libs/api',
        version: '0.7.0-rc.6',
        state: 'needs-bump',
        changedFiles: ['libs/api/src/api.ts', 'libs/api/src/search.ts'],
      },
      { name: '@theweave/utils', dir: 'shared/utils', version: '0.7.0-rc.5', state: 'up-to-date' },
    ]);
    expect(text).toContain('needs-bump  @theweave/api@0.7.0-rc.6');
    expect(text).toContain('    libs/api/src/api.ts');
    expect(text).toContain('up-to-date  @theweave/utils@0.7.0-rc.5');
  });

  it('notes a package without a repository url', () => {
    const text = formatPlan([
      {
        name: '@theweave/x',
        dir: 'x',
        version: '1.0.0',
        state: 'publish',
        missingRepository: true,
      },
    ]);
    expect(text).toContain('    package.json has no repository url');
  });

  it('shortens a long list of changed files', () => {
    const changedFiles = Array.from({ length: 12 }, (_, i) => `src/f${i}.ts`);
    const text = formatPlan([
      { name: '@theweave/cli', dir: 'cli', version: '1.0.0', state: 'needs-bump', changedFiles },
    ]);
    expect(text).toContain('    src/f4.ts');
    expect(text).not.toContain('    src/f5.ts');
    expect(text).toContain('    … and 7 more');
  });
});

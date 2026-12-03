import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const readPackage = (path: string): PackageJson =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf-8')) as PackageJson;

describe('cli electron version', () => {
  it('matches the Electron version the Moss app ships, so tool developers run the same runtime', () => {
    const root = readPackage('../package.json');
    const cli = readPackage('../cli/package.json');
    const appElectron = root.devDependencies?.electron ?? root.dependencies?.electron;
    const cliElectron = cli.dependencies?.electron ?? cli.devDependencies?.electron;
    expect(appElectron).toBeDefined();
    expect(cliElectron).toBe(appElectron);
  });
});

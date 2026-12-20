/**
 * Makes sure the Electron binary that `electron-vite dev` starts is on disk.
 *
 * The electron package downloads its binary in a postinstall step. A
 * `yarn install` that cannot reach the network, or one that skips scripts,
 * leaves the package without it, and `electron-vite dev` then fails with
 * "Electron uninstall". This runs the package's own download when the binary
 * is missing.
 */

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

/**
 * Whether the electron package in `electronDir` has its binary: `path.txt`
 * names the executable inside `dist/`, and that file exists.
 *
 * @param {string} electronDir
 * @returns {boolean}
 */
export function electronBinaryPresent(electronDir) {
  const pathFile = path.join(electronDir, 'path.txt');
  if (!fs.existsSync(pathFile)) return false;
  const executable = fs.readFileSync(pathFile, 'utf8').trim();
  return executable !== '' && fs.existsSync(path.join(electronDir, 'dist', executable));
}

function main() {
  const require = createRequire(import.meta.url);
  const electronDir = path.dirname(require.resolve('electron/package.json'));
  if (electronBinaryPresent(electronDir)) return;
  console.log('The Electron binary is missing; downloading it.');
  const result = spawnSync(process.execPath, ['install.js'], {
    cwd: electronDir,
    stdio: 'inherit',
  });
  if (result.status !== 0 || !electronBinaryPresent(electronDir)) {
    console.error(
      `Could not download the Electron binary. Run \`node install.js\` in ${electronDir} and read its error.`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();

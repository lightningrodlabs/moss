#!/usr/bin/env node
// Guards @theweave/cli publishes against shipping an incomplete package.
// `yarn build:cli` assembles cli/dist from build outputs scattered across the
// repo (out/, resources/, moss.config.json, ...), so a missing build step
// produces a tarball that installs fine but crashes at runtime. This check
// runs as the cli package's prepublishOnly hook and fails the publish if any
// runtime-required file is absent, or if the bundle loads a package that the
// cli manifest does not declare. The main bundle leaves most packages external,
// so an undeclared one resolves in the monorepo and is absent after
// `npm install @theweave/cli`.
//
// Usage: node scripts/check-cli-dist.mjs [cli-package-dir]
//        node scripts/check-cli-dist.mjs --print-required
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import url from 'node:url';

// Paths relative to the cli package root. Every entry is read by the CLI at
// startup or required for `weave` to launch at all.
const REQUIRED_FILES = [
  'cli.js',
  'defineConfig.js',
  'defineConfig.d.ts',
  'fetch-binaries.mjs',
  'binary-source.mjs',
  'dist/main/index.js',
  'dist/main/moss.config.json',
  'dist/main/holochain-checksums.json',
  // Read via top-level fs.readFileSync in src/main/customSchemes.ts — if
  // either is missing the main process dies on launch.
  'dist/applet-iframe/index.mjs',
  'dist/happ-iframe/index.mjs',
  'dist/main/resources/conductor-config.yaml',
  'dist/main/resources/default-apps/group.happ',
  'dist/preload/admin.js',
  'dist/preload/splashscreen.js',
  'dist/preload/selectmediasource.js',
  'dist/preload/walwindow.js',
  'dist/renderer/index.html',
  'dist/renderer/splashscreen.html',
  'dist/renderer/selectmediasource.html',
  'dist/renderer/walwindow.html',
];

// Packages the main process loads through a computed `require`, which the
// scan of literal `require("...")` calls cannot see.
const RUNTIME_LOADED_PACKAGES = ['@lightningrodlabs/flexaudio'];

const BUNDLE_DIRS = ['dist/main', 'dist/preload'];

function packageNameOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** Names of the external packages that the built bundles load. */
function requiredPackages(root) {
  const names = new Set(RUNTIME_LOADED_PACKAGES);
  for (const dir of BUNDLE_DIRS) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const file of fs.readdirSync(abs)) {
      if (!file.endsWith('.js')) continue;
      const source = fs.readFileSync(path.join(abs, file), 'utf-8');
      for (const match of source.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)) {
        const specifier = match[1];
        if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
        if (specifier.startsWith('node:') || builtinModules.includes(specifier)) continue;
        names.add(packageNameOf(specifier));
      }
    }
  }
  return [...names].sort();
}

function undeclaredPackages(root) {
  const manifestPath = path.join(root, 'package.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};
  const declared = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
  ]);
  return requiredPackages(root).filter((name) => !declared.has(name));
}

function main() {
  const arg = process.argv[2];
  if (arg === '--print-required') {
    console.log(REQUIRED_FILES.join('\n'));
    return;
  }
  const scriptDir = path.dirname(url.fileURLToPath(import.meta.url));
  const root = arg ?? path.join(scriptDir, '..', 'cli');
  const missing = REQUIRED_FILES.filter((file) => !fs.existsSync(path.join(root, file)));
  if (missing.length > 0) {
    console.error(`cli package at ${root} is missing required files:`);
    for (const file of missing) {
      console.error(`  ${file}`);
    }
    console.error('Run `yarn build` from the repo root to produce a complete cli/dist.');
    process.exit(1);
  }
  const undeclared = undeclaredPackages(root);
  if (undeclared.length > 0) {
    console.error(`cli package at ${root} loads packages that its package.json does not declare:`);
    for (const name of undeclared) {
      console.error(`  ${name}`);
    }
    console.error('Add them to "dependencies" in cli/package.json.');
    process.exit(1);
  }
  console.log(`cli package at ${root}: all ${REQUIRED_FILES.length} required files present.`);
}

main();

#!/usr/bin/env node
// Decides which @theweave/* packages a release must publish, and which ones
// changed since their published version without a version bump.
//
// npm records `gitHead`, the commit each version was published from. A package
// whose version is on npm is compared with that commit: if any file that goes
// into its tarball changed, the package needs a new version before the release.
//
// Usage: node scripts/npm-release-plan.mjs [--check | --publish-dirs | --bump]
//   (no flag)       print the plan
//   --check         print the plan; exit 1 if a package needs a bump or its
//                   state is unknown
//   --publish-dirs  print only the directories whose version is not on npm
//   --bump          write the next version of each package that needs one

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import semver from 'semver';

import { workspaceDirsByName } from './publish-staleness.mjs';

/**
 * @typedef {'publish' | 'up-to-date' | 'needs-bump' | 'unknown'} PackageState
 */

/**
 * The state of one package. `published` is null when its version is not on
 * npm. `changedFiles` is null when the published commit cannot be compared.
 *
 * @param {{ published: { gitHead: string | null } | null, changedFiles: string[] | null }} input
 * @returns {PackageState}
 */
export function packageState({ published, changedFiles }) {
  if (!published) return 'publish';
  if (!published.gitHead || !changedFiles) return 'unknown';
  return changedFiles.length > 0 ? 'needs-bump' : 'up-to-date';
}

/** The package.json fields that change what an installer gets. */
const SHIPPED_FIELDS = [
  'dependencies',
  'peerDependencies',
  'main',
  'module',
  'types',
  'exports',
  'files',
  'bin',
];

export function shippedFieldsDiffer(before, after) {
  return SHIPPED_FIELDS.some(
    (field) => JSON.stringify(before?.[field]) !== JSON.stringify(after?.[field]),
  );
}

/**
 * npm rejects a publish with provenance unless package.json names the
 * repository the build came from.
 */
export function lacksRepository(manifest) {
  const repository = manifest.repository;
  const repositoryUrl = typeof repository === 'string' ? repository : repository?.url;
  return !repositoryUrl;
}

/** A prerelease gets its next prerelease number, a release its next patch. */
export function nextVersion(version) {
  const next = semver.prerelease(version)
    ? semver.inc(version, 'prerelease')
    : semver.inc(version, 'patch');
  if (!next) throw new Error(`Not a semver version: ${version}`);
  return next;
}

/** The next version after `version` that npm does not have yet. */
export function nextUnpublishedVersion(version, publishedVersions) {
  const published = new Set(publishedVersions);
  let next = nextVersion(version);
  while (published.has(next)) next = nextVersion(next);
  return next;
}

/** The CLI and wdocker carry the Moss version, so they move with the root package.json. */
const MOSS_VERSIONED = new Set(['@theweave/cli', '@theweave/wdocker']);

/**
 * The version changes that make every `needs-bump` package publishable.
 *
 * @param {Array<{ name: string, dir: string, version: string, state: PackageState, publishedVersions?: string[] }>} packages
 * @param {string} mossVersion the version in the root package.json
 * @returns {Array<{ dir: string, from: string, to: string }>}
 */
export function plannedBumps(packages, mossVersion) {
  const bumps = [];
  for (const p of packages) {
    if (p.state === 'needs-bump' && !MOSS_VERSIONED.has(p.name)) {
      bumps.push({
        dir: p.dir,
        from: p.version,
        to: nextUnpublishedVersion(p.version, p.publishedVersions ?? []),
      });
    }
  }
  const mossPackages = packages.filter((p) => MOSS_VERSIONED.has(p.name));
  if (mossPackages.some((p) => p.state === 'needs-bump')) {
    const to = nextUnpublishedVersion(
      mossVersion,
      mossPackages.flatMap((p) => p.publishedVersions ?? []),
    );
    bumps.push({ dir: '.', from: mossVersion, to });
    for (const p of mossPackages) bumps.push({ dir: p.dir, from: p.version, to });
  }
  return bumps;
}

const SHOWN_FILES = 5;

export function formatPlan(packages) {
  const lines = [];
  for (const p of packages) {
    lines.push(`${p.state.padEnd(10)}  ${p.name}@${p.version}`);
    if (p.missingRepository) lines.push('    package.json has no repository url');
    const files = p.changedFiles ?? [];
    for (const file of files.slice(0, SHOWN_FILES)) lines.push(`    ${file}`);
    if (files.length > SHOWN_FILES) lines.push(`    … and ${files.length - SHOWN_FILES} more`);
  }
  return lines.join('\n');
}

const SCRIPT_DIR = path.dirname(url.fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(SCRIPT_DIR, '..');

/**
 * The paths whose content goes into a package's tarball. The CLI bundles the
 * whole Moss build, so it watches the app sources too.
 */
function watchedPaths(name, dir) {
  if (name === '@theweave/cli') {
    return [
      'cli',
      'src',
      'iframes',
      'libs',
      'shared',
      'resources',
      'moss.config.json',
      'holochain-checksums.json',
      'electron.vite.config.ts',
      'yarn.lock',
    ];
  }
  if (name === '@theweave/wdocker') {
    return [
      'wdocker',
      'moss.config.json',
      'holochain-checksums.json',
      'resources/conductor-config.yaml',
    ];
  }
  return [`${dir}/src`, `${dir}/tsconfig.json`];
}

/** Files that never reach a tarball, or that shippedFieldsDiffer compares instead. */
const EXCLUDED = [
  ':(exclude,glob)**/*.test.ts',
  ':(exclude,glob)**/*.test.tsx',
  ':(exclude,glob)**/*.test.mjs',
  ':(exclude,glob)**/README.md',
  ':(exclude,glob)**/package.json',
];

function git(args) {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf-8' });
}

function hasCommit(sha) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function readJsonAt(sha, file) {
  try {
    return JSON.parse(git(['show', `${sha}:${file}`]));
  } catch {
    return null;
  }
}

function changedFilesSince(gitHead, name, dir, manifest) {
  if (!gitHead || !hasCommit(gitHead)) return null;
  const files = git([
    'diff',
    '--name-only',
    gitHead,
    'HEAD',
    '--',
    ...watchedPaths(name, dir),
    ...EXCLUDED,
  ])
    .split('\n')
    .filter(Boolean);
  const manifestPath = `${dir}/package.json`;
  if (shippedFieldsDiffer(readJsonAt(gitHead, manifestPath), manifest)) files.push(manifestPath);
  return files;
}

/** The registry's record of `version`, or null, and every version npm has. */
async function fetchPublished(name, version) {
  const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`);
  if (response.status === 404) return { published: null, publishedVersions: [] };
  if (!response.ok) throw new Error(`npm registry answered ${response.status} for ${name}`);
  const body = await response.json();
  const entry = body.versions?.[version];
  return {
    published: entry ? { gitHead: entry.gitHead ?? null } : null,
    publishedVersions: Object.keys(body.versions ?? {}),
  };
}

function readManifest(dir) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, dir, 'package.json'), 'utf-8'));
}

async function buildPlan() {
  const packages = [];
  for (const [name, dir] of Object.entries(workspaceDirsByName())) {
    const manifest = readManifest(dir);
    if (manifest.private) continue;
    const { published, publishedVersions } = await fetchPublished(name, manifest.version);
    const changedFiles = published
      ? changedFilesSince(published.gitHead, name, dir, manifest)
      : null;
    packages.push({
      name,
      dir,
      version: manifest.version,
      state: packageState({ published, changedFiles }),
      changedFiles,
      publishedVersions,
      missingRepository: lacksRepository(manifest),
    });
  }
  return packages.sort((a, b) => a.name.localeCompare(b.name));
}

function writeVersion(dir, from, to) {
  const file = path.join(REPO_ROOT, dir, 'package.json');
  const text = fs.readFileSync(file, 'utf-8');
  const pattern = new RegExp(`("version":\\s*")${from.replace(/\./g, '\\.')}(")`);
  if (!pattern.test(text)) throw new Error(`${file} does not have version ${from}`);
  fs.writeFileSync(file, text.replace(pattern, `$1${to}$2`));
}

async function main(argv) {
  const plan = await buildPlan();

  if (argv.includes('--publish-dirs')) {
    console.log(
      plan
        .filter((p) => p.state === 'publish')
        .map((p) => p.dir)
        .join(' '),
    );
    return;
  }

  console.log(formatPlan(plan));

  if (argv.includes('--bump')) {
    const bumps = plannedBumps(plan, readManifest('.').version);
    for (const { dir, from, to } of bumps) {
      writeVersion(dir, from, to);
      console.log(`bumped ${dir === '.' ? 'Moss' : dir} ${from} -> ${to}`);
    }
    if (bumps.length === 0) console.log('Nothing needs a bump.');
    return;
  }

  if (argv.includes('--check')) {
    const missingRepository = plan.filter((p) => p.state === 'publish' && p.missingRepository);
    if (missingRepository.length > 0) {
      console.error(
        `\n${missingRepository.map((p) => p.name).join(', ')} has no repository url in package.json. npm rejects a publish with provenance without it.`,
      );
    }
    const blocked = plan.filter((p) => p.state === 'needs-bump' || p.state === 'unknown');
    if (blocked.length > 0) {
      console.error(
        `\n${blocked.map((p) => p.name).join(', ')} changed since the published version, or cannot be compared with it. Run \`yarn release:npm-plan --bump\`, commit the new versions, and run the release again.`,
      );
    }
    if (missingRepository.length > 0 || blocked.length > 0) process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

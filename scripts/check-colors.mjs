// Fails when UI source gains a literal color or uses an undefined color variable.
//
//   node scripts/check-colors.mjs            compare with scripts/color-baseline.json
//   node scripts/check-colors.mjs --update   write the current counts to the baseline
//   node scripts/check-colors.mjs --list     print every literal color with its place

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IGNORE_MARKER,
  THEME_DIR,
  compareWithBaseline,
  findLiteralColors,
  findUndefinedVariables,
  isScannedFile,
  themeReaches,
} from './check-colors-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'scripts', 'color-baseline.json');

const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  cwd: ROOT,
  encoding: 'utf-8',
  maxBuffer: 64 * 1024 * 1024,
});

const sources = {};
const themeTexts = [];
for (const file of listed.split('\n')) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) continue;
  if (isScannedFile(file)) sources[file] = fs.readFileSync(full, 'utf-8');
  else if (file.startsWith(THEME_DIR)) themeTexts.push(fs.readFileSync(full, 'utf-8'));
}

const colors = {};
for (const [file, text] of Object.entries(sources)) {
  const found = findLiteralColors(text);
  if (found.length > 0) colors[file] = found;
}
const counts = Object.fromEntries(Object.entries(colors).map(([f, found]) => [f, found.length]));
const total = Object.values(counts).reduce((a, b) => a + b, 0);

const mode = process.argv[2];

if (mode === '--list') {
  for (const [file, found] of Object.entries(colors)) {
    for (const { line, value } of found) console.log(`${file}:${line}  ${value}`);
  }
  console.log(`${total} literal colors in ${Object.keys(counts).length} files`);
  process.exit(0);
}

if (mode === '--update') {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(BASELINE, `${JSON.stringify({ files: sorted }, null, 2)}\n`);
  console.log(
    `Wrote ${total} literal colors in ${Object.keys(counts).length} files to the baseline.`,
  );
  process.exit(0);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf-8')).files;
const { grown, shrunk } = compareWithBaseline(counts, baseline);
const pick = (keep) => Object.fromEntries(Object.entries(sources).filter(([f]) => keep(f)));
const missing = [
  ...findUndefinedVariables(pick(themeReaches), themeTexts),
  ...findUndefinedVariables(pick((f) => !themeReaches(f))),
];

if (grown.length > 0) {
  console.error('These files gained literal colors:');
  for (const { file, baseline: allowed, count } of grown) {
    console.error(`  ${file}: ${count} (baseline ${allowed})`);
  }
  console.error(
    `Use a variable from ${THEME_DIR} or shared-styles.ts. ` +
      `If a color must stay fixed, add "${IGNORE_MARKER}: <reason>" in a comment on its line. ` +
      'To see each color, run: node scripts/check-colors.mjs --list',
  );
}
if (shrunk.length > 0) {
  console.error('These files lost literal colors, so the baseline must go down:');
  for (const { file, baseline: allowed, count } of shrunk) {
    console.error(`  ${file}: ${count} (baseline ${allowed})`);
  }
  console.error('Run: yarn check:colors --update, and commit scripts/color-baseline.json');
}
if (missing.length > 0) {
  console.error('These color variables have no definition:');
  for (const { file, line, name } of missing) console.error(`  ${file}:${line}  ${name}`);
}

if (grown.length + shrunk.length + missing.length > 0) process.exit(1);
console.log(
  `Colors match the baseline: ${total} literal colors in ${Object.keys(counts).length} files.`,
);

#!/usr/bin/env node
// Checks that every relative import in a built ESM package names a file that
// exists. Node ESM does not add file extensions, so `from '../context'` loads
// in a bundler but fails with ERR_MODULE_NOT_FOUND in Node, Vitest or SSR.
//
// Usage: node scripts/check-esm-imports.mjs <dist-dir> [<dist-dir> ...]
import fs from 'node:fs';
import path from 'node:path';

const SPECIFIER_PATTERNS = [
  /\b(?:import|export)\s[^'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]*)['"]/g,
  /\bimport\s*['"](\.{1,2}\/[^'"]*)['"]/g,
  /\bimport\(\s*['"](\.{1,2}\/[^'"]*)['"]\s*\)/g,
];

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return /\.(m?js)$/.test(entry.name) ? [full] : [];
  });
}

function unresolvedImports(file) {
  const source = fs.readFileSync(file, 'utf-8');
  const specifiers = new Set();
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of source.matchAll(pattern)) specifiers.add(match[1]);
  }
  return [...specifiers].filter((specifier) => {
    const target = path.resolve(path.dirname(file), specifier);
    return !(fs.existsSync(target) && fs.statSync(target).isFile());
  });
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: check-esm-imports.mjs <dist-dir> [<dist-dir> ...]');
  process.exit(2);
}

const problems = [];
for (const dir of dirs) {
  for (const file of jsFiles(dir)) {
    for (const specifier of unresolvedImports(file)) {
      problems.push(`${path.relative(dir, file)}: '${specifier}'`);
    }
  }
}

if (problems.length > 0) {
  console.error('Relative imports that Node ESM cannot resolve (add the .js extension):');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`check-esm-imports: all relative imports resolve in ${dirs.join(', ')}`);

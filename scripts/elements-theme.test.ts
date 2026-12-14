import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { THEME_COLOR_ROLES } from '../libs/api/src/theme';

const ELEMENTS_DIR = join(__dirname, '../libs/elements/src/elements');

const sources = readdirSync(ELEMENTS_DIR)
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file, text: readFileSync(join(ELEMENTS_DIR, file), 'utf8') }));

/** Every `var(--weave-color-<role>` use in a source, with what follows the role name. */
function weaveColorUses(text: string): { role: string; next: string }[] {
  return [...text.matchAll(/var\(\s*--weave-color-([a-z-]+)\s*(.)/g)].map((m) => ({
    role: m[1],
    next: m[2],
  }));
}

describe('@theweave/elements and the theme of the Tool', () => {
  it('reads theme colors in every element that draws a color', () => {
    for (const file of [
      'wal-embed.ts',
      'select-asset-menu.ts',
      'share-wal.ts',
      'wal-to-pocket.ts',
    ]) {
      const source = sources.find((s) => s.file === file);
      expect(source, file).toBeDefined();
      expect(weaveColorUses(source!.text).length, file).toBeGreaterThan(0);
    }
  });

  it('names only roles of the vocabulary', () => {
    const roles = new Set<string>(THEME_COLOR_ROLES);
    for (const { file, text } of sources) {
      for (const { role } of weaveColorUses(text)) {
        expect(roles.has(role), `${file}: ${role}`).toBe(true);
      }
    }
  });

  it('gives each theme color a fallback, because a host can send no theme', () => {
    for (const { file, text } of sources) {
      for (const { role, next } of weaveColorUses(text)) {
        expect(next, `${file}: ${role}`).toBe(',');
      }
    }
  });
});

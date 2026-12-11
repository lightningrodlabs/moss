import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..');
const renderer = path.join(root, 'src/renderer/src');
const MOSS_DIALOG = 'ui/moss-dialog.ts';

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [full] : [];
  });
}

// Every dialog of Moss is a moss-dialog, so that one component gives all of
// them the colors of the scheme, the close button and the close guards.
describe('dialogs', () => {
  it('only moss-dialog renders an sl-dialog', () => {
    const direct = sourceFiles(renderer)
      .filter((file) => fs.readFileSync(file, 'utf-8').includes('<sl-dialog'))
      .map((file) => path.relative(renderer, file));
    expect(direct).toEqual([MOSS_DIALOG]);
  });

  const source = fs.readFileSync(path.join(renderer, MOSS_DIALOG), 'utf-8');

  it('moss-dialog has a footer slot', () => {
    expect(source).toMatch(/<slot\s+name="footer"/);
  });

  it('moss-dialog has a mode that the user cannot close', () => {
    expect(source).toMatch(/attribute: 'no-close'/);
  });

  it('the close button asks before it closes, as Escape and the overlay do', () => {
    expect(source).toMatch(/requestClose\(\s*'close-button'/);
  });
});

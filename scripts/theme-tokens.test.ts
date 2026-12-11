import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseCustomProperties, resolveCustomProperties } from './check-colors-lib.mjs';

const css = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'renderer', 'src', 'theme', 'tokens.css'),
  'utf-8',
);
const declared = parseCustomProperties(css);
const resolved = resolveCustomProperties(css);

// The value each hue name had when components defined it themselves. A
// component that still uses a hue name must keep its look.
const HUE_NAMES: Record<string, string> = {
  '--moss-main-green': '#e0eed5',
  '--moss-light-green': '#f4fed6',
  '--moss-inactive-green': '#b7c3b0',
  '--moss-medium-green': '#85b46e',
  '--moss-fishy-green': '#bac9af',
  '--moss-dark-green': '#1c251e',
  '--moss-hint-green': '#324d47',
  '--moss-grey-green': '#4c6a39',
  '--moss-grey-light': '#e8e8e8',
  '--moss-grey-dark': '#757575',
  '--moss-dark-button': '#151a11',
  '--moss-purple': '#7461eb',
  '--moss-purple-semi-transparent': '#2d2941',
  '--moss-field-grey': '#f4f4f4',
};

describe('theme tokens', () => {
  it('keeps the value of every hue name', () => {
    for (const [name, value] of Object.entries(HUE_NAMES)) {
      expect(resolved[name], name).toBe(value);
    }
  });

  it('resolves every token to a color', () => {
    for (const [name, value] of Object.entries(resolved)) {
      expect(value, name).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    }
  });

  it('writes literal colors only in the palette', () => {
    for (const [name, value] of Object.entries(declared)) {
      if (name.startsWith('--moss-palette-')) continue;
      expect(value, name).toMatch(/^var\(--moss-palette-[a-z0-9-]+\)$/);
    }
  });

  it('defines the role tokens', () => {
    const roles = Object.keys(declared).filter((n) => n.startsWith('--moss-color-'));
    expect(roles.length).toBeGreaterThanOrEqual(20);
  });
});

describe('theme loading', () => {
  it('is loaded by every window of Moss', () => {
    const dir = path.join(__dirname, '..', 'src', 'renderer');
    const pages = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));
    expect(pages.length).toBeGreaterThanOrEqual(6);
    for (const page of pages) {
      expect(fs.readFileSync(path.join(dir, page), 'utf-8'), page).toContain(
        "import './src/theme/tokens.css';",
      );
    }
  });
});

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseCustomProperties,
  parseCustomPropertiesByRule,
  resolveCustomProperties,
} from './check-colors-lib.mjs';
import { defaultTheme } from '../src/renderer/src/theme/theme-library';
import { MOSS_ROLES } from '../src/renderer/src/theme/moss-roles';

const css = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'renderer', 'src', 'theme', 'tokens.css'),
  'utf-8',
);
const rules = parseCustomPropertiesByRule(css);
const DARK = ":root[data-moss-color-scheme='dark']";
const lightCss = css.slice(0, css.indexOf(DARK));
const declared = parseCustomProperties(lightCss);
const resolved = resolveCustomProperties(lightCss);
const palette = Object.fromEntries(
  Object.entries(resolved).filter(([name]) => name.startsWith('--moss-palette-')),
);
const resolveIn = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries({ ...declared, ...values }).map(([name]) => {
      let value: string | undefined = values[name] ?? declared[name];
      for (let i = 0; i < 20 && value?.startsWith('var('); i++) {
        const ref = /^var\((--[\w-]+)\)$/.exec(value)![1];
        value = values[ref] ?? declared[ref] ?? palette[ref];
      }
      return [name, value];
    }),
  );
const darkDeclared = rules[DARK] ?? {};
const lightRoles = resolveIn({});
const darkRoles = resolveIn(darkDeclared);

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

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
      // The frame takes the color of a role, which the dashboard replaces for a group theme.
      if (name === '--moss-frame-bg') {
        expect(value).toBe('var(--moss-color-app-bg)');
        continue;
      }
      expect(value, name).toMatch(/^var\(--moss-palette-[a-z0-9-]+\)$/);
    }
  });

  it('defines the role tokens', () => {
    const roles = Object.keys(declared).filter((n) => n.startsWith('--moss-color-'));
    expect(roles.length).toBeGreaterThanOrEqual(25);
  });

  // The shared widgets had these colors before they used roles. In the light
  // scheme they must look the same.
  it('gives the shared widget roles their former light values', () => {
    const expected: Record<string, string> = {
      '--moss-color-control-hover': '#e0eed5',
      '--moss-color-surface-muted': '#e8e8e8',
      '--moss-color-border-subtle': '#e8e8e8',
      '--moss-color-button-bg-disabled': '#4c6a39',
      '--moss-color-focus-ring': '#e0eed5',
      '--moss-color-panel': '#bac9af',
      '--moss-color-gradient-top': '#e0eed5',
      '--moss-color-gradient-bottom': '#f4f4f4',
      '--moss-color-nav-selected': '#ffffff',
    };
    for (const [name, value] of Object.entries(expected)) {
      expect(lightRoles[name], name).toBe(value);
    }
  });
});

describe('dark scheme', () => {
  const roles = Object.keys(declared).filter((n) => n.startsWith('--moss-color-'));

  it('gives every role a dark value', () => {
    expect(Object.keys(darkDeclared).sort()).toEqual(roles.sort());
  });

  it('changes only roles, and only to palette values', () => {
    for (const [name, value] of Object.entries(darkDeclared)) {
      expect(name).toMatch(/^--moss-color-/);
      expect(value, name).toMatch(/^var\(--moss-palette-[a-z0-9-]+\)$/);
    }
  });

  // Text on the backgrounds it is drawn on. The light scheme keeps today's
  // colors, so only the dark scheme is held to the minimum here.
  const TEXT_PAIRS: [string, string, number][] = [
    ['text', 'app-bg', 4.5],
    ['text', 'surface', 4.5],
    ['text', 'surface-raised', 4.5],
    ['text', 'surface-sunken', 4.5],
    ['text', 'surface-hover', 4.5],
    ['text', 'accent-subtle', 4.5],
    ['text', 'surface-muted', 4.5],
    ['text', 'control-hover', 4.5],
    ['text', 'panel', 4.5],
    ['text', 'gradient-top', 4.5],
    ['text', 'gradient-bottom', 4.5],
    ['text', 'nav-selected', 4.5],
    ['text-muted', 'app-bg', 4.5],
    ['text-muted', 'surface', 4.5],
    ['text-subtle', 'surface', 4.5],
    ['text-on-accent', 'button-bg', 4.5],
    ['text-on-accent', 'button-bg-hover', 4.5],
    ['text-on-accent', 'accent', 4.5],
    ['accent', 'surface', 4.5],
    ['success', 'surface', 4.5],
    ['warning', 'surface', 4.5],
    ['danger', 'surface', 4.5],
    ['border-strong', 'surface', 3],
  ];

  it('keeps text readable', () => {
    for (const [text, bg, min] of TEXT_PAIRS) {
      const ratio = contrast(darkRoles[`--moss-color-${text}`]!, darkRoles[`--moss-color-${bg}`]!);
      expect(ratio, `${text} on ${bg}`).toBeGreaterThanOrEqual(min);
    }
  });

  it('leaves the light values as they are', () => {
    expect(lightRoles['--moss-color-surface']).toBe('#ffffff');
    expect(darkRoles['--moss-color-surface']).not.toBe(lightRoles['--moss-color-surface']);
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

describe('date and time fields', () => {
  // A Shoelace input takes its colors from the roles. A component library with
  // its own color system would need a second mapping.
  it('do not come from Vaadin', () => {
    const pkg = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'renderer', 'package.json'),
      'utf-8',
    );
    expect(pkg).not.toContain('@vaadin/');
    const list = fs.readFileSync(
      path.join(
        __dirname,
        '..',
        'src',
        'renderer',
        'src',
        'groups',
        'elements',
        'members',
        'group-member-list.ts',
      ),
      'utf-8',
    );
    expect(list).toContain('type="datetime-local"');
  });
});

describe('group sidebar buttons', () => {
  // The tool buttons and the other sidebar buttons sit side by side, so their
  // selected and hover colors come from one role. In the dark scheme that hover
  // is too faint, so they share the tint of the icons in the left sidebar.
  const nav = path.join(__dirname, '..', 'src', 'renderer', 'src', 'app', 'navigation');

  for (const file of ['applet-sidebar-button.ts', 'group-area-sidebar.ts']) {
    it(`${file} uses the shared selected and hover colors`, () => {
      const src = fs.readFileSync(path.join(nav, file), 'utf-8');
      expect(src).toMatch(
        /\.btn:hover:not\(\.selected\) \{\s*background: color-mix\(in srgb, var\(--moss-color-nav-selected\) 52%, transparent\);/,
      );
      expect(src).toMatch(/\.selected \{\s*background: var\(--moss-color-nav-selected\);/);
      expect(src).toMatch(
        /:host-context\(html\[data-moss-color-scheme='dark'\]\) \.btn:hover:not\(\.selected\) \{\s*background: \$\{sidebarHoverTint\};/,
      );
      expect(src.match(/data-moss-color-scheme/g)).toHaveLength(1);
    });
  }
});

describe('native scrollbars', () => {
  // The root keeps color-scheme: light (see tokens.css), so Chromium draws
  // light scrollbars unless the dark scheme gives them colors.
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'renderer', 'src', 'theme', 'tokens.css'),
    'utf-8',
  );

  it('get dark colors in the dark scheme only', () => {
    const block = /html\[data-moss-color-scheme='dark'\]\s*\{([^}]*)\}/.exec(css);
    expect(block, 'dark scrollbar block').not.toBeNull();
    expect(block![1]).toMatch(
      /scrollbar-color:\s*var\(--moss-palette-dark-green-[0-9]+\)\s+transparent;/,
    );
    const outside = css.replace(block![0], '');
    expect(outside).not.toContain('scrollbar-color');
  });
});

describe('the Moss default theme', () => {
  // A part of the window that shows the default theme beside another theme
  // gets its colors from the theme definition, so both sources must agree.
  it.each([
    ['light', lightRoles],
    ['dark', darkRoles],
  ] as const)('has the %s values of tokens.css for every role', (scheme, roles) => {
    const tokens = defaultTheme().definition.schemes[scheme]!.color;
    const hex = (role: string): string => {
      const value = tokens[role].$value;
      if (typeof value === 'string') return hex(value.slice('{color.'.length, -1));
      const alpha =
        value.alpha === undefined
          ? ''
          : Math.round(value.alpha * 255)
              .toString(16)
              .padStart(2, '0');
      return `${value.hex}${alpha}`;
    };
    const fromTheme = Object.fromEntries(MOSS_ROLES.map((role) => [role, hex(role)]));
    const fromCss = Object.fromEntries(
      MOSS_ROLES.map((role) => [role, roles[`--moss-color-${role}`]]),
    );
    expect(fromTheme).toEqual(fromCss);
    const cssRoles = Object.keys(roles).filter((name) => name.startsWith('--moss-color-'));
    expect(cssRoles.sort()).toEqual(MOSS_ROLES.map((role) => `--moss-color-${role}`).sort());
  });
});

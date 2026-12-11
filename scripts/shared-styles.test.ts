import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseCustomPropertiesByRule } from './check-colors-lib.mjs';

const root = path.join(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf-8');

/** The rules of a stylesheet, as selector and body, without comments. */
function rules(source: string): { selector: string; body: string }[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim(),
    body: m[2],
  }));
}

/** Colors that do not come from a role token. */
function foreignColors(body: string): string[] {
  const found: string[] = [];
  for (const m of body.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g))
    found.push(m[0]);
  for (const m of body.matchAll(/:\s*(black|white)\s*;/g)) found.push(m[1]);
  for (const m of body.matchAll(/var\((--moss-(?!color-)[a-z-]+)/g)) found.push(m[1]);
  return found;
}

// The shared widgets of Moss. Their colors come only from role tokens, so they
// follow the color scheme. The sidebar sits on the dark app shell, which
// Phase 5 migrates, so its button keeps its colors until then.
const SHARED_WIDGET_STYLES = [
  'src/renderer/src/styles/buttons.ts',
  'src/renderer/src/styles/surfaces.ts',
  'src/renderer/src/styles/inputs.ts',
  'src/renderer/src/styles/controls.ts',
];
const KEPT_FOR_PHASE_5 = /^\.moss-sidebar-button/;

describe('shared widget styles', () => {
  for (const file of SHARED_WIDGET_STYLES) {
    it(`uses only role tokens in ${path.basename(file)}`, () => {
      const source = read(file);
      const sheet = source.slice(source.indexOf('css`') + 4, source.lastIndexOf('`'));
      for (const { selector, body } of rules(sheet)) {
        if (KEPT_FOR_PHASE_5.test(selector)) continue;
        expect(foreignColors(body), `${file} ${selector}`).toEqual([]);
      }
    });
  }
});

describe('Shoelace in the dark scheme', () => {
  const css = read('src/renderer/src/theme/shoelace.css');
  const byRule = parseCustomPropertiesByRule(css);
  const light = byRule['body'];
  const dark = byRule[":root[data-moss-color-scheme='dark'] body"];
  const STEPS = ['0', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

  it('reverses each Moss scale, as the Shoelace dark theme does', () => {
    for (const scale of ['primary', 'secondary', 'tertiary']) {
      STEPS.forEach((step, i) => {
        const mirror = STEPS[STEPS.length - 1 - i];
        expect(dark[`--sl-color-${scale}-${step}`], `${scale}-${step}`).toBe(
          light[`--sl-color-${scale}-${mirror}`],
        );
      });
    }
  });

  it('keeps the browser default text dark, for components not yet migrated', () => {
    // tokens.css, because every window loads it.
    expect(read('src/renderer/src/theme/tokens.css')).toMatch(
      /:root\.sl-theme-dark\s*\{\s*color-scheme:\s*light;/,
    );
  });

  it('is loaded after the light theme in every window that loads Shoelace', () => {
    const dir = path.join(root, 'src', 'renderer');
    for (const page of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(dir, page), 'utf-8');
      const lightAt = html.indexOf("import '@shoelace-style/shoelace/dist/themes/light.css';");
      if (lightAt < 0) continue;
      const darkAt = html.indexOf("import '@shoelace-style/shoelace/dist/themes/dark.css';");
      expect(darkAt, page).toBeGreaterThan(lightAt);
    }
  });
});

describe('the main window', () => {
  it('takes its background from the app background role', () => {
    const body = rules(read('src/renderer/index.html')).find(
      (r) => r.selector.endsWith('body') && /background/.test(r.body),
    );
    expect(body?.body).toMatch(/background:\s*var\(--moss-color-app-bg\)/);
  });
});

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { shoelaceRoleDeclarations } from './shoelace-roles';
import { MOSS_ROLES } from './moss-roles';

const declared = shoelaceRoleDeclarations.cssText;
const shoelaceLight = fs.readFileSync(
  path.join(__dirname, '../../../../node_modules/@shoelace-style/shoelace/dist/themes/light.css'),
  'utf8',
);

describe('the Shoelace scales on the Moss roles', () => {
  it('states every step of the neutral scale and of the four scales with a role', () => {
    const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
    for (const scale of ['neutral', 'primary', 'success', 'warning', 'danger']) {
      for (const step of scale === 'neutral' ? [0, ...steps, 1000] : steps) {
        expect(declared).toContain(`--sl-color-${scale}-${step}:`);
      }
    }
  });

  it('puts the surface at one end of the neutral scale and the text at the other', () => {
    expect(declared).toContain(
      '--sl-color-neutral-0: color-mix(in srgb, var(--moss-color-text) 0%, var(--moss-color-surface));',
    );
    expect(declared).toContain(
      '--sl-color-neutral-1000: color-mix(in srgb, var(--moss-color-text) 100%, var(--moss-color-surface));',
    );
  });

  it('fills a primary button with the accent', () => {
    expect(declared).toContain('--sl-color-primary-600: var(--moss-color-accent);');
  });

  it('uses only roles that Moss has', () => {
    const roles = [...declared.matchAll(/var\(--moss-color-([a-z-]+)\)/g)].map((m) => m[1]);
    expect(roles.length).toBeGreaterThan(0);
    for (const role of roles) expect(MOSS_ROLES).toContain(role);
  });

  it('states again each color that Shoelace derives from those scales', () => {
    const derived = [
      ...shoelaceLight.matchAll(
        /^\s*(--sl-[a-z-]+):\s*var\(--sl-color-(?:neutral|primary|success|warning|danger)-\d+\);/gm,
      ),
    ]
      .map((m) => m[1])
      .filter((name) => !name.startsWith('--sl-color-'));
    expect(derived.length).toBeGreaterThan(20);
    for (const name of derived) expect(declared).toContain(`${name}:`);
  });
});

import { css, unsafeCSS } from 'lit';
import { USER_THEME_ATTRIBUTE } from './theme-colors-cache.js';

/** On an element whose Shoelace components take their colors from the Moss roles set on it. */
export const SHOELACE_ROLES_ATTRIBUTE = 'data-moss-shoelace-roles';

const NEUTRAL_STEPS = [0, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 1000];
const ACCENT_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

/** A scale step between the surface (0) and the text (1000) of the theme. */
function neutral(step: number): string {
  return `--sl-color-neutral-${step}: color-mix(in srgb, var(--moss-color-text) ${step / 10}%, var(--moss-color-surface));`;
}

/**
 * A step of a scale around one role color: the color itself at 600, which is
 * the step Shoelace fills a button with, lighter steps toward the surface and
 * darker steps toward the text.
 */
function around(scale: string, role: string, step: number): string {
  const color = `var(--moss-color-${role})`;
  const value =
    step === 600
      ? color
      : step < 600
        ? `color-mix(in srgb, ${color} ${Math.round((step / 600) * 100)}%, var(--moss-color-surface))`
        : `color-mix(in srgb, var(--moss-color-text) ${Math.round(((step - 600) / 400) * 60)}%, ${color})`;
  return `--sl-color-${scale}-${step}: ${value};`;
}

/**
 * The colors that Shoelace derives from its scales. Shoelace computes them on
 * the root element, so an element that changes the scales must state them again.
 */
const DERIVED = `
  --sl-focus-ring-color: var(--sl-color-primary-600);
  --sl-input-background-color: var(--sl-color-neutral-0);
  --sl-input-background-color-hover: var(--sl-color-neutral-0);
  --sl-input-background-color-focus: var(--sl-color-neutral-0);
  --sl-input-background-color-disabled: var(--sl-color-neutral-100);
  --sl-input-border-color: var(--sl-color-neutral-300);
  --sl-input-border-color-hover: var(--sl-color-neutral-400);
  --sl-input-border-color-focus: var(--sl-color-primary-500);
  --sl-input-border-color-disabled: var(--sl-color-neutral-300);
  --sl-input-color: var(--sl-color-neutral-700);
  --sl-input-color-hover: var(--sl-color-neutral-700);
  --sl-input-color-focus: var(--sl-color-neutral-700);
  --sl-input-color-disabled: var(--sl-color-neutral-900);
  --sl-input-icon-color: var(--sl-color-neutral-500);
  --sl-input-icon-color-hover: var(--sl-color-neutral-600);
  --sl-input-icon-color-focus: var(--sl-color-neutral-600);
  --sl-input-placeholder-color: var(--sl-color-neutral-500);
  --sl-input-placeholder-color-disabled: var(--sl-color-neutral-600);
  --sl-input-focus-ring-color: color-mix(in srgb, var(--moss-color-accent) 40%, transparent);
  --sl-input-filled-background-color: var(--sl-color-neutral-100);
  --sl-input-filled-background-color-hover: var(--sl-color-neutral-100);
  --sl-input-filled-background-color-focus: var(--sl-color-neutral-100);
  --sl-input-filled-background-color-disabled: var(--sl-color-neutral-100);
  --sl-input-filled-color: var(--sl-color-neutral-800);
  --sl-input-filled-color-hover: var(--sl-color-neutral-800);
  --sl-input-filled-color-focus: var(--sl-color-neutral-700);
  --sl-input-filled-color-disabled: var(--sl-color-neutral-800);
  --sl-input-help-text-color: var(--sl-color-neutral-500);
  --sl-input-label-color: inherit;
  --sl-overlay-background-color: var(--moss-color-overlay);
  --sl-panel-background-color: var(--sl-color-neutral-0);
  --sl-panel-border-color: var(--sl-color-neutral-200);
  --sl-tooltip-background-color: var(--sl-color-neutral-800);
  --sl-tooltip-color: var(--sl-color-neutral-0);
`;

/** The declarations that put the Shoelace scales on the Moss roles of the same element. */
export const shoelaceRoleDeclarations = unsafeCSS(
  [
    ...NEUTRAL_STEPS.map(neutral),
    ...ACCENT_STEPS.map((step) => around('primary', 'accent', step)),
    ...ACCENT_STEPS.map((step) => around('success', 'success', step)),
    ...ACCENT_STEPS.map((step) => around('warning', 'warning', step)),
    ...ACCENT_STEPS.map((step) => around('danger', 'danger', step)),
    DERIVED,
  ].join('\n'),
);

/**
 * For a component that draws a theme of its own, on itself or on an element
 * of its shadow tree. The element carries SHOELACE_ROLES_ATTRIBUTE.
 */
export const shoelaceRoleStyles = css`
  [${unsafeCSS(SHOELACE_ROLES_ATTRIBUTE)}],
  :host([${unsafeCSS(SHOELACE_ROLES_ATTRIBUTE)}]) {
    ${shoelaceRoleDeclarations}
  }
`;

/**
 * Has the Shoelace components of a window follow a theme of the user that is
 * drawn on its root. The Moss default keeps the scales of the Shoelace theme.
 * The body states them too, because the Moss stylesheet sets scales there.
 */
export function installShoelaceRoles(doc: Document = document) {
  const sheet = new CSSStyleSheet();
  const root = `:root[${USER_THEME_ATTRIBUTE}]`;
  sheet.replaceSync(`${root}, ${root} body { ${shoelaceRoleDeclarations.cssText} }`);
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
}

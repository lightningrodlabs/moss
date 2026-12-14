import { THEME_COLOR_ROLES, vocabularyTheme, type ResolvedTheme } from '@theweave/api';

const mix = (a: string, b: string, share: number) => `color-mix(in srgb, ${a} ${share}%, ${b})`;

/**
 * The roles that Moss uses besides the vocabulary, and how each follows from
 * the vocabulary when a theme does not define it. A theme may define any of
 * them under the same name.
 */
const DERIVED_ROLES: Record<string, (c: Record<string, string>) => string | undefined> = {
  'surface-muted': (c) => c['surface-sunken'],
  'border-subtle': (c) => c.border,
  'control-hover': (c) => c['surface-hover'],
  'focus-ring': (c) => c['accent-subtle'],
  'button-bg-disabled': (c) => c['text-subtle'],
  panel: (c) => (c['app-bg'] && c.text ? mix(c['app-bg'], c.text, 85) : undefined),
  'gradient-top': (c) => c['app-bg'],
  'gradient-bottom': (c) => c['surface-sunken'],
  'nav-selected': (c) => c['surface-raised'] ?? c.surface,
};

/** The roles that only Moss uses. Tools never receive them. */
export const MOSS_ONLY_ROLES: readonly string[] = Object.keys(DERIVED_ROLES);

export const MOSS_ROLES: readonly string[] = [...THEME_COLOR_ROLES, ...MOSS_ONLY_ROLES];

/**
 * The color of every Moss role that a theme gives, directly or by derivation.
 * Roles that Moss does not know are left out.
 */
export function mossRoleColors(colors: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const role of THEME_COLOR_ROLES) {
    if (colors[role]) result[role] = colors[role];
  }
  for (const [role, derive] of Object.entries(DERIVED_ROLES)) {
    const value = colors[role] ?? derive(result);
    if (value) result[role] = value;
  }
  return result;
}

/** The theme as Moss applies it to its own elements. */
export function mossTheme(theme: ResolvedTheme): ResolvedTheme {
  return { ...theme, colors: mossRoleColors(theme.colors) };
}

/** The theme as Moss tells it to Tools. */
export const toolTheme = vocabularyTheme;

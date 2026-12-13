import { colorTokenFromHex, type ThemeDefinition, type ThemeTokens } from '@theweave/api';

/** Role to hex color, or to another role of the same scheme as `{color.<role>}`. */
type HexScheme = Record<string, string>;

const tokens = (scheme: HexScheme): ThemeTokens => ({
  color: Object.fromEntries(
    Object.entries(scheme).map(([role, value]) => [
      role,
      value.startsWith('{') ? { $value: value } : colorTokenFromHex(value),
    ]),
  ),
});

/**
 * The colors of tokens.css as a theme. It defines the roles of the vocabulary
 * and the roles that only Moss uses, so that Moss can draw one part of the
 * window in its default colors while another part has a different theme.
 * `scripts/theme-tokens.test.ts` keeps it equal to tokens.css.
 */
export const MOSS_DEFAULT_THEME: ThemeDefinition = {
  id: 'moss-default',
  name: 'Moss',
  description: 'The Moss default colors.',
  vocabulary: 1,
  schemes: {
    light: tokens({
      'app-bg': '#e0eed5',
      surface: '#ffffff',
      'surface-raised': '{color.surface}',
      'surface-sunken': '#f4f4f4',
      'surface-hover': '#f4fed6',
      text: '#151a11',
      'text-muted': '#666666',
      'text-subtle': '#757575',
      'text-on-accent': '#ffffff',
      border: '#dddddd',
      'border-strong': '#151a11',
      'button-bg': '#000000',
      'button-bg-hover': '#455b36',
      accent: '#7461eb',
      'accent-subtle': '#e6e3fc',
      success: '#2e7d32',
      warning: '#e65100',
      danger: '#cc4444',
      overlay: '#324d4781',
      shadow: '#00000026',
      'surface-muted': '#e8e8e8',
      'border-subtle': '#e8e8e8',
      'control-hover': '#e0eed5',
      'focus-ring': '#e0eed5',
      'button-bg-disabled': '#4c6a39',
      panel: '#bac9af',
      'gradient-top': '#e0eed5',
      'gradient-bottom': '#f4f4f4',
      'nav-selected': '#ffffff',
    }),
    dark: tokens({
      'app-bg': '#151a11',
      surface: '#1c251e',
      'surface-raised': '#26322a',
      'surface-sunken': '#10140d',
      'surface-hover': '#324d47',
      text: '#e0eed5',
      'text-muted': '#b7c3b0',
      'text-subtle': '#85907f',
      'text-on-accent': '#151a11',
      border: '#324d47',
      'border-strong': '#bac9af',
      'button-bg': '#e0eed5',
      'button-bg-hover': '#f4fed6',
      accent: '#9d90f7',
      'accent-subtle': '#2d2941',
      success: '#89d6aa',
      warning: '#ffb86b',
      danger: '#ff8a8a',
      overlay: '#000000a0',
      shadow: '#00000099',
      'surface-muted': '#26322a',
      'border-subtle': '#26322a',
      'control-hover': '#324d47',
      'focus-ring': '#324d47',
      'button-bg-disabled': '#85907f',
      panel: '#26322a',
      'gradient-top': '#26322a',
      'gradient-bottom': '#151a11',
      'nav-selected': '#324d47',
    }),
  },
};

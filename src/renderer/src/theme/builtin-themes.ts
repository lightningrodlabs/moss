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

/** A sample theme with both schemes. It defines only the roles of the vocabulary. */
const dusk: ThemeDefinition = {
  id: 'dusk',
  name: 'Dusk',
  description: 'Blue and violet. A sample theme.',
  vocabulary: 1,
  schemes: {
    light: tokens({
      'app-bg': '#e4e7f5',
      surface: '#ffffff',
      'surface-raised': '{color.surface}',
      'surface-sunken': '#f1f2f8',
      'surface-hover': '#e9ecfb',
      text: '#171a2b',
      'text-muted': '#5a5f78',
      'text-subtle': '#6e7390',
      'text-on-accent': '#ffffff',
      border: '#d5d8e6',
      'border-strong': '#171a2b',
      'button-bg': '#232845',
      'button-bg-hover': '#3b4372',
      accent: '#5b5bd6',
      'accent-subtle': '#e3e3fb',
      success: '#2e7d32',
      warning: '#c2410c',
      danger: '#c53030',
      overlay: '#1e224080',
      shadow: '#00000026',
    }),
    dark: tokens({
      'app-bg': '#12141f',
      surface: '#1a1d2c',
      'surface-raised': '#242839',
      'surface-sunken': '#0d0f18',
      'surface-hover': '#2d3350',
      text: '#e3e6f5',
      'text-muted': '#b3b8cf',
      'text-subtle': '#8389a3',
      'text-on-accent': '#12141f',
      border: '#2d3350',
      'border-strong': '#b3b8cf',
      'button-bg': '#e3e6f5',
      'button-bg-hover': '#ffffff',
      accent: '#a5a5f5',
      'accent-subtle': '#2a2b4d',
      success: '#89d6aa',
      warning: '#ffb86b',
      danger: '#ff8a8a',
      overlay: '#000000a0',
      shadow: '#00000099',
    }),
  },
};

/** A sample theme with a light scheme only. Moss draws its default colors in dark. */
const sand: ThemeDefinition = {
  id: 'sand',
  name: 'Sand',
  description: 'Warm paper tones. A sample theme with light colors only.',
  vocabulary: 1,
  schemes: {
    light: tokens({
      'app-bg': '#efe6d5',
      surface: '#fffdf8',
      'surface-raised': '{color.surface}',
      'surface-sunken': '#f6f0e4',
      'surface-hover': '#f7ecd3',
      text: '#2a2118',
      'text-muted': '#6b5d4d',
      'text-subtle': '#7a6b59',
      'text-on-accent': '#fffdf8',
      border: '#e0d5c1',
      'border-strong': '#2a2118',
      'button-bg': '#3a2c1e',
      'button-bg-hover': '#5c4630',
      accent: '#b4531a',
      'accent-subtle': '#f8e3d3',
      success: '#2e7d32',
      warning: '#b45309',
      danger: '#c53030',
      overlay: '#3a2c1e80',
      shadow: '#00000026',
    }),
  },
};

/**
 * Themes that the Library offers with no network, next to the themes of the
 * curation files. A user adds one to My Themes like any other.
 */
export const SAMPLE_THEME_DEFINITIONS: readonly ThemeDefinition[] = [dusk, sand];

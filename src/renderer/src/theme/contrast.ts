import type { ColorScheme } from '@theweave/api';
import { resolveLibraryTheme, type LibraryTheme } from './theme-library.js';

/** A text role on a background role, with the lowest contrast ratio that reads well (WCAG AA). */
export type ContrastPair = { text: string; background: string; min: number };

/** The pairs that a theme must keep readable: body text, hints, and text on buttons. */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  { text: 'text', background: 'surface', min: 4.5 },
  { text: 'text', background: 'app-bg', min: 4.5 },
  { text: 'text-muted', background: 'surface', min: 4.5 },
  { text: 'text-subtle', background: 'surface', min: 3 },
  { text: 'text-on-accent', background: 'button-bg', min: 4.5 },
  { text: 'text-on-accent', background: 'accent', min: 3 },
];

export type ContrastProblem = ContrastPair & { ratio: number };

/** The channels of an opaque sRGB color as Moss writes it, `rgb(R G B)`. */
function opaqueRgb(css: string | undefined): [number, number, number] | undefined {
  const match =
    css && /^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?\)$/.exec(css);
  if (!match || (match[4] !== undefined && Number(match[4]) < 1)) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) => {
    const v = channel / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The WCAG contrast ratio of two CSS colors. Undefined if one of them is not
 * an opaque sRGB color, because the ratio then depends on what lies behind
 * it or on the screen.
 */
export function contrastRatio(text: string | undefined, background: string | undefined) {
  const fg = opaqueRgb(text);
  const bg = opaqueRgb(background);
  if (!fg || !bg) return undefined;
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** The pairs of a theme that are hard to read in a scheme. Empty if the theme lacks the scheme. */
export function themeContrastProblems(theme: LibraryTheme, scheme: ColorScheme): ContrastProblem[] {
  const colors = resolveLibraryTheme(theme, scheme)?.colors;
  if (!colors) return [];
  const problems: ContrastProblem[] = [];
  for (const pair of CONTRAST_PAIRS) {
    const ratio = contrastRatio(colors[pair.text], colors[pair.background]);
    if (ratio !== undefined && ratio < pair.min) {
      problems.push({ ...pair, ratio: Math.round(ratio * 100) / 100 });
    }
  }
  return problems;
}

/** Whether a theme is hard to read in any scheme it has. */
export function hasContrastProblem(theme: LibraryTheme): boolean {
  return (['light', 'dark'] as const).some(
    (scheme) => themeContrastProblems(theme, scheme).length > 0,
  );
}

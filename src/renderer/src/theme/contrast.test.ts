import { describe, expect, it } from 'vitest';
import { colorTokenFromHex } from '@theweave/api';
import { contrastRatio, hasContrastProblem, themeContrastProblems } from './contrast';
import { cloneTheme } from './theme-authoring';
import { defaultTheme } from './theme-library';

const withLight = (colors: Record<string, string>) => {
  const theme = cloneTheme(defaultTheme(), 'Test', () => 'test');
  delete theme.definition.schemes.dark;
  for (const [role, hex] of Object.entries(colors)) {
    theme.definition.schemes.light!.color[role] = colorTokenFromHex(hex);
  }
  return theme;
};

describe('contrastRatio', () => {
  it('gives the WCAG ratio of two opaque colors, in either order', () => {
    expect(contrastRatio('rgb(0 0 0)', 'rgb(255 255 255)')).toBeCloseTo(21, 5);
    expect(contrastRatio('rgb(255 255 255)', 'rgb(0 0 0)')).toBeCloseTo(21, 5);
    expect(contrastRatio('rgb(119 119 119)', 'rgb(255 255 255)')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('rgb(10 10 10)', 'rgb(10 10 10)')).toBeCloseTo(1, 5);
  });

  it('gives nothing for a color that it cannot compute', () => {
    expect(contrastRatio('rgb(0 0 0 / 0.5)', 'rgb(255 255 255)')).toBeUndefined();
    expect(contrastRatio('oklch(0.5 0.1 200)', 'rgb(255 255 255)')).toBeUndefined();
    expect(contrastRatio(undefined, 'rgb(255 255 255)')).toBeUndefined();
    expect(contrastRatio('rgb(0 0 0 / 1)', 'rgb(255 255 255)')).toBeCloseTo(21, 5);
  });
});

describe('themeContrastProblems', () => {
  it('finds none in the Moss default', () => {
    expect(themeContrastProblems(defaultTheme(), 'light')).toEqual([]);
    expect(themeContrastProblems(defaultTheme(), 'dark')).toEqual([]);
    expect(hasContrastProblem(defaultTheme())).toBe(false);
  });

  it('names each pair that is hard to read, with its ratio', () => {
    const theme = withLight({ text: '#888888', surface: '#999999' });
    const problems = themeContrastProblems(theme, 'light');
    expect(problems.map((p) => `${p.text} on ${p.background}`)).toContain('text on surface');
    const pair = problems.find((p) => p.text === 'text' && p.background === 'surface')!;
    expect(pair.min).toBe(4.5);
    expect(pair.ratio).toBeLessThan(1.5);
    expect(hasContrastProblem(theme)).toBe(true);
  });

  it('gives no warning for a pair with a color that has alpha', () => {
    const theme = withLight({ text: '#88888880', surface: '#999999', 'app-bg': '#999999' });
    const problems = themeContrastProblems(theme, 'light');
    expect(problems.filter((p) => p.text === 'text')).toEqual([]);
  });

  it('is empty for a scheme that the theme lacks', () => {
    expect(themeContrastProblems(withLight({}), 'dark')).toEqual([]);
  });
});

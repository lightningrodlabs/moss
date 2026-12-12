/**
 * Compares what the UI painted in the light and in the dark color scheme.
 * This module has no browser or Playwright dependency, so unit tests can run it.
 */

export type ColorScheme = 'light' | 'dark';

/** What one visible element painted, as read from its computed style. */
export interface PaintRecord {
  /** Where the element is, from the document body down through shadow roots. */
  path: string;
  tag: string;
  /** Whether the element holds text of its own. */
  hasText: boolean;
  color: string;
  /** The element's own background color. */
  background: string;
  /** The opaque color behind the element's content. */
  effectiveBackground: string;
  /** The colors of the borders that have a width. */
  borders: string[];
  /** For SVG shapes: the fill and stroke colors, if any. */
  fill: string | null;
  stroke: string | null;
  /** In CSS pixels. */
  fontSize: number;
  bold: boolean;
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Reads a computed color value. Gives null for a value that is not a color. */
export function parseColor(value: string): Rgba | null {
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(
    value,
  );
  if (rgb) {
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] === undefined ? 1 : +rgb[4] };
  }
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(
    value,
  );
  if (srgb) {
    const channel = (v: string) => Math.round(+v * 255);
    return {
      r: channel(srgb[1]),
      g: channel(srgb[2]),
      b: channel(srgb[3]),
      a: srgb[4] === undefined ? 1 : +srgb[4],
    };
  }
  return null;
}

function luminance({ r, g, b }: Rgba): number {
  const linear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

/** The WCAG contrast ratio of a text color on an opaque background. */
export function contrastRatio(text: string, background: string): number {
  const bg = parseColor(background);
  const fg = parseColor(text);
  if (!bg || !fg) return NaN;
  const [hi, lo] = [luminance(over(fg, bg)), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** An element that may keep its paint in both schemes, and why. */
export interface AllowRule {
  pattern: RegExp;
  reason: string;
}

export interface UnchangedPaint {
  path: string;
  tag: string;
  /** Which parts of the element looked the same in both schemes. */
  paints: string[];
}

export interface LowContrast {
  path: string;
  tag: string;
  scheme: ColorScheme;
  ratio: number;
  needs: number;
  color: string;
  background: string;
}

const isVisibleColor = (value: string | null): value is string => {
  const parsed = value === null ? null : parseColor(value);
  return parsed !== null && parsed.a > 0;
};

/** The parts of an element that put color on the screen, with their values. */
function paintOf(r: PaintRecord): Record<string, string> {
  const paint: Record<string, string> = {};
  if (r.hasText) {
    paint['text'] = r.color;
    paint['effective-background'] = r.effectiveBackground;
  }
  if (isVisibleColor(r.background)) paint['background'] = r.background;
  const borders = r.borders.filter(isVisibleColor);
  if (borders.length > 0) paint['border'] = borders.join(' ');
  if (isVisibleColor(r.fill)) paint['fill'] = r.fill;
  if (isVisibleColor(r.stroke)) paint['stroke'] = r.stroke;
  return paint;
}

/** WCAG AA: large text is 24px, or 18.66px and bold. */
function neededContrast(r: PaintRecord): number {
  return r.fontSize >= 24 || (r.bold && r.fontSize >= 18.66) ? 3 : 4.5;
}

/**
 * Compares the records of one capture point in both schemes.
 *
 * `unchanged` holds the elements whose whole paint is the same in light and
 * dark: they do not follow the scheme. `lowContrast` holds text that is hard
 * to read in one scheme.
 */
export function compareSchemes(
  light: PaintRecord[],
  dark: PaintRecord[],
  allow: AllowRule[] = [],
): { unchanged: UnchangedPaint[]; lowContrast: LowContrast[] } {
  const darkByPath = new Map(dark.map((r) => [r.path, r]));
  const unchanged: UnchangedPaint[] = [];
  const lowContrast: LowContrast[] = [];
  for (const l of light) {
    const d = darkByPath.get(l.path);
    if (!d) continue;

    const lightPaint = paintOf(l);
    const darkPaint = paintOf(d);
    const parts = Object.keys(lightPaint);
    const same =
      parts.length > 0 &&
      parts.length === Object.keys(darkPaint).length &&
      parts.every((part) => lightPaint[part] === darkPaint[part]);
    if (same && !allow.some((rule) => rule.pattern.test(l.path))) {
      unchanged.push({ path: l.path, tag: l.tag, paints: parts });
    }

    for (const [scheme, r] of [
      ['light', l],
      ['dark', d],
    ] as [ColorScheme, PaintRecord][]) {
      if (!r.hasText) continue;
      const ratio = contrastRatio(r.color, r.effectiveBackground);
      const needs = neededContrast(r);
      if (ratio < needs) {
        lowContrast.push({
          path: r.path,
          tag: r.tag,
          scheme,
          ratio: Math.round(ratio * 100) / 100,
          needs,
          color: r.color,
          background: r.effectiveBackground,
        });
      }
    }
  }
  return { unchanged, lowContrast };
}

/**
 * The custom elements that the sources define and no capture point rendered.
 * They are the places that the tour does not look at yet.
 */
export function findUnrenderedElements(
  sources: string[],
  renderedTags: Iterable<string>,
): string[] {
  const rendered = new Set(renderedTags);
  const defined = new Set<string>();
  for (const source of sources) {
    for (const m of source.matchAll(/@customElement\(\s*['"]([a-z0-9-]+)['"]\s*\)/g)) {
      defined.add(m[1]);
    }
  }
  return [...defined].filter((tag) => !rendered.has(tag)).sort();
}

/**
 * A path without ids and classes: tags and positions only. Ids can hold
 * hashes that differ per run, and classes change with state, so this form
 * names the same element in every run.
 */
export function stablePath(path: string): string {
  return path
    .split(' > ')
    .map((step) => {
      // A host step ends with the shadow root marker.
      const shadow = step.endsWith(' >>') ? ' >>' : '';
      const m = /^([a-z0-9-]+).*:(\d+)$/.exec(step.slice(0, step.length - shadow.length));
      return m ? `${m[1]}:${m[2]}${shadow}` : step;
    })
    .join(' > ');
}

/** The findings that a run may have without a failure. */
export interface AuditBaseline {
  /** Stable paths of the texts with low contrast in the light scheme. */
  lowContrastLight: string[];
  /** Custom elements that no capture point renders. */
  unrendered: string[];
  /** The screen states that the tour looks at. A run that misses one fails. */
  capturePoints: string[];
}

export function toAuditBaseline(report: {
  lowContrast: Pick<LowContrast, 'path' | 'scheme'>[];
  unrendered: string[];
  capturePoints: string[];
}): AuditBaseline {
  const light = report.lowContrast
    .filter((l) => l.scheme === 'light')
    .map((l) => stablePath(l.path));
  return {
    lowContrastLight: [...new Set(light)].sort(),
    unrendered: [...report.unrendered].sort(),
    capturePoints: [...new Set(report.capturePoints)].sort(),
  };
}

/**
 * What a run has that its baseline does not, and the reverse.
 * `newLowContrast`, `newUnrendered` and `missingPoints` are regressions.
 * The other lists are progress, and the baseline can take them in.
 */
export function compareWithAuditBaseline(current: AuditBaseline, baseline: AuditBaseline) {
  const minus = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
  return {
    newLowContrast: minus(current.lowContrastLight, baseline.lowContrastLight),
    fixedLowContrast: minus(baseline.lowContrastLight, current.lowContrastLight),
    newUnrendered: minus(current.unrendered, baseline.unrendered),
    nowRendered: minus(baseline.unrendered, current.unrendered),
    missingPoints: minus(baseline.capturePoints, current.capturePoints),
    newPoints: minus(current.capturePoints, baseline.capturePoints),
  };
}

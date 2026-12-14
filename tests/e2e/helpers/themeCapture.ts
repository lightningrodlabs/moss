import path from 'node:path';
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import type { CapturePoint, TourConsumer } from './tour';
import {
  compareSchemes,
  compareWithAuditBaseline,
  countByComponent,
  findUnrenderedElements,
  loudTheme,
  toAuditBaseline,
  type AuditBaseline,
  type AllowRule,
  type ColorScheme,
  type LowContrast,
  type PaintRecord,
  type UnchangedPaint,
} from './themeAuditReport';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

/** Where the theme run writes its screenshots and its report. */
export const THEME_AUDIT_DIR =
  process.env.MOSS_THEME_AUDIT_DIR ?? path.join(REPO_ROOT, 'test-results-e2e', 'theme-audit');

/**
 * The findings that the tour accepts. A run fails on a finding that is not
 * in this file. Run with MOSS_THEME_AUDIT_UPDATE=1 to write the file anew.
 */
export const THEME_AUDIT_BASELINE = path.join(
  REPO_ROOT,
  'tests',
  'e2e',
  'theme-audit-baseline.json',
);

const SCHEMES: ColorScheme[] = ['light', 'dark'];

/** Time for a scheme change to reach every component and for color transitions to end. */
const SCHEME_SETTLE_MS = 350;

/**
 * Elements that may look the same in both schemes. Each rule needs a reason
 * that holds for every element it matches.
 */
const ALLOW: AllowRule[] = [];

interface PagePaint {
  records: PaintRecord[];
  /** Every custom element tag in the page, visible or not. */
  customElements: string[];
}

/**
 * Reads what every visible element paints. Runs inside the page, so it can
 * use nothing from this module.
 */
function collectPaint(): PagePaint {
  type Rgba = [number, number, number, number];
  const parse = (value: string): Rgba | null => {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(
      value,
    );
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    // Chromium reports the result of color-mix() in this form, with channels from 0 to 1.
    const mixed =
      /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.e-]+))?\s*\)$/.exec(
        value,
      );
    return mixed
      ? [+mixed[1] * 255, +mixed[2] * 255, +mixed[3] * 255, mixed[4] === undefined ? 1 : +mixed[4]]
      : null;
  };
  const over = (top: Rgba, bottom: Rgba): Rgba => [
    top[0] * top[3] + bottom[0] * (1 - top[3]),
    top[1] * top[3] + bottom[1] * (1 - top[3]),
    top[2] * top[3] + bottom[2] * (1 - top[3]),
    1,
  ];
  const css = (c: Rgba) => `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;

  const records: PaintRecord[] = [];
  const customElements = new Set<string>();
  const viewport = { width: window.innerWidth, height: window.innerHeight };

  const step = (el: Element, index: number): string => {
    const id = el.id ? `#${el.id}` : '';
    const classes = typeof el.className === 'string' ? el.className.trim() : '';
    const cls = classes ? `.${classes.split(/\s+/).join('.')}` : '';
    return `${el.localName}${id}${cls}:${index}`;
  };

  const walk = (el: Element, parentPath: string, index: number, backdrop: Rgba) => {
    const tag = el.localName;
    if (tag.includes('-')) customElements.add(tag);
    if (tag === 'iframe' || tag === 'script' || tag === 'style' || tag === 'template') return;

    const style = getComputedStyle(el);
    if (style.display === 'none') return;
    const here = parentPath ? `${parentPath} > ${step(el, index)}` : step(el, index);

    const own = parse(style.backgroundColor);
    const effective = own && own[3] > 0 ? over(own, backdrop) : backdrop;

    const rect = el.getBoundingClientRect();
    const onScreen =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < viewport.width &&
      rect.top < viewport.height;
    if (onScreen && style.visibility === 'visible' && +style.opacity > 0) {
      const hasText = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0,
      );
      const borders = (['Top', 'Right', 'Bottom', 'Left'] as const)
        .filter((side) => parseFloat(style[`border${side}Width`]) > 0)
        .map((side) => style[`border${side}Color`]);
      const isShape = el instanceof SVGGeometryElement || tag === 'text';
      records.push({
        path: here,
        tag,
        hasText,
        color: style.color,
        background: style.backgroundColor,
        effectiveBackground: css(effective),
        borders: [...new Set(borders)],
        fill: isShape && style.fill !== 'none' ? style.fill : null,
        stroke: isShape && style.stroke !== 'none' ? style.stroke : null,
        fontSize: parseFloat(style.fontSize),
        bold: +style.fontWeight >= 700,
      });
    }

    // Follow what is drawn: a shadow root in place of the host's own children,
    // and the assigned elements in place of a slot's fallback.
    let children: Element[];
    let prefix = here;
    if (el.shadowRoot) {
      children = [...el.shadowRoot.children];
      prefix = `${here} >>`;
    } else if (el instanceof HTMLSlotElement && el.assignedElements().length > 0) {
      children = el.assignedElements();
    } else {
      children = [...el.children];
    }
    children.forEach((child, i) => walk(child, prefix, i, effective));
  };

  const page = parse(getComputedStyle(document.documentElement).backgroundColor);
  const canvas: Rgba = page && page[3] > 0 ? over(page, [255, 255, 255, 1]) : [255, 255, 255, 1];
  walk(document.body, '', 0, canvas);
  return { records, customElements: [...customElements] };
}

function readSources(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) readSources(full, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(fs.readFileSync(full, 'utf-8'));
    }
  }
  return out;
}

/**
 * Sets the Moss color scheme setting to System, through the same storage key
 * and event that Settings > Appearance uses, so that the emulated system
 * scheme decides how Moss draws.
 */
async function followSystemScheme(page: Page) {
  await page.evaluate(() => {
    window.localStorage.setItem('moss-color-scheme', 'system');
    window.dispatchEvent(new Event('moss-color-scheme-change'));
  });
}

async function setScheme(page: Page, scheme: ColorScheme | null) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.waitForTimeout(SCHEME_SETTLE_MS);
}

/**
 * Draws Moss in a theme as the user's theme, through the same storage key and
 * event that Settings > Appearance uses. Gives the stored value it replaced.
 */
async function setUserTheme(page: Page, theme: string | null): Promise<string | null> {
  const before = await page.evaluate((value) => {
    const old = window.localStorage.getItem('moss-theme');
    if (value === null) window.localStorage.removeItem('moss-theme');
    else window.localStorage.setItem('moss-theme', value);
    window.dispatchEvent(new Event('moss-theme-change'));
    return old;
  }, theme);
  await page.waitForTimeout(SCHEME_SETTLE_MS);
  return before;
}

/** The findings of a run, with the capture points where each one shows. */
export interface ThemeReport {
  capturePoints: string[];
  /** Elements that do not follow the scheme. */
  unchanged: (UnchangedPaint & { points: string[] })[];
  /** Text that is hard to read. */
  lowContrast: (LowContrast & { points: string[] })[];
  /** Elements that look the same in the Moss default and in the loud test theme. */
  ignoresTheme: (UnchangedPaint & { points: string[] })[];
  /** How many of those each component draws. */
  ignoresThemeByComponent: { component: string; count: number }[];
  /** Custom elements that no capture point rendered. */
  unrendered: string[];
}

/**
 * Looks at each capture point in the light scheme, in the dark scheme, and in
 * the light scheme with a loud test theme: one PNG for each, and a record of
 * what every element painted. At the end it writes `report.json` with the
 * elements that do not follow the scheme, the elements that do not follow the
 * theme, the text that is hard to read, and the components that the tour
 * never showed.
 */
export function themeConsumer(): TourConsumer {
  const paints = new Map<string, Partial<Record<ColorScheme | 'loud', PaintRecord[]>>>();
  const rendered = new Set<string>();

  return {
    async visit({ name, page, target, clip }: CapturePoint) {
      const perScheme: Partial<Record<ColorScheme | 'loud', PaintRecord[]>> = {};
      await followSystemScheme(page);
      for (const scheme of SCHEMES) {
        await setScheme(page, scheme);
        const dir = path.join(THEME_AUDIT_DIR, scheme);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${name}.png`);
        if (target) await target.screenshot({ path: file });
        else await page.screenshot({ path: file, clip });
        const applied = await page.evaluate(() =>
          document.documentElement.getAttribute('data-moss-color-scheme'),
        );
        if (applied !== scheme) {
          throw new Error(`[theme-audit] ${name}: Moss drew ${applied}, not ${scheme}`);
        }
        const paint = await page.evaluate(collectPaint);
        perScheme[scheme] = paint.records;
        paint.customElements.forEach((tag) => rendered.add(tag));
      }
      await setScheme(page, 'light');
      const userTheme = await setUserTheme(page, JSON.stringify(loudTheme()));
      try {
        const dir = path.join(THEME_AUDIT_DIR, 'loud');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${name}.png`);
        if (target) await target.screenshot({ path: file });
        else await page.screenshot({ path: file, clip });
        perScheme.loud = (await page.evaluate(collectPaint)).records;
      } finally {
        await setUserTheme(page, userTheme);
      }
      await setScheme(page, null);
      paints.set(name, perScheme);
    },

    async finish() {
      const unchanged = new Map<string, UnchangedPaint & { points: string[] }>();
      const lowContrast = new Map<string, LowContrast & { points: string[] }>();
      const ignoresTheme = new Map<string, UnchangedPaint & { points: string[] }>();
      for (const [name, { light, dark, loud }] of paints) {
        if (!light || !dark) continue;
        for (const u of loud ? compareSchemes(light, loud, ALLOW).unchanged : []) {
          const entry = ignoresTheme.get(u.path) ?? { ...u, points: [] };
          entry.points.push(name);
          ignoresTheme.set(u.path, entry);
        }
        const found = compareSchemes(light, dark, ALLOW);
        for (const u of found.unchanged) {
          const entry = unchanged.get(u.path) ?? { ...u, points: [] };
          entry.points.push(name);
          unchanged.set(u.path, entry);
        }
        for (const l of found.lowContrast) {
          const key = `${l.scheme} ${l.path}`;
          const entry = lowContrast.get(key) ?? { ...l, points: [] };
          entry.points.push(name);
          lowContrast.set(key, entry);
        }
      }
      const sources = [
        ...readSources(path.join(REPO_ROOT, 'src', 'renderer', 'src')),
        ...readSources(path.join(REPO_ROOT, 'libs', 'elements', 'src')),
      ];
      const report: ThemeReport = {
        capturePoints: [...paints.keys()],
        unchanged: [...unchanged.values()],
        lowContrast: [...lowContrast.values()],
        ignoresTheme: [...ignoresTheme.values()],
        ignoresThemeByComponent: countByComponent([...ignoresTheme.keys()]),
        unrendered: findUnrenderedElements(sources, rendered),
      };
      fs.mkdirSync(THEME_AUDIT_DIR, { recursive: true });
      fs.writeFileSync(path.join(THEME_AUDIT_DIR, 'report.json'), JSON.stringify(report, null, 2));
      console.log(
        `[theme-audit] ${report.capturePoints.length} capture points: ` +
          `${report.unchanged.length} elements do not follow the scheme, ` +
          `${report.ignoresTheme.length} elements do not follow the theme, ` +
          `${report.lowContrast.length} texts have low contrast, ` +
          `${report.unrendered.length} components were never rendered. ` +
          `Report: ${path.join(THEME_AUDIT_DIR, 'report.json')}`,
      );

      const current = toAuditBaseline(report);
      if (process.env.MOSS_THEME_AUDIT_UPDATE) {
        fs.writeFileSync(THEME_AUDIT_BASELINE, `${JSON.stringify(current, null, 2)}\n`);
        console.log(`[theme-audit] wrote the baseline: ${THEME_AUDIT_BASELINE}`);
        return;
      }
      const baseline: AuditBaseline = JSON.parse(fs.readFileSync(THEME_AUDIT_BASELINE, 'utf-8'));
      const diff = compareWithAuditBaseline(current, baseline);
      if (diff.fixedLowContrast.length + diff.nowRendered.length + diff.newPoints.length > 0) {
        console.log(
          `[theme-audit] progress: ${diff.fixedLowContrast.length} low-contrast texts are fixed, ` +
            `${diff.nowRendered.length} more components are rendered and ` +
            `${diff.newPoints.length} capture points are new. ` +
            'Run with MOSS_THEME_AUDIT_UPDATE=1 to update the baseline.',
        );
      }
      const regressions =
        diff.newLowContrast.length + diff.newUnrendered.length + diff.missingPoints.length;
      if (regressions > 0) {
        throw new Error(
          '[theme-audit] findings that are not in the baseline.\n' +
            `New low-contrast text in the light scheme:\n  ${diff.newLowContrast.join('\n  ') || 'none'}\n` +
            `Components that no capture point renders:\n  ${diff.newUnrendered.join('\n  ') || 'none'}\n` +
            `Capture points that this run missed:\n  ${diff.missingPoints.join('\n  ') || 'none'}`,
        );
      }
    },
  };
}

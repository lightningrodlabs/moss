import { describe, expect, it } from 'vitest';
import {
  compareSchemes,
  countByComponent,
  loudTheme,
  contrastRatio,
  findUnrenderedElements,
  parseColor,
  stablePath,
  toAuditBaseline,
  compareWithAuditBaseline,
  type PaintRecord,
} from '../tests/e2e/helpers/themeAuditReport';
import { selectedConsumerNames, type CapturePoint } from '../tests/e2e/helpers/tour';
import { guideConsumer } from '../tests/e2e/helpers/guideCapture';
import { THEME_COLOR_ROLES } from '../libs/api/src/theme';
import {
  defaultTheme,
  effectiveTheme,
  parseLibraryTheme,
} from '../src/renderer/src/theme/theme-library';

const WHITE = 'rgb(255, 255, 255)';
const BLACK = 'rgb(0, 0, 0)';
const CLEAR = 'rgba(0, 0, 0, 0)';

function record(over: Partial<PaintRecord>): PaintRecord {
  return {
    path: 'moss-app > div',
    tag: 'div',
    hasText: false,
    color: BLACK,
    background: CLEAR,
    effectiveBackground: WHITE,
    borders: [],
    fill: null,
    stroke: null,
    fontSize: 16,
    bold: false,
    ...over,
  };
}

describe('parseColor', () => {
  it('reads rgb and rgba', () => {
    expect(parseColor('rgb(21, 26, 17)')).toEqual({ r: 21, g: 26, b: 17, a: 1 });
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual({ r: 0, g: 0, b: 0, a: 0.5 });
  });

  it('reads the srgb color function that Chromium gives for mixed colors', () => {
    expect(parseColor('color(srgb 1 0.5 0 / 0.5)')).toEqual({ r: 255, g: 128, b: 0, a: 0.5 });
  });

  it('gives null for a value that is not a color', () => {
    expect(parseColor('none')).toBeNull();
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for equal colors', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 1);
    expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 5);
  });
});

describe('compareSchemes', () => {
  it('reports text whose color and background are the same in both schemes', () => {
    const light = [record({ hasText: true })];
    const dark = [record({ hasText: true })];
    expect(compareSchemes(light, dark).unchanged).toEqual([
      { path: 'moss-app > div', tag: 'div', paints: ['text', 'effective-background'] },
    ]);
  });

  it('reports an own background and a border that stay the same', () => {
    const same = record({ background: WHITE, borders: ['rgb(221, 221, 221)'] });
    expect(compareSchemes([same], [same]).unchanged).toEqual([
      { path: 'moss-app > div', tag: 'div', paints: ['background', 'border'] },
    ]);
  });

  it('accepts an element whose paint changed', () => {
    const light = [record({ hasText: true, background: WHITE })];
    const dark = [
      record({ hasText: true, color: WHITE, background: BLACK, effectiveBackground: BLACK }),
    ];
    expect(compareSchemes(light, dark).unchanged).toEqual([]);
  });

  it('does not report an element that paints nothing itself', () => {
    expect(compareSchemes([record({})], [record({})]).unchanged).toEqual([]);
  });

  it('does not report an element that an allow rule covers', () => {
    const same = record({ path: 'moss-app > img.group-icon', tag: 'img', background: WHITE });
    const allow = [{ pattern: /img\.group-icon$/, reason: 'user content' }];
    expect(compareSchemes([same], [same], allow).unchanged).toEqual([]);
  });

  it('reports text with low contrast, per scheme', () => {
    const light = [record({ hasText: true, color: 'rgb(200, 200, 200)' })];
    const dark = [record({ hasText: true, color: WHITE, effectiveBackground: BLACK })];
    const { lowContrast } = compareSchemes(light, dark);
    expect(lowContrast).toHaveLength(1);
    expect(lowContrast[0]).toMatchObject({ path: 'moss-app > div', scheme: 'light', needs: 4.5 });
    expect(lowContrast[0].ratio).toBeLessThan(4.5);
  });

  it('needs only 3 for large or bold text', () => {
    const grey = 'rgb(140, 140, 140)'; // about 3.4 on white
    const large = record({ hasText: true, color: grey, fontSize: 24 });
    const small = record({ hasText: true, color: grey, path: 'moss-app > span', tag: 'span' });
    const { lowContrast } = compareSchemes([large, small], [large, small]);
    expect(lowContrast.map((l) => l.path)).toEqual(['moss-app > span', 'moss-app > span']);
  });

  it('skips an element that only one scheme rendered', () => {
    const only = record({ hasText: true, path: 'moss-app > p' });
    expect(compareSchemes([only], [])).toEqual({ unchanged: [], lowContrast: [] });
  });
});

describe('findUnrenderedElements', () => {
  it('lists the defined custom elements that no capture point rendered', () => {
    const sources = [
      "@customElement('moss-app')\nexport class A {}",
      "@customElement('debugging-panel')\nexport class B {}",
    ];
    expect(findUnrenderedElements(sources, ['moss-app', 'sl-dialog'])).toEqual(['debugging-panel']);
  });
});

describe('selectedConsumerNames', () => {
  it('writes the guide screenshots when nothing is selected', () => {
    expect(selectedConsumerNames(undefined)).toEqual(['guide']);
  });

  it('reads a comma-separated list', () => {
    expect(selectedConsumerNames('theme, guide')).toEqual(['theme', 'guide']);
  });

  it('refuses a name that is not a consumer', () => {
    expect(() => selectedConsumerNames('themes')).toThrow(/unknown consumer "themes"/);
  });
});

describe('stablePath', () => {
  it('keeps tags and positions and drops ids and classes', () => {
    expect(
      stablePath(
        'body:0 > moss-app#app-container:0 >> > group-sidebar-button#groupIcon#uhC0kC0b:2 >> > div.row.online-agents.green:1 > span:0',
      ),
    ).toBe('body:0 > moss-app:0 >> > group-sidebar-button:2 >> > div:1 > span:0');
  });
});

describe('audit baseline', () => {
  const report = {
    lowContrast: [
      { path: 'body:0 > p.hint:1', scheme: 'light' as const },
      { path: 'body:0 > p.hint.active:1', scheme: 'light' as const },
      { path: 'body:0 > p.other:2', scheme: 'dark' as const },
    ],
    unrendered: ['wal-window', 'asset-view'],
    capturePoints: ['pocket', 'home-screen'],
  };

  it('holds the light low-contrast texts once each, the unrendered elements and the capture points', () => {
    expect(toAuditBaseline(report)).toEqual({
      lowContrastLight: ['body:0 > p:1'],
      unrendered: ['asset-view', 'wal-window'],
      capturePoints: ['home-screen', 'pocket'],
    });
  });

  it('separates regressions from progress', () => {
    const baseline = {
      lowContrastLight: ['body:0 > p:1', 'body:0 > a:3'],
      unrendered: ['asset-view'],
      capturePoints: ['home-screen', 'pocket'],
    };
    const current = {
      lowContrastLight: ['body:0 > p:1', 'body:0 > b:4'],
      unrendered: ['wal-window'],
      capturePoints: ['home-screen', 'debugging-panel'],
    };
    expect(compareWithAuditBaseline(current, baseline)).toEqual({
      newLowContrast: ['body:0 > b:4'],
      fixedLowContrast: ['body:0 > a:3'],
      newUnrendered: ['wal-window'],
      nowRendered: ['asset-view'],
      missingPoints: ['pocket'],
      newPoints: ['debugging-panel'],
    });
  });
});

describe('guide consumer', () => {
  function fakePage(shots: string[]) {
    return {
      screenshot: async ({ path: file }: { path: string }) => {
        shots.push(file);
        return Buffer.from('');
      },
    } as unknown as CapturePoint['page'];
  }

  it('writes no guide screenshot for a theme-only capture point', async () => {
    const shots: string[] = [];
    await guideConsumer().visit({
      name: 'debugging-panel',
      page: fakePage(shots),
      themeOnly: true,
    });
    expect(shots).toEqual([]);
  });
});

describe('loudTheme', () => {
  const loud = parseLibraryTheme(loudTheme());

  it('is a theme that Moss accepts, with every role of the vocabulary', () => {
    expect(loud).toBeDefined();
    expect(Object.keys(loud!.definition.schemes.light!.color).sort()).toEqual(
      [...THEME_COLOR_ROLES].sort(),
    );
  });

  it('gives each role a color of its own, which is not the Moss color of any role', () => {
    const colors = effectiveTheme([loud!], 'light')!.resolved.colors;
    const moss = effectiveTheme([defaultTheme()], 'light')!.resolved.colors;
    const values = Object.values(colors);
    expect(new Set(values).size).toBe(values.length);
    for (const value of values) expect(Object.values(moss)).not.toContain(value);
  });
});

describe('countByComponent', () => {
  it('counts the findings per component that draws them, most first', () => {
    expect(
      countByComponent([
        'body:0 > moss-app:0 >> > div.a:0 > main-dashboard:1 >> > span:0',
        'body:0 > moss-app:0 >> > div.a:0 > main-dashboard:1 >> > span:1 > b:0',
        'body:0 > moss-app:0 >> > div.a:0',
        'body:0 > div:3',
      ]),
    ).toEqual([
      { component: 'main-dashboard', count: 2 },
      { component: 'document', count: 1 },
      { component: 'moss-app', count: 1 },
    ]);
  });
});

describe('toAuditBaseline and the date of the run', () => {
  it('leaves out the day cells of the date picker, which differ from day to day', () => {
    const day =
      'body:0 > vaadin-date-picker-overlay:4 >> > vaadin-month-calendar:0 >> > table#monthGrid:1 > tbody#days-container:1 > tr:2 > td:1';
    const header = 'body:0 > vaadin-month-calendar:0 >> > div.header:0';
    const baseline = toAuditBaseline({
      lowContrast: [
        { path: day, scheme: 'light' },
        { path: header, scheme: 'light' },
      ],
      unrendered: [],
      capturePoints: [],
    });
    expect(baseline.lowContrastLight).toEqual([stablePath(header)]);
  });
});

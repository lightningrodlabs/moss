import { describe, expect, it } from 'vitest';
import {
  compareWithBaseline,
  findLiteralColors,
  findUndefinedVariables,
  resolveCustomProperties,
  isScannedFile,
  themeReaches,
} from './check-colors-lib.mjs';

const values = (text: string): string[] => findLiteralColors(text).map((c) => c.value);

describe('findLiteralColors', () => {
  it('allows the fallback of a Weave role, which a Tool needs in a host that sends no theme', () => {
    expect(findLiteralColors('background: var(--bg, var(--weave-color-surface, white));')).toEqual(
      [],
    );
    expect(findLiteralColors('color: var(--weave-color-text, #283c70);')).toEqual([]);
    expect(findLiteralColors('color: var(--other, #283c70);')).toEqual([
      { line: 1, value: '#283c70' },
    ]);
  });

  it('finds hex colors of every valid length', () => {
    expect(
      values('a { color: #FFF; background: #e0eed5; border: 1px solid #324d4781; fill: #abcd }'),
    ).toEqual(['#fff', '#e0eed5', '#324d4781', '#abcd']);
  });

  it('reports the line of each color', () => {
    expect(findLiteralColors('a {\n  color: #fff;\n}\nb { color: #000 }')).toEqual([
      { line: 2, value: '#fff' },
      { line: 4, value: '#000' },
    ]);
  });

  it('finds rgb and hsl functions with literal arguments', () => {
    expect(values('box-shadow: 0 0 4px rgba(0, 0, 0, 0.3); color: hsl(120 50% 50%);')).toEqual([
      'rgba(',
      'hsl(',
    ]);
  });

  it('finds named colors in color properties and svg attributes', () => {
    expect(values('color: white;\nbackground-color: black;\nborder: 1px solid grey;')).toEqual([
      'white',
      'black',
      'grey',
    ]);
    expect(values('<path fill="white" stroke="black" />')).toEqual(['white', 'black']);
    expect(values('<div style="background: red; padding: 4px"></div>')).toEqual(['red']);
  });

  it('finds a literal that is the fallback of a variable', () => {
    expect(values('background: var(--moss-white, #fff);')).toEqual(['#fff']);
  });

  it('accepts variables and keywords that carry no color', () => {
    expect(
      values(
        [
          'color: var(--moss-color-text);',
          'background: transparent;',
          'fill: currentColor;',
          'border: none;',
          'color: inherit;',
          'background: var(--moss-main-green);',
          'outline: 2px solid var(--moss-dark-green);',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('does not read a named color out of other code', () => {
    expect(values('const variant = \'white\';\nclass="bg-black"\nwhite-space: nowrap;')).toEqual(
      [],
    );
  });

  it('does not read selectors, issue numbers or comments as hex colors', () => {
    expect(
      values(
        [
          "this.shadowRoot.querySelector('#add-group');",
          '// see holochain#6062 and PR #304 for the color #fff',
          ' * the old value was #e0eed5',
          "const appId = 'applet#abc';",
          'const url = "https://example.org/#fade";',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('skips a line that carries the ignore marker', () => {
    expect(
      values('background: #000; /* color-check-ignore: overlay over a screen capture */'),
    ).toEqual([]);
  });
});

describe('findUndefinedVariables', () => {
  it('reports a --moss variable that no scanned file defines', () => {
    const files = {
      'a.ts': ':host { --moss-grey-green: #4c6a39; }\n.x { color: var(--moss-grey-green); }',
      'b.ts': '.y {\n  outline: 2px solid var(--moss-gray-green);\n}',
    };
    expect(findUndefinedVariables(files)).toEqual([
      { file: 'b.ts', line: 2, name: '--moss-gray-green' },
    ]);
  });

  it('reports a Shoelace color scale that does not exist', () => {
    const files = {
      'index.html': 'body { --sl-color-tertiary-0: #e7eeff; }',
      'a.ts': [
        'border: 1px solid var(--sl-color-secodary-800);',
        'color: var(--sl-color-primary-500);',
        'color: var(--sl-color-tertiary-0);',
        'color: var(--sl-color-neutral-0);',
      ].join('\n'),
    };
    expect(findUndefinedVariables(files)).toEqual([
      { file: 'a.ts', line: 1, name: '--sl-color-secodary-800' },
    ]);
  });
});

describe('compareWithBaseline', () => {
  it('passes when every file matches its baseline', () => {
    expect(compareWithBaseline({ 'a.ts': 3 }, { 'a.ts': 3 })).toEqual({ grown: [], shrunk: [] });
  });

  it('reports a file that gained colors and a file that is new', () => {
    expect(compareWithBaseline({ 'a.ts': 4, 'new.ts': 1 }, { 'a.ts': 3 })).toEqual({
      grown: [
        { file: 'a.ts', baseline: 3, count: 4 },
        { file: 'new.ts', baseline: 0, count: 1 },
      ],
      shrunk: [],
    });
  });

  it('reports a file whose baseline can go down, including a file with no colors left', () => {
    expect(compareWithBaseline({ 'a.ts': 1 }, { 'a.ts': 3, 'gone.ts': 2 })).toEqual({
      grown: [],
      shrunk: [
        { file: 'a.ts', baseline: 3, count: 1 },
        { file: 'gone.ts', baseline: 2, count: 0 },
      ],
    });
  });
});

describe('isScannedFile', () => {
  it('scans renderer and elements sources', () => {
    expect(isScannedFile('src/renderer/src/app/main-dashboard.ts')).toBe(true);
    expect(isScannedFile('src/renderer/index.html')).toBe(true);
    expect(isScannedFile('libs/elements/src/elements/wal-embed.ts')).toBe(true);
  });

  it('leaves out tests, generated locales, the theme module and other code', () => {
    expect(isScannedFile('src/renderer/src/app/thing.test.ts')).toBe(false);
    expect(isScannedFile('src/renderer/src/locales/generated/de.ts')).toBe(false);
    expect(isScannedFile('src/renderer/src/theme/tokens.ts')).toBe(false);
    expect(isScannedFile('src/main/windows.ts')).toBe(false);
    expect(isScannedFile('src/renderer/public/clover.svg')).toBe(false);
  });
});

describe('findUndefinedVariables with theme files', () => {
  it('accepts a variable that only a definition file defines', () => {
    const files = { 'a.ts': '.x { color: var(--moss-color-text); }' };
    expect(findUndefinedVariables(files, [':root { --moss-color-text: #151a11; }'])).toEqual([]);
  });
});

describe('resolveCustomProperties', () => {
  it('follows references to the final value', () => {
    const css = ':root {\n  --a: #fff;\n  --b: var(--a);\n  --c: var( --b );\n}';
    expect(resolveCustomProperties(css)).toEqual({ '--a': '#fff', '--b': '#fff', '--c': '#fff' });
  });

  it('leaves a reference to a missing name unresolved', () => {
    expect(resolveCustomProperties(':root { --a: var(--nope); }')).toEqual({ '--a': undefined });
  });
});

describe('themeReaches', () => {
  it('holds for Moss windows and not for elements that render inside Tools', () => {
    expect(themeReaches('src/renderer/src/app/main-dashboard.ts')).toBe(true);
    expect(themeReaches('src/renderer/index.html')).toBe(true);
    expect(themeReaches('libs/elements/src/elements/wal-embed.ts')).toBe(false);
  });
});

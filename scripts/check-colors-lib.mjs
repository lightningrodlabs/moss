// Finds colors that are written as literals in UI source, so that every color
// can come from the shared theme and follow the light or dark scheme.

/** A line with this marker is exempt. Follow it with the reason. */
export const IGNORE_MARKER = 'color-check-ignore';

const NAMED_COLORS = [
  'white',
  'black',
  'gray',
  'grey',
  'silver',
  'red',
  'green',
  'blue',
  'orange',
  'yellow',
  'purple',
  'pink',
  'brown',
  'cyan',
  'magenta',
  'lime',
  'navy',
  'teal',
  'olive',
  'maroon',
  'aqua',
  'fuchsia',
  'gold',
  'indigo',
  'violet',
  'crimson',
  'coral',
  'salmon',
  'tomato',
  'khaki',
  'beige',
  'ivory',
  'lavender',
  'orchid',
  'plum',
  'tan',
  'turquoise',
  'lightgray',
  'lightgrey',
  'darkgray',
  'darkgrey',
  'dimgray',
  'dimgrey',
  'gainsboro',
  'whitesmoke',
  'lightblue',
  'lightgreen',
  'lightyellow',
  'darkred',
  'darkgreen',
  'darkblue',
  'darkorange',
  'orangered',
  'royalblue',
  'steelblue',
  'skyblue',
  'slategray',
  'slategrey',
  'limegreen',
  'forestgreen',
  'seagreen',
  'firebrick',
  'goldenrod',
  'rebeccapurple',
].join('|');

const COLOR_PROPERTY =
  'color|background(?:-color|-image)?|border(?:-[a-z]+)*|outline(?:-color)?|box-shadow|text-shadow|' +
  'fill|stroke|caret-color|accent-color|text-decoration(?:-color)?|column-rule(?:-color)?|' +
  'stop-color|flood-color|--[a-z0-9-]+';

// A hex color stands alone: `applet#abc`, `/#fade` and `#add-group` are not colors.
const HEX = /(?<![\w&/])#([0-9a-fA-F]{3,8})(?![\w-])/g;
const COLOR_FUNCTION = /\b(rgba?|hsla?)\(\s*[\d.]/g;
const DECLARATION = new RegExp(`(?<![\\w-])(?:${COLOR_PROPERTY})\\s*:([^;{}]*)`, 'g');
const SVG_ATTRIBUTE =
  /(?<![\w-])(?:fill|stroke|color|stop-color|flood-color)\s*=\s*(["'][^"']*["'])/g;
const NAMED = new RegExp(`(?<![\\w-])(${NAMED_COLORS})(?![\\w(-])`, 'gi');

const HEX_LENGTHS = new Set([3, 4, 6, 8]);

function withoutComments(line) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('*') || trimmed.startsWith('//')) return '';
  return line.replace(/\/\*.*?(\*\/|$)/g, (m) => ' '.repeat(m.length)).replace(/(^|\s)\/\/.*$/, '');
}

/**
 * The fallback of a Weave role, as in `var(--weave-color-text, #283c70)`. An
 * element of `@theweave/elements` runs inside Tools, and a host that sends no
 * theme defines none of the roles, so each use needs a fixed fallback.
 */
const WEAVE_ROLE_FALLBACK = /var\(\s*(--weave-color-[a-z-]+)\s*,[^()]*\)/g;

/**
 * The literal colors in a source text, in reading order.
 * @param {string} text
 * @returns {{ line: number, value: string }[]}
 */
export function findLiteralColors(text) {
  const found = [];
  text.split('\n').forEach((raw, i) => {
    if (raw.includes(IGNORE_MARKER)) return;
    const line = withoutComments(raw).replace(WEAVE_ROLE_FALLBACK, 'var($1)');
    const hits = [];
    for (const m of line.matchAll(HEX)) {
      if (HEX_LENGTHS.has(m[1].length)) hits.push({ at: m.index, value: m[0].toLowerCase() });
    }
    for (const m of line.matchAll(COLOR_FUNCTION)) hits.push({ at: m.index, value: `${m[1]}(` });
    for (const context of [DECLARATION, SVG_ATTRIBUTE]) {
      for (const m of line.matchAll(context)) {
        const start = m.index + m[0].length - m[1].length;
        for (const n of m[1].matchAll(NAMED)) {
          hits.push({ at: start + n.index, value: n[1].toLowerCase() });
        }
      }
    }
    hits.sort((a, b) => a.at - b.at);
    let last = -1;
    for (const hit of hits) {
      // A style attribute matches both contexts; report each position once.
      if (hit.at === last) continue;
      last = hit.at;
      found.push({ line: i + 1, value: hit.value });
    }
  });
  return found;
}

// The color scales that the Shoelace themes define.
const SHOELACE_SCALES = new Set([
  'primary',
  'success',
  'warning',
  'danger',
  'neutral',
  'gray',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
]);

const VARIABLE_DEFINITION = /(?<![\w-])(--(?:moss|sl)-[a-z0-9-]+)\s*:/g;
const VARIABLE_USE = /var\(\s*(--(?:moss|sl)-[a-z0-9-]+)/g;
const SHOELACE_COLOR = /^--sl-color-([a-z]+)-\d+$/;

/**
 * The uses of a `--moss-*` variable or a `--sl-color-*` scale that nothing defines.
 * @param {Record<string, string>} files source text by path
 * @param {string[]} [definitionTexts] texts that define variables and are not checked themselves
 * @returns {{ file: string, line: number, name: string }[]}
 */
export function findUndefinedVariables(files, definitionTexts = []) {
  const defined = new Set();
  const scales = new Set(SHOELACE_SCALES);
  for (const text of [...Object.values(files), ...definitionTexts]) {
    for (const m of text.matchAll(VARIABLE_DEFINITION)) {
      defined.add(m[1]);
      const scale = SHOELACE_COLOR.exec(m[1]);
      if (scale) scales.add(scale[1]);
    }
  }
  const missing = [];
  for (const [file, text] of Object.entries(files)) {
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(VARIABLE_USE)) {
        const name = m[1];
        const scale = SHOELACE_COLOR.exec(name);
        const known = name.startsWith('--moss-')
          ? defined.has(name)
          : !scale || scales.has(scale[1]);
        if (!known) missing.push({ file, line: i + 1, name });
      }
    });
  }
  return missing;
}

/**
 * Where the counts differ from the baseline. A file may only lose colors, and
 * the baseline must follow it down so that the loss stays.
 * @param {Record<string, number>} counts literal colors per file now
 * @param {Record<string, number>} baseline literal colors per file allowed
 */
export function compareWithBaseline(counts, baseline) {
  const grown = [];
  const shrunk = [];
  const files = [...new Set([...Object.keys(counts), ...Object.keys(baseline)])].sort();
  for (const file of files) {
    const count = counts[file] ?? 0;
    const allowed = baseline[file] ?? 0;
    if (count > allowed) grown.push({ file, baseline: allowed, count });
    else if (count < allowed) shrunk.push({ file, baseline: allowed, count });
  }
  return { grown, shrunk };
}

/** The theme module is the one place where a literal color belongs. */
export const THEME_DIR = 'src/renderer/src/theme/';

/**
 * Whether a repository path holds UI styles that must use the theme.
 * @param {string} file path from the repository root, with forward slashes
 */
export function isScannedFile(file) {
  const ui =
    /^src\/renderer\/(?!public\/).+\.(ts|html)$/.test(file) ||
    /^libs\/elements\/src\/.+\.ts$/.test(file);
  return (
    ui &&
    !file.startsWith(THEME_DIR) &&
    !file.includes('/locales/generated/') &&
    !/\.(test|d)\.ts$/.test(file)
  );
}

const CUSTOM_PROPERTY = /(?<![\w-])(--[a-zA-Z][\w-]*)\s*:\s*([^;{}]+);/g;
const REFERENCE = /^var\(\s*(--[\w-]+)\s*\)$/;

/**
 * The custom properties that a stylesheet declares, with the values as written.
 * @param {string} css
 * @returns {Record<string, string>}
 */
export function parseCustomProperties(css) {
  const declared = {};
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(CUSTOM_PROPERTY)) {
    declared[m[1]] = m[2].trim();
  }
  return declared;
}

/**
 * The custom properties of a stylesheet with each `var()` reference followed
 * to its value. A reference that leads nowhere gives `undefined`.
 * @param {string} css
 * @returns {Record<string, string | undefined>}
 */
export function resolveCustomProperties(css) {
  const declared = parseCustomProperties(css);
  const resolve = (value, depth = 0) => {
    const reference = value === undefined ? null : REFERENCE.exec(value);
    if (!reference) return value;
    return depth > 20 ? undefined : resolve(declared[reference[1]], depth + 1);
  };
  return Object.fromEntries(
    Object.entries(declared).map(([name, value]) => [name, resolve(value)]),
  );
}

/**
 * The custom properties of a stylesheet, per rule: selector to declared values.
 * @param {string} css
 * @returns {Record<string, Record<string, string>>}
 */
export function parseCustomPropertiesByRule(css) {
  const rules = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, ' ');
    rules[selector] = { ...(rules[selector] ?? {}), ...parseCustomProperties(m[2]) };
  }
  return rules;
}

/**
 * Whether a file renders in a Moss window, which loads the theme. Files of
 * `@theweave/elements` render inside Tools, where the theme variables do not exist.
 * @param {string} file path from the repository root, with forward slashes
 */
export function themeReaches(file) {
  return file.startsWith('src/renderer/');
}

import type { UnsubscribeFunction } from './types.js';
import { applyThemeToStyle, type ResolvedTheme, type ThemeStyleTarget } from './theme.js';

export type ColorScheme = 'light' | 'dark';

/**
 * What the host tells a Tool about how its UI is presented, so that the Tool
 * can match it.
 *
 * Rules for Tools:
 * - Only `locale` is always present. An absent field means the host gives no
 *   hint for it, and the Tool keeps its own default.
 * - A host may send fields that this version of the type does not list.
 *   Ignore the ones you do not know.
 * - These are hints. A Tool is free not to follow them.
 */
export interface UiHints {
  /** The language of the host UI, as a BCP 47 tag (`en`, `de`, `pt-BR`, ...). */
  locale: string;
  /** Whether the host UI is drawn light or dark. */
  colorScheme?: ColorScheme;
  /**
   * The theme the host UI is drawn in, resolved for `colorScheme`. The Tool
   * iframe also sets each color as `--weave-color-<role>` on the Tool root.
   * Absent: the host has no theme to suggest, and the Tool uses its own colors.
   */
  theme?: ResolvedTheme;
}

export type UiHintsChange = {
  /** All hints as they are after the change. */
  hints: UiHints;
  /** The fields whose value is different from before. */
  changed: (keyof UiHints)[];
};

export type UiHintsCallback = (hints: UiHints, changed: (keyof UiHints)[]) => unknown;

/** The window event that carries a {@link UiHintsChange} as its detail. */
export const UI_HINTS_CHANGE_EVENT = 'ui-hints-change';
/** The window event that carries the new locale string as its detail. */
export const LOCALE_CHANGE_EVENT = 'locale-change';
/** The attribute on the Tool's root element that mirrors `colorScheme`. */
export const COLOR_SCHEME_ATTRIBUTE = 'data-weave-color-scheme';
/** The attribute on the Tool's root element that names the theme in force. */
export const THEME_ATTRIBUTE = 'data-weave-theme';
/**
 * The attribute a Tool puts on its root element, `<html data-weave-no-theme>`, when its UI
 * does not follow the host's theme. The host then sets neither the color scheme nor the
 * theme colors on it, so Weave elements inside the Tool keep their light defaults too.
 */
export const NO_THEME_ATTRIBUTE = 'data-weave-no-theme';

/** The part of `window` that carries the hints from the host to the Tool. */
export interface UiHintsWindow {
  __WEAVE_UI_HINTS__?: UiHints;
  __WEAVE_LOCALE__?: string;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

const sameValue = (a: unknown, b: unknown): boolean =>
  a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

/**
 * Applies a partial update from the host to the hints a Tool holds. A field
 * set to `undefined` withdraws that hint, except `locale`, which a Tool can
 * always rely on.
 */
export function mergeUiHints(current: UiHints, patch: Partial<UiHints>): UiHintsChange {
  const hints: Record<string, unknown> = { ...current };
  const changed: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      if (key === 'locale' || !(key in hints)) continue;
      delete hints[key];
      changed.push(key);
    } else if (!sameValue(hints[key], value)) {
      hints[key] = value;
      changed.push(key);
    }
  }
  return { hints: hints as unknown as UiHints, changed: changed as (keyof UiHints)[] };
}

/**
 * The hints in force for this Tool. A host that predates UI hints only
 * announces its locale, so that is all the result holds there.
 */
export function readUiHints(win: UiHintsWindow): UiHints {
  return win.__WEAVE_UI_HINTS__ ?? { locale: win.__WEAVE_LOCALE__ || 'en' };
}

/**
 * Calls back once for each change of the hints. A host that predates UI hints
 * only announces locale changes, and those are reported in the same form.
 */
export function subscribeUiHints(
  win: UiHintsWindow,
  callback: UiHintsCallback,
): UnsubscribeFunction {
  const hostSendsHints = win.__WEAVE_UI_HINTS__ !== undefined;
  const type = hostSendsHints ? UI_HINTS_CHANGE_EVENT : LOCALE_CHANGE_EVENT;
  const listener = (event: Event) => {
    if (hostSendsHints) {
      const { hints, changed } = (event as CustomEvent<UiHintsChange>).detail;
      callback(hints, changed);
    } else {
      callback({ locale: (event as CustomEvent<string>).detail }, ['locale']);
    }
  };
  win.addEventListener(type, listener);
  return () => win.removeEventListener(type, listener);
}

/**
 * Mirrors the hints onto the Tool's root element, so that a stylesheet can
 * follow them without script, for example
 * `:root[data-weave-color-scheme='dark'] { ... }` and
 * `background: var(--weave-color-surface, white)`.
 */
export function applyUiHintsToDocument(
  root: Pick<Element, 'setAttribute' | 'removeAttribute'> & {
    hasAttribute?: (name: string) => boolean;
    style?: ThemeStyleTarget;
  },
  hints: UiHints,
): void {
  if (root.hasAttribute?.(NO_THEME_ATTRIBUTE)) {
    hints = { ...hints, colorScheme: undefined, theme: undefined };
  }
  if (hints.colorScheme) root.setAttribute(COLOR_SCHEME_ATTRIBUTE, hints.colorScheme);
  else root.removeAttribute(COLOR_SCHEME_ATTRIBUTE);
  if (hints.theme) root.setAttribute(THEME_ATTRIBUTE, hints.theme.id);
  else root.removeAttribute(THEME_ATTRIBUTE);
  if (root.style) applyThemeToStyle(root.style, hints.theme);
}

import { describe, expect, it, vi } from 'vitest';
import {
  applyUiHintsToDocument,
  mergeUiHints,
  readUiHints,
  subscribeUiHints,
  type UiHints,
  type UiHintsChange,
  type UiHintsWindow,
} from './ui-hints';

/** A window stand-in that carries the hint globals and dispatches events. */
function fakeWindow(
  globals: Partial<Pick<UiHintsWindow, '__WEAVE_UI_HINTS__' | '__WEAVE_LOCALE__'>>,
) {
  const target = new EventTarget();
  const win: UiHintsWindow = {
    ...globals,
    addEventListener: (type, listener) => target.addEventListener(type, listener),
    removeEventListener: (type, listener) => target.removeEventListener(type, listener),
  };
  const emit = (type: string, detail: unknown) =>
    target.dispatchEvent(Object.assign(new Event(type), { detail }));
  return { win, emit };
}

describe('mergeUiHints', () => {
  it('reports only the fields whose value changed', () => {
    const current: UiHints = { locale: 'en', colorScheme: 'light' };
    const { hints, changed } = mergeUiHints(current, { locale: 'de', colorScheme: 'light' });
    expect(hints).toEqual({ locale: 'de', colorScheme: 'light' });
    expect(changed).toEqual(['locale']);
  });

  it('adds a hint the host did not send before', () => {
    const { hints, changed } = mergeUiHints({ locale: 'en' }, { colorScheme: 'dark' });
    expect(hints).toEqual({ locale: 'en', colorScheme: 'dark' });
    expect(changed).toEqual(['colorScheme']);
  });

  it('keeps a hint the host does not know, so a newer host can add fields', () => {
    const patch = { fontScale: 1.25 } as Partial<UiHints>;
    const { hints, changed } = mergeUiHints({ locale: 'en' }, patch);
    expect(hints).toEqual({ locale: 'en', fontScale: 1.25 });
    expect(changed).toEqual(['fontScale']);
  });

  it('withdraws an optional hint that is patched to undefined', () => {
    const { hints, changed } = mergeUiHints(
      { locale: 'en', colorScheme: 'dark' },
      { colorScheme: undefined },
    );
    expect(hints).toEqual({ locale: 'en' });
    expect(changed).toEqual(['colorScheme']);
  });

  it('never withdraws the locale', () => {
    const { hints, changed } = mergeUiHints({ locale: 'fr' }, { locale: undefined });
    expect(hints).toEqual({ locale: 'fr' });
    expect(changed).toEqual([]);
  });

  it('does not mutate the current hints', () => {
    const current: UiHints = { locale: 'en' };
    mergeUiHints(current, { locale: 'de' });
    expect(current).toEqual({ locale: 'en' });
  });
});

describe('readUiHints', () => {
  it('returns the hints the host set', () => {
    const { win } = fakeWindow({ __WEAVE_UI_HINTS__: { locale: 'ja', colorScheme: 'dark' } });
    expect(readUiHints(win)).toEqual({ locale: 'ja', colorScheme: 'dark' });
  });

  it('falls back to the locale global on a host without hints', () => {
    const { win } = fakeWindow({ __WEAVE_LOCALE__: 'tr' });
    expect(readUiHints(win)).toEqual({ locale: 'tr' });
  });

  it('falls back to English when the host set nothing', () => {
    const { win } = fakeWindow({});
    expect(readUiHints(win)).toEqual({ locale: 'en' });
  });
});

describe('subscribeUiHints', () => {
  it('passes on the change the host announced', () => {
    const { win, emit } = fakeWindow({ __WEAVE_UI_HINTS__: { locale: 'en' } });
    const callback = vi.fn();
    subscribeUiHints(win, callback);
    const change: UiHintsChange = {
      hints: { locale: 'en', colorScheme: 'dark' },
      changed: ['colorScheme'],
    };
    emit('ui-hints-change', change);
    expect(callback.mock.calls).toEqual([[change.hints, change.changed]]);
  });

  it('is not called twice when the host also emits the locale event', () => {
    const { win, emit } = fakeWindow({ __WEAVE_UI_HINTS__: { locale: 'en' } });
    const callback = vi.fn();
    subscribeUiHints(win, callback);
    emit('ui-hints-change', { hints: { locale: 'de' }, changed: ['locale'] });
    emit('locale-change', 'de');
    expect(callback).toHaveBeenCalledOnce();
  });

  it('reports a locale change on a host that only knows the locale event', () => {
    const { win, emit } = fakeWindow({ __WEAVE_LOCALE__: 'en' });
    const callback = vi.fn();
    subscribeUiHints(win, callback);
    emit('locale-change', 'es');
    expect(callback.mock.calls).toEqual([[{ locale: 'es' }, ['locale']]]);
  });

  it('stops calling back after unsubscribe', () => {
    const { win, emit } = fakeWindow({ __WEAVE_UI_HINTS__: { locale: 'en' } });
    const callback = vi.fn();
    const unsubscribe = subscribeUiHints(win, callback);
    unsubscribe();
    emit('ui-hints-change', { hints: { locale: 'de' }, changed: ['locale'] });
    expect(callback).not.toHaveBeenCalled();
  });
});

describe('applyUiHintsToDocument', () => {
  function fakeRoot() {
    const attributes = new Map<string, string>();
    return {
      attributes,
      setAttribute: (name: string, value: string) => void attributes.set(name, value),
      removeAttribute: (name: string) => void attributes.delete(name),
      hasAttribute: (name: string) => attributes.has(name),
    };
  }

  it('leaves a Tool that does not follow the theme alone', () => {
    const root = fakeRoot();
    root.setAttribute('data-weave-no-theme', '');
    applyUiHintsToDocument(root, { locale: 'en', colorScheme: 'dark' });
    expect(root.attributes.has('data-weave-color-scheme')).toBe(false);
    expect(root.attributes.has('data-weave-theme')).toBe(false);
  });

  it('exposes the color scheme as a data attribute for CSS selectors', () => {
    const root = fakeRoot();
    applyUiHintsToDocument(root, { locale: 'en', colorScheme: 'dark' });
    expect(root.attributes.get('data-weave-color-scheme')).toBe('dark');
  });

  it('removes the attribute when the host withdraws the hint', () => {
    const root = fakeRoot();
    applyUiHintsToDocument(root, { locale: 'en', colorScheme: 'dark' });
    applyUiHintsToDocument(root, { locale: 'en' });
    expect(root.attributes.has('data-weave-color-scheme')).toBe(false);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { colorTokenFromHex } from '@theweave/api';
import { cloneTheme } from './theme-authoring';
import { THEME_STORAGE_KEY, drawUserTheme, themeColorCache } from './theme-choice';
import { groupThemeToDraw, setThemeDraft, themeDraft, userThemeToDraw } from './theme-draft';
import { defaultTheme, type LibraryTheme } from './theme-library';
import { hintsChanged } from './hints-changed';

const withAppBg = (name: string, hex: string): LibraryTheme => {
  const theme = cloneTheme(defaultTheme(), name, () => name.toLowerCase());
  theme.definition.schemes.light!.color['app-bg'] = colorTokenFromHex(hex);
  return theme;
};
const stored = withAppBg('Stored', '#010101');
const draft = withAppBg('Draft', '#020202');
const groupTheme = withAppBg('Group', '#030303');
const silent = () => undefined;

afterEach(() => setThemeDraft(undefined, silent));

describe('the theme to draw', () => {
  it('is the stored theme with no draft', () => {
    expect(themeDraft()).toBeUndefined();
    expect(userThemeToDraw(stored)).toBe(stored);
    expect(userThemeToDraw(undefined)).toBeUndefined();
    expect(groupThemeToDraw('g1', groupTheme)).toBe(groupTheme);
  });

  it('is the draft in the Moss window for a window draft, and groups keep their themes', () => {
    setThemeDraft({ theme: draft, place: { type: 'window' } }, silent);
    expect(userThemeToDraw(stored)).toBe(draft);
    expect(groupThemeToDraw('g1', groupTheme)).toBe(groupTheme);
    expect(groupThemeToDraw('g1', undefined)).toBeUndefined();
  });

  it('is the draft in one group for a group draft, and nowhere else', () => {
    setThemeDraft({ theme: draft, place: { type: 'group', groupDnaHash: 'g1' } }, silent);
    expect(groupThemeToDraw('g1', groupTheme)).toBe(draft);
    expect(groupThemeToDraw('g1', undefined)).toBe(draft);
    expect(groupThemeToDraw('g2', groupTheme)).toBe(groupTheme);
    expect(userThemeToDraw(stored)).toBe(stored);
  });

  it('announces each change of the draft', () => {
    let announced = 0;
    setThemeDraft({ theme: draft, place: { type: 'window' } }, () => announced++);
    setThemeDraft(undefined, () => announced++);
    expect(announced).toBe(2);
    expect(userThemeToDraw(stored)).toBe(stored);
  });
});

describe('drawUserTheme', () => {
  function fakeStyle() {
    const values: Record<string, string> = {};
    return {
      values,
      setProperty: (name: string, value: string) => void (values[name] = value),
      removeProperty: (name: string) => {
        delete values[name];
        return '';
      },
    };
  }
  const storage = {
    getItem: (key: string) => (key === THEME_STORAGE_KEY ? JSON.stringify(stored) : null),
  };

  it('draws the draft, and gives the stored theme for the colors of the next start', () => {
    setThemeDraft({ theme: draft, place: { type: 'window' } }, silent);
    const style = fakeStyle();
    const forNextStart = drawUserTheme(style, storage, 'light');
    expect(style.values['--moss-color-app-bg']).toBe('rgb(2 2 2)');
    expect(forNextStart).toEqual(stored);
    expect(themeColorCache(forNextStart).light!['app-bg']).toBe('rgb(1 1 1)');
  });

  it('draws the stored theme again after the draft is gone', () => {
    const style = fakeStyle();
    setThemeDraft({ theme: draft, place: { type: 'window' } }, silent);
    drawUserTheme(style, storage, 'light');
    setThemeDraft(undefined, silent);
    drawUserTheme(style, storage, 'light');
    expect(style.values['--moss-color-app-bg']).toBe('rgb(1 1 1)');
  });
});

describe('hintsChanged', () => {
  it('is true for the first hints of a Tool and for each change, and false for a repeat', () => {
    const sent = new Map<string, string>();
    expect(hintsChanged(sent, 'a', { colorScheme: 'light' })).toBe(true);
    expect(hintsChanged(sent, 'a', { colorScheme: 'light' })).toBe(false);
    expect(hintsChanged(sent, 'b', { colorScheme: 'light' })).toBe(true);
    expect(hintsChanged(sent, 'a', { colorScheme: 'dark' })).toBe(true);
    expect(hintsChanged(sent, 'a', { colorScheme: 'light' })).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { inputKeyAction } from './foyer-input-keys.js';

const key = (key: string, more: { shiftKey?: boolean; isComposing?: boolean } = {}) => ({
  key,
  shiftKey: false,
  isComposing: false,
  ...more,
});

describe('inputKeyAction', () => {
  it('sends on Enter, but not on Shift+Enter', () => {
    expect(inputKeyAction(key('Enter'), false)).toBe('send');
    expect(inputKeyAction(key('Enter', { shiftKey: true }), false)).toBeUndefined();
  });

  it('picks the member while the popup is open, and does not send', () => {
    expect(inputKeyAction(key('Enter'), true)).toBe('pick');
    expect(inputKeyAction(key('Tab'), true)).toBe('pick');
    expect(inputKeyAction(key('Enter', { shiftKey: true }), true)).toBeUndefined();
  });

  it('leaves every key of an IME composition to the IME', () => {
    for (const popupOpen of [true, false]) {
      for (const name of ['Enter', 'Escape', 'ArrowDown']) {
        expect(inputKeyAction(key(name, { isComposing: true }), popupOpen)).toBeUndefined();
      }
    }
  });

  it('uses arrows and Escape only while the popup is open', () => {
    expect(inputKeyAction(key('ArrowDown'), true)).toBe('next');
    expect(inputKeyAction(key('ArrowUp'), true)).toBe('previous');
    expect(inputKeyAction(key('Escape'), true)).toBe('dismiss');
    for (const name of ['ArrowDown', 'ArrowUp', 'Escape', 'Tab', 'a']) {
      expect(inputKeyAction(key(name), false)).toBeUndefined();
    }
  });
});

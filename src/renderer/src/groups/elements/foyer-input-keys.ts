export type InputKeyAction = 'send' | 'pick' | 'next' | 'previous' | 'dismiss';

/**
 * What a key does in the message input. Undefined means that the text field
 * handles the key itself, for example Shift+Enter for a new line.
 */
export function inputKeyAction(
  { key, shiftKey, isComposing }: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'isComposing'>,
  popupOpen: boolean,
): InputKeyAction | undefined {
  // While a user composes a character with an IME, all keys belong to the IME.
  if (isComposing) return undefined;
  if (!popupOpen) return key === 'Enter' && !shiftKey ? 'send' : undefined;
  switch (key) {
    case 'ArrowDown':
      return 'next';
    case 'ArrowUp':
      return 'previous';
    case 'Enter':
    case 'Tab':
      return shiftKey ? undefined : 'pick';
    case 'Escape':
      return 'dismiss';
    default:
      return undefined;
  }
}

import type { UiHints } from '@theweave/api';
import { getLocale } from '../locales/localization.js';
import { currentColorScheme } from '../theme/color-scheme.js';

/**
 * How Moss presents its UI right now, as told to every Tool iframe when it
 * loads. A change of any of these values must also be announced with
 * `MossStore.broadcastUiHintsChange`.
 */
export function currentUiHints(): UiHints {
  return { locale: getLocale(), colorScheme: currentColorScheme() };
}

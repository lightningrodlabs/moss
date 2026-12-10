import type { ColorScheme, UiHints } from '@theweave/api';
import { getLocale } from '../locales/localization.js';

/**
 * The color scheme Moss draws its own UI in. Moss has a single, light theme,
 * and Tools are told so in order to match the frame around them.
 */
const MOSS_COLOR_SCHEME: ColorScheme = 'light';

/**
 * How Moss presents its UI right now, as told to every Tool iframe when it
 * loads. A change of any of these values must also be announced with
 * `MossStore.broadcastUiHintsChange`.
 */
export function currentUiHints(): UiHints {
  return { locale: getLocale(), colorScheme: MOSS_COLOR_SCHEME };
}

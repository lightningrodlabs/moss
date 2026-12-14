import type { DnaHashB64 } from '@holochain/client';
import type { LibraryTheme } from './theme-library.js';

/**
 * Fired on the window after a change of the user's theme choices or of the
 * draft. Storage events reach only the other windows, so this window gets its own.
 */
export const THEME_CHANGE_EVENT = 'moss-theme-change';

/** Where a draft is drawn: the Moss window, or the area of one group. */
export type PreviewPlace = { type: 'window' } | { type: 'group'; groupDnaHash: DnaHashB64 };

/**
 * A theme that the editor shows before it is saved. It lives in memory only:
 * a reload or a closed editor brings the stored themes back, and no other
 * window, member or later start sees it.
 */
export type ThemeDraft = { theme: LibraryTheme; place: PreviewPlace };

let draft: ThemeDraft | undefined;

const announceOnWindow = () => window.dispatchEvent(new Event(THEME_CHANGE_EVENT));

/** Sets or clears the draft, and has everything that draws a theme draw again. */
export function setThemeDraft(
  next: ThemeDraft | undefined,
  announce: () => void = announceOnWindow,
) {
  draft = next;
  announce();
}

export function themeDraft(): ThemeDraft | undefined {
  return draft;
}

/** The theme to draw the Moss window in, given the user's stored choice. */
export function userThemeToDraw(stored: LibraryTheme | undefined): LibraryTheme | undefined {
  return draft?.place.type === 'window' ? draft.theme : stored;
}

/** The theme to draw a group's area and its Tools in, given the group's stored theme. */
export function groupThemeToDraw(
  groupDnaHash: DnaHashB64,
  stored: LibraryTheme | undefined,
): LibraryTheme | undefined {
  return draft?.place.type === 'group' && draft.place.groupDnaHash === groupDnaHash
    ? draft.theme
    : stored;
}

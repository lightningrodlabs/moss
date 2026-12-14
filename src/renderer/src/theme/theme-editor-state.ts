import type { DnaHashB64 } from '@holochain/client';
import type { ColorScheme } from '@theweave/api';
import { sameTheme } from './theme-authoring.js';
import type { PreviewPlace } from './theme-draft.js';
import { themeSchemes, type LibraryTheme } from './theme-library.js';

/** What the editor holds: the theme as last saved, the theme as edited, and where the draft shows. */
export type EditorState = { saved: LibraryTheme; draft: LibraryTheme; place: PreviewPlace };

export function startEditing(theme: LibraryTheme): EditorState {
  return { saved: theme, draft: theme, place: { type: 'window' } };
}

/** Whether the editor holds changes that a close would lose. */
export function isDirty(state: EditorState): boolean {
  return !sameTheme(state.saved, state.draft);
}

/**
 * The scheme whose colors the editor shows. It is the scheme that Moss draws
 * in, so that the user sees each change. A theme that lacks that scheme is
 * edited in the one it has.
 */
export function editedScheme(theme: LibraryTheme, drawn: ColorScheme): ColorScheme {
  const schemes = themeSchemes(theme.definition);
  return schemes.includes(drawn) ? drawn : schemes[0];
}

/**
 * Where a draft can show next to the Moss window. `group` is the open group,
 * if a preview there is possible. `windowHidden` says that a window preview
 * changes nothing in view, because the open group draws its own theme.
 */
export function previewPlaces(now: {
  openGroup: DnaHashB64 | undefined;
  useGroupThemes: boolean;
  openGroupHasTheme?: boolean;
}): { group: PreviewPlace | undefined; windowHidden: boolean } {
  const groupPossible = !!now.openGroup && now.useGroupThemes;
  return {
    group: groupPossible ? { type: 'group', groupDnaHash: now.openGroup! } : undefined,
    windowHidden: groupPossible && !!now.openGroupHasTheme,
  };
}

/** The preview place after the user went to another view. A group preview follows the open group. */
export function placeAfterNavigation(
  place: PreviewPlace,
  openGroup: DnaHashB64 | undefined,
  useGroupThemes: boolean,
): PreviewPlace {
  if (place.type === 'window') return place;
  return openGroup && useGroupThemes
    ? { type: 'group', groupDnaHash: openGroup }
    : { type: 'window' };
}

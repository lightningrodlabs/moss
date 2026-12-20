import type { ParentToAppletMessage, UiHints } from '@theweave/api';
import { decodeHashFromBase64, encodeHashToBase64 } from '@holochain/client';
import { toPromise } from '@holochain-open-dev/stores';
import { getLocale } from '../locales/localization.js';
import { currentColorScheme } from '../theme/color-scheme.js';
import { toolTheme } from '../theme/moss-roles.js';
import { groupThemeOfUser, readThemeChoice } from '../theme/theme-choice.js';
import { groupThemeToDraw, userThemeToDraw } from '../theme/theme-draft.js';
import { hintsChanged } from '../theme/hints-changed.js';
import { effectiveTheme, type LibraryTheme } from '../theme/theme-library.js';
import type { GroupStore } from '../groups/group-store.js';
import type { MossStore } from '../moss-store.js';

/**
 * How Moss presents its UI right now, as told to a Tool iframe when it loads.
 * A Tool of a group gets the theme that the user sees the group in (see
 * `groupThemeOf`), else the user's own theme. A change of locale or color scheme must also be announced
 * with `MossStore.broadcastUiHintsChange`, and a change of theme with
 * `broadcastThemeHints`.
 */
export function currentUiHints(groupTheme?: LibraryTheme): UiHints {
  const colorScheme = currentColorScheme();
  const candidates = [groupTheme, userThemeToDraw(readThemeChoice(window.localStorage))];
  return {
    locale: getLocale(),
    colorScheme,
    theme: toolTheme(effectiveTheme(candidates, colorScheme).resolved),
  };
}

/**
 * The theme that a group's Tools are told: the draft of the editor if it
 * previews in this group, else the user's own choice for the group, else the
 * default of the group, which is none if it cannot be read or the user turned
 * group themes off.
 */
export async function groupThemeOf(
  groupStore: GroupStore | undefined,
): Promise<LibraryTheme | undefined> {
  if (!groupStore) return undefined;
  let stored: LibraryTheme | undefined;
  try {
    stored = await toPromise(groupStore.groupTheme);
  } catch (e) {
    console.warn('Failed to read the group theme:', e);
  }
  const groupDnaHash = encodeHashToBase64(groupStore.groupDnaHash);
  return groupThemeToDraw(groupDnaHash, groupThemeOfUser(groupDnaHash, stored));
}

/** What each Tool was told last, so that a Tool hears only of a change. */
const sentHints = new Map<string, string>();

/**
 * Tells every running Tool the color scheme and the theme that now apply to
 * it. A Tool whose hints did not change is not told again, because a color
 * that the user drags in the editor asks for this many times a second.
 */
export async function broadcastThemeHints(mossStore: MossStore): Promise<void> {
  const appletIds = Object.keys(mossStore.iframeStore.appletIframes);
  await Promise.allSettled(
    appletIds.map(async (appletId) => {
      const groups = await toPromise(
        mossStore.groupsForApplet.get(decodeHashFromBase64(appletId))!,
      );
      const { colorScheme, theme } = currentUiHints(
        await groupThemeOf(Array.from(groups.values())[0]),
      );
      if (!hintsChanged(sentHints, appletId, { colorScheme, theme })) return;
      const message: ParentToAppletMessage = {
        type: 'ui-hints-change',
        hints: { colorScheme, theme },
      };
      await mossStore.emitParentToAppletMessage(message, [appletId]);
    }),
  );
  // A cross-group view belongs to no one group, so it draws in the user's theme.
  const { colorScheme, theme } = currentUiHints();
  if (hintsChanged(sentHints, 'cross-group', { colorScheme, theme })) {
    await mossStore.iframeStore.postMessageToCrossGroupIframes({
      type: 'ui-hints-change',
      hints: { colorScheme, theme },
    });
  }
}

import type { ParentToAppletMessage, UiHints } from '@theweave/api';
import { decodeHashFromBase64 } from '@holochain/client';
import { toPromise } from '@holochain-open-dev/stores';
import { getLocale } from '../locales/localization.js';
import { currentColorScheme } from '../theme/color-scheme.js';
import { toolTheme } from '../theme/moss-roles.js';
import { readThemeChoice, readUseGroupThemes } from '../theme/theme-choice.js';
import { effectiveTheme, type LibraryTheme } from '../theme/theme-library.js';
import type { GroupStore } from '../groups/group-store.js';
import type { MossStore } from '../moss-store.js';

/**
 * How Moss presents its UI right now, as told to a Tool iframe when it loads.
 * A Tool of a group that has a theme gets that theme, unless the user turned
 * group themes off. A change of locale or color scheme must also be announced
 * with `MossStore.broadcastUiHintsChange`, and a change of theme with
 * `broadcastThemeHints`.
 */
export function currentUiHints(groupTheme?: LibraryTheme): UiHints {
  const colorScheme = currentColorScheme();
  const candidates = [
    readUseGroupThemes(window.localStorage) ? groupTheme : undefined,
    readThemeChoice(window.localStorage),
  ];
  return {
    locale: getLocale(),
    colorScheme,
    theme: toolTheme(effectiveTheme(candidates, colorScheme).resolved),
  };
}

/** The group's theme, or none if it cannot be read. */
export async function groupThemeOf(
  groupStore: GroupStore | undefined,
): Promise<LibraryTheme | undefined> {
  if (!groupStore) return undefined;
  try {
    return await toPromise(groupStore.groupTheme);
  } catch (e) {
    console.warn('Failed to read the group theme:', e);
    return undefined;
  }
}

/** Tells every running Tool the color scheme and the theme that now apply to it. */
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
      const message: ParentToAppletMessage = {
        type: 'ui-hints-change',
        hints: { colorScheme, theme },
      };
      await mossStore.emitParentToAppletMessage(message, [appletId]);
    }),
  );
}

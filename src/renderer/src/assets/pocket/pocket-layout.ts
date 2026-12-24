/**
 * What the asset dialog is opened for: `search` finds an asset to open, `pocket`
 * shows the saved assets, and the two select modes let a Tool ask the user for
 * an asset from any source.
 */
export type PocketMode = 'search' | 'pocket' | 'select' | 'select-no-create';

export interface PocketLayout {
  /** What a click on an asset does. */
  action: 'open' | 'select';
  /** Whether the dialog names its task in a title. */
  title: boolean;
  search: boolean;
  /** Whether a search hit offers to save itself to the Pocket. */
  hitsToPocket: boolean;
  createNew: boolean;
  recentlyCreated: boolean;
  pocketContent: boolean;
  /** The keys that open this dialog, shown as a hint. */
  shortcut: string | undefined;
}

/** The parts of the asset dialog that each mode shows. */
export function pocketLayout(mode: PocketMode): PocketLayout {
  switch (mode) {
    case 'search':
      return {
        action: 'open',
        title: false,
        search: true,
        hitsToPocket: true,
        createNew: false,
        recentlyCreated: false,
        pocketContent: false,
        shortcut: 'Alt + S',
      };
    case 'pocket':
      return {
        action: 'open',
        title: false,
        search: false,
        hitsToPocket: false,
        createNew: false,
        recentlyCreated: true,
        pocketContent: true,
        shortcut: 'Alt + P',
      };
    case 'select':
    case 'select-no-create':
      return {
        action: 'select',
        title: true,
        search: true,
        hitsToPocket: false,
        createNew: mode === 'select',
        recentlyCreated: true,
        pocketContent: true,
        shortcut: undefined,
      };
  }
}

/**
 * The dialog to show after the user asks for `requested` from a nav button or
 * a shortcut: asking again for the open one closes it, and a select picker
 * stays, because a Tool is waiting for its answer.
 */
export function nextOpenDialog(
  current: PocketMode | undefined,
  requested: 'search' | 'pocket',
): PocketMode | undefined {
  if (current === 'select' || current === 'select-no-create') return current;
  return current === requested ? undefined : requested;
}

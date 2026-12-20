import { DnaHashB64, EntryHashB64 } from '@holochain/client';

/**
 * The groups that a Tool's cross-group view shows content from, so that the
 * group sidebar can connect each of them to the view.
 *
 * @param toolApplets - the running instances of the Tool
 * @param shownApplets - the instances that the view reports as shown, or
 *   undefined when the view reports nothing, which means all of them
 * @param appletsByGroup - each group with the instances that it holds
 * @returns the groups, in the order of `appletsByGroup`
 */
export function groupsShownInCrossGroupView(
  toolApplets: EntryHashB64[],
  shownApplets: EntryHashB64[] | undefined,
  appletsByGroup: Array<[DnaHashB64, EntryHashB64[]]>,
): DnaHashB64[] {
  const shown = new Set(
    shownApplets ? toolApplets.filter((hash) => shownApplets.includes(hash)) : toolApplets,
  );
  return appletsByGroup
    .filter(([_group, applets]) => applets.some((hash) => shown.has(hash)))
    .map(([group]) => group);
}

import type { AsyncStatus } from '@holochain-open-dev/stores';
import type { AppletId } from '@theweave/api';
import type { AppletMetaData, GroupAppletsMetaData } from '@theweave/group-client';

/**
 * The name to show for a Tool: the group's name for it when stewards set
 * one, else the name chosen when the Tool was installed.
 */
export function toolDisplayName(
  applet: { custom_name: string },
  metaData: AppletMetaData | undefined,
): string {
  const groupName = metaData?.name?.trim();
  return groupName ? groupName : applet.custom_name;
}

/**
 * The display name of a Tool, given the status of its group's metadata
 * store. Until that store loads, this is the install name.
 */
export function toolNameFromStatus(
  metaData: AsyncStatus<GroupAppletsMetaData | undefined>,
  appletId: AppletId,
  applet: { custom_name: string },
): string {
  return toolDisplayName(
    applet,
    metaData.status === 'complete' ? metaData.value?.[appletId] : undefined,
  );
}

function normalize(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/**
 * Whether `name` collides with one of `takenNames`, ignoring case and
 * surrounding space. `ownName` is the current name of the Tool being
 * renamed, so that it can keep its name or change only its case.
 */
export function isToolNameTaken(name: string, takenNames: string[], ownName?: string): boolean {
  const wanted = normalize(name);
  if (ownName !== undefined && normalize(ownName) === wanted) return false;
  return takenNames.some((taken) => normalize(taken) === wanted);
}

/** A copy of a Tool's metadata with its group name set, or removed when blank. */
export function withToolName(metaData: AppletMetaData | undefined, name: string): AppletMetaData {
  const { name: _old, ...rest } = metaData ?? { tags: [] };
  const trimmed = name.trim();
  return trimmed ? { ...rest, name: trimmed } : rest;
}

/** Raised when a Tool would get a name that another Tool in the group has. */
export class ToolNameTakenError extends Error {
  constructor(public toolName: string) {
    super(`A Tool named "${toolName}" already exists in this group.`);
    this.name = 'ToolNameTakenError';
  }
}

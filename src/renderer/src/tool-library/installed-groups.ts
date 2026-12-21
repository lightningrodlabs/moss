import type { DnaHashB64 } from '@holochain/client';
import type { ToolCompatibilityId } from '@theweave/moss-types';

/** One installed Tool and the groups it belongs to. */
export type InstalledTool = { toolCompatibilityId: ToolCompatibilityId; groups: DnaHashB64[] };

/**
 * The groups each Tool is installed in, for the Library's "Installed in X
 * groups" status. A group counts once even if the Tool is installed in it twice.
 */
export function groupsByTool(installs: InstalledTool[]): Record<ToolCompatibilityId, DnaHashB64[]> {
  const result: Record<ToolCompatibilityId, DnaHashB64[]> = {};
  for (const { toolCompatibilityId, groups } of installs) {
    for (const group of groups) {
      const list = (result[toolCompatibilityId] ??= []);
      if (!list.includes(group)) list.push(group);
    }
  }
  return result;
}

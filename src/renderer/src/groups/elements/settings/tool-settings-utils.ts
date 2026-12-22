import { EntryHash } from '@holochain/client';
import { GroupStore } from '../../group-store';
import { notify, notifyError } from '@holochain-open-dev/elements';
import { msg } from '@lit/localize';

export async function deprecateTool(groupStore: GroupStore, appletHash: EntryHash) {
  try {
    await groupStore.groupClient.archiveApplet(appletHash);
    await groupStore.allAdvertisedApplets.reload();
    notify(msg('Tool retired.'));
  } catch (e) {
    notifyError(msg('Failed to retire the Tool (see console for details).'));
    console.error(e);
  }
}

export async function undeprecateTool(groupStore: GroupStore, appletHash: EntryHash) {
  try {
    await groupStore.groupClient.unarchiveApplet(appletHash);
    await groupStore.allAdvertisedApplets.reload();
    notify(msg('Tool reinstated.'));
  } catch (e) {
    notifyError(msg('Failed to reinstate the Tool (see console for details).'));
    console.error(e);
  }
}

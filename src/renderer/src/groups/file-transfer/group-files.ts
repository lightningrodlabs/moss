import type { GroupClient } from '@theweave/group-client';
import { FileDownloads } from './file-downloads.js';
import { FileShares } from './file-shares.js';
import { GroupFileTransferTransport } from './group-transport.js';

/**
 * The files that members of one group exchange. This outlives the group store,
 * which Moss replaces when groups or Tools change, so that running downloads
 * continue.
 */
export class GroupFiles {
  readonly shares = new FileShares();
  readonly transport: GroupFileTransferTransport;
  readonly downloads: FileDownloads;

  constructor(groupClient: GroupClient) {
    this.transport = new GroupFileTransferTransport(groupClient, this.shares);
    this.downloads = new FileDownloads(this.transport, groupClient.myPubKey);
  }

  /** Sends through the client of the current group store. */
  use(groupClient: GroupClient) {
    this.transport.groupClient = groupClient;
  }

  cleanup() {
    this.downloads.cleanup();
  }
}

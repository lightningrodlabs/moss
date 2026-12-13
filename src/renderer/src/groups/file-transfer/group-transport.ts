import type { AgentPubKey } from '@holochain/client';
import type { FileTransferMessage, GroupClient } from '@theweave/group-client';
import type { FileShares } from './file-shares.js';
import type { FileTransferTransport } from './types.js';

/**
 * Carries file chunks over the group's arbitrary remote signals, which take
 * raw bytes. Requests from other members go to the offered files; replies go
 * to whoever is downloading.
 */
export class GroupFileTransferTransport implements FileTransferTransport {
  private listeners = new Set<(message: FileTransferMessage) => void>();

  constructor(
    private groupClient: GroupClient,
    private shares: FileShares,
  ) {}

  async send(to: AgentPubKey, message: FileTransferMessage): Promise<void> {
    await this.groupClient.remoteSignalArbitrary({ type: 'file-transfer', payload: message }, [to]);
  }

  onMessage(listener: (message: FileTransferMessage) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  receive(message: FileTransferMessage): void {
    [...this.listeners].forEach((listener) => listener(message));
    this.shares
      .answer(message, this)
      .catch((e) => console.warn(`[file-transfer] failed to answer ${message.kind}: ${e}`));
  }
}

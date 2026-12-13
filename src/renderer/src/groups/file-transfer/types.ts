import type { AgentPubKey } from '@holochain/client';
import type { FileTransferMessage } from '@theweave/group-client';

/**
 * Small enough that progress is visible and chat messages get through in
 * between. Both ends must use the same value.
 */
export const FILE_CHUNK_SIZE = 128 * 1024;

/** Point-to-point delivery of file chunks between group members. */
export interface FileTransferTransport {
  send(to: AgentPubKey, message: FileTransferMessage): Promise<void>;
  onMessage(listener: (message: FileTransferMessage) => void): () => void;
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

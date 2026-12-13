import type { FileTransferMessage } from '@theweave/group-client';
import { cleanFileName, type FileOffer, MAX_FILE_BYTES } from '../foyer-attachment.js';
import { FILE_CHUNK_SIZE, type FileTransferTransport, sha256Hex } from './types.js';

/**
 * The files this member offers to one group. They stay on disk and are read
 * chunk by chunk, so an offer costs no memory. The browser forgets the files
 * when the window reloads, which ends the offers.
 */
export class FileShares {
  private files = new Map<string, File>();

  async offer(file: File): Promise<FileOffer> {
    if (file.size > MAX_FILE_BYTES) throw new Error('The file is too large');
    const sha256 = await sha256Hex(await file.arrayBuffer());
    const fileId = crypto.randomUUID();
    this.files.set(fileId, file);
    return { kind: 'file', fileId, name: cleanFileName(file.name), size: file.size, sha256 };
  }

  has(fileId: string): boolean {
    return this.files.has(fileId);
  }

  async answer(message: FileTransferMessage, transport: FileTransferTransport): Promise<void> {
    if (message.kind !== 'chunk-request') return;
    const { transferId, fileId, from, index } = message;
    const file = this.files.get(fileId);
    if (!file) return transport.send(from, { kind: 'unavailable', transferId });
    const start = index * FILE_CHUNK_SIZE;
    if (!Number.isInteger(index) || index < 0 || start >= file.size) return;
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.slice(start, start + FILE_CHUNK_SIZE).arrayBuffer());
    } catch (e) {
      // The browser refuses to read a file that changed since it was chosen.
      console.warn('An offered file can no longer be read:', e);
      this.files.delete(fileId);
      return transport.send(from, { kind: 'unavailable', transferId });
    }
    await transport.send(from, { kind: 'chunk', transferId, index, bytes });
  }
}

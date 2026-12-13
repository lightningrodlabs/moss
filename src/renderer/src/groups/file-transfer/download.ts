import type { AgentPubKey } from '@holochain/client';
import { downloadChunks } from '../chunked-download.js';
import type { FileOffer } from '../foyer-attachment.js';
import { FILE_CHUNK_SIZE, type FileTransferTransport, sha256Hex } from './types.js';

export type DownloadOptions = { chunkTimeoutMs: number; chunkAttempts: number; window: number };

export const DEFAULT_DOWNLOAD_OPTIONS: DownloadOptions = {
  chunkTimeoutMs: 30_000,
  chunkAttempts: 2,
  window: 4,
};

/** The sender answered, but does not have the file any more. */
export class FileUnavailableError extends Error {
  constructor() {
    super('The sender no longer has the file');
  }
}

/**
 * Fetches an offered file from its sender. Group signals do not prove who
 * sent them, so the result counts only when it matches the hash in the offer,
 * which arrived in a message with a verified sender.
 */
export async function downloadFile(
  transport: FileTransferTransport,
  me: AgentPubKey,
  sender: AgentPubKey,
  offer: FileOffer,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS,
): Promise<Uint8Array> {
  const transferId = crypto.randomUUID();
  // Ends the other open requests when one of them fails.
  const stop = new AbortController();
  const anyStop = AbortSignal.any([signal, stop.signal]);

  const requestChunk = (index: number) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const finish = (settle: () => void) => {
        clearTimeout(timer);
        unsubscribe();
        anyStop.removeEventListener('abort', onAbort);
        settle();
      };
      const onAbort = () => finish(() => reject(anyStop.reason));
      const timer = setTimeout(
        () => finish(() => reject(new Error(`Timed out after ${options.chunkTimeoutMs}ms`))),
        options.chunkTimeoutMs,
      );
      // Listen before sending so a fast reply cannot slip past the listener.
      const unsubscribe = transport.onMessage((m) => {
        if (m.transferId !== transferId) return;
        if (m.kind === 'unavailable') finish(() => reject(new FileUnavailableError()));
        if (m.kind === 'chunk' && m.index === index) finish(() => resolve(m.bytes));
      });
      anyStop.addEventListener('abort', onAbort);
      transport
        .send(sender, {
          kind: 'chunk-request',
          transferId,
          fileId: offer.fileId,
          from: me,
          index,
        })
        .catch((e) => finish(() => reject(e)));
    });

  const fetchChunk = async (index: number): Promise<Uint8Array> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await requestChunk(index);
      } catch (e) {
        const final = e instanceof FileUnavailableError || anyStop.aborted;
        if (final || attempt >= options.chunkAttempts) throw e;
      }
    }
  };

  try {
    const bytes = await downloadChunks({
      totalSize: offer.size,
      chunkSize: FILE_CHUNK_SIZE,
      window: options.window,
      signal: anyStop,
      fetchChunk,
      onProgress,
    });
    if ((await sha256Hex(bytes)) !== offer.sha256) {
      throw new Error('The received file does not match the sha256 of the offer');
    }
    return bytes;
  } finally {
    stop.abort();
  }
}

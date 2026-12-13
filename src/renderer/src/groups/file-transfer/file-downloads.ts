import { type AgentPubKey, encodeHashToBase64 } from '@holochain/client';
import { type Readable, type Writable, writable } from 'svelte/store';
import type { FileOffer } from '../foyer-attachment.js';
import { downloadFile, FileUnavailableError } from './download.js';
import { FILE_CHUNK_SIZE, type FileTransferTransport } from './types.js';

export type DownloadState =
  | { state: 'offered' }
  | { state: 'downloading'; done: number; total: number }
  // A Blob, so that the browser can move a large file out of memory.
  | { state: 'done'; blob: Blob }
  | { state: 'failed'; reason: 'interrupted' | 'unavailable' };

/**
 * The sender chooses the file id, so the id alone does not say which offer is
 * meant: another member can repeat it with a different file.
 */
function offerKey(sender: AgentPubKey, { fileId, sha256 }: FileOffer): string {
  return `${encodeHashToBase64(sender)}#${fileId}#${sha256}`;
}

/**
 * The files this member accepted from one group. The state lives outside the
 * view, so a download goes on while the user looks at something else.
 */
export class FileDownloads {
  private states = new Map<string, Writable<DownloadState>>();
  private running = new Map<string, AbortController>();

  constructor(
    private transport: FileTransferTransport,
    private me: AgentPubKey,
    private download: typeof downloadFile = downloadFile,
  ) {}

  state(sender: AgentPubKey, offer: FileOffer): Readable<DownloadState> {
    return this.writableState(offerKey(sender, offer));
  }

  /** Resolves with the file, or with undefined when the download did not finish. */
  async accept(sender: AgentPubKey, offer: FileOffer): Promise<Blob | undefined> {
    const key = offerKey(sender, offer);
    if (this.running.has(key)) return undefined;
    const state = this.writableState(key);
    const abort = new AbortController();
    this.running.set(key, abort);
    state.set({
      state: 'downloading',
      done: 0,
      total: Math.max(1, Math.ceil(offer.size / FILE_CHUNK_SIZE)),
    });
    try {
      const bytes = await this.download(
        this.transport,
        this.me,
        sender,
        offer,
        (done, total) => {
          if (!abort.signal.aborted) state.set({ state: 'downloading', done, total });
        },
        abort.signal,
      );
      if (abort.signal.aborted) return undefined;
      const blob = new Blob([bytes as BlobPart]);
      state.set({ state: 'done', blob });
      return blob;
    } catch (e) {
      if (abort.signal.aborted) return undefined;
      console.warn('Failed to download an offered file:', e);
      const reason = e instanceof FileUnavailableError ? 'unavailable' : 'interrupted';
      state.set({ state: 'failed', reason });
      return undefined;
    } finally {
      // After a cancel, the entry can already belong to a new download.
      if (this.running.get(key) === abort) this.running.delete(key);
    }
  }

  cancel(sender: AgentPubKey, offer: FileOffer) {
    this.cancelKey(offerKey(sender, offer));
  }

  private cancelKey(key: string) {
    const abort = this.running.get(key);
    if (!abort) return;
    this.running.delete(key);
    this.writableState(key).set({ state: 'offered' });
    abort.abort();
  }

  cleanup() {
    for (const key of [...this.running.keys()]) this.cancelKey(key);
  }

  private writableState(key: string): Writable<DownloadState> {
    let state = this.states.get(key);
    if (!state) {
      state = writable<DownloadState>({ state: 'offered' });
      this.states.set(key, state);
    }
    return state;
  }
}

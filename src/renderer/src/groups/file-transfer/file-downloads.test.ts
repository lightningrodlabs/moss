import { describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import type { FileOffer } from '../foyer-attachment.js';
import { downloadFile, FileUnavailableError } from './download.js';
import { FileDownloads } from './file-downloads.js';
import type { FileTransferTransport } from './types.js';

const ME = new Uint8Array(39).fill(1);
const SENDER = new Uint8Array(39).fill(2);
const offer: FileOffer = {
  kind: 'file',
  fileId: 'f',
  name: 'a.bin',
  size: 3,
  sha256: 'a'.repeat(64),
};
const transport: FileTransferTransport = { send: async () => {}, onMessage: () => () => {} };

/** Downloads whose outcome the test decides. */
function setup() {
  const calls: {
    progress: (done: number, total: number) => void;
    signal: AbortSignal;
    resolve: (bytes: Uint8Array) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const download = vi.fn<Parameters<typeof downloadFile>, ReturnType<typeof downloadFile>>(
    (_transport, _me, _sender, _offer, progress, signal) =>
      new Promise((resolve, reject) => {
        calls.push({ progress, signal, resolve, reject });
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  );
  const downloads = new FileDownloads(transport, ME, download);
  const states: string[] = [];
  downloads.state(SENDER, offer).subscribe((s) => states.push(s.state));
  return { calls, download, downloads, states, state: () => get(downloads.state(SENDER, offer)) };
}

describe('FileDownloads', () => {
  it('goes from offered to downloading to done', async () => {
    const { calls, downloads, states, state } = setup();
    const accepted = downloads.accept(SENDER, offer);
    expect(state()).toEqual({ state: 'downloading', done: 0, total: 1 });
    calls[0].progress(1, 2);
    expect(state()).toEqual({ state: 'downloading', done: 1, total: 2 });
    calls[0].resolve(new Uint8Array([1, 2, 3]));
    const blob = await accepted;
    expect(blob?.size).toBe(3);
    expect(state()).toEqual({ state: 'done', blob });
    expect(states).toEqual(['offered', 'downloading', 'downloading', 'done']);
  });

  it('ignores a second accept while downloading', async () => {
    const { download, downloads } = setup();
    void downloads.accept(SENDER, offer);
    expect(await downloads.accept(SENDER, offer)).toBeUndefined();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('returns to offered after cancel, and can be accepted again', async () => {
    const { calls, downloads, state } = setup();
    const accepted = downloads.accept(SENDER, offer);
    downloads.cancel(SENDER, offer);
    expect(await accepted).toBeUndefined();
    expect(calls[0].signal.aborted).toBe(true);
    expect(state()).toEqual({ state: 'offered' });
    const again = downloads.accept(SENDER, offer);
    calls[1].resolve(new Uint8Array(3));
    expect((await again)?.size).toBe(3);
  });

  it('is interrupted on a timeout and can be accepted again', async () => {
    const { calls, downloads, state } = setup();
    const accepted = downloads.accept(SENDER, offer);
    calls[0].reject(new Error('Timed out'));
    expect(await accepted).toBeUndefined();
    expect(state()).toEqual({ state: 'failed', reason: 'interrupted' });
    void downloads.accept(SENDER, offer);
    expect(state().state).toBe('downloading');
  });

  it('is unavailable when the sender no longer has the file', async () => {
    const { calls, downloads, state } = setup();
    const accepted = downloads.accept(SENDER, offer);
    calls[0].reject(new FileUnavailableError());
    await accepted;
    expect(state()).toEqual({ state: 'failed', reason: 'unavailable' });
  });

  it('aborts running downloads on cleanup', async () => {
    const { calls, downloads } = setup();
    void downloads.accept(SENDER, offer);
    downloads.cleanup();
    expect(calls[0].signal.aborted).toBe(true);
  });

  it('keeps offers apart that reuse a file id', async () => {
    const { calls, downloads, state } = setup();
    const other = new Uint8Array(39).fill(3);
    const copied = { ...offer, sha256: 'b'.repeat(64) };
    const accepted = downloads.accept(other, copied);
    calls[0].resolve(new Uint8Array(3));
    await accepted;
    expect(get(downloads.state(other, copied)).state).toBe('done');
    expect(state()).toEqual({ state: 'offered' });
    expect(get(downloads.state(SENDER, copied))).toEqual({ state: 'offered' });
  });
});

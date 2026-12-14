import { describe, expect, it } from 'vitest';
import type { AgentPubKey } from '@holochain/client';
import type { FileTransferMessage } from '@theweave/group-client';
import { type FileOffer, MAX_FILE_BYTES } from '../foyer-attachment.js';
import { downloadFile, type DownloadOptions, FileUnavailableError } from './download.js';
import { FileShares } from './file-shares.js';
import { FILE_CHUNK_SIZE, type FileTransferTransport } from './types.js';

const SENDER = new Uint8Array(39).fill(1);
const RECEIVER = new Uint8Array(39).fill(2);
const FAST: DownloadOptions = { chunkTimeoutMs: 500, chunkAttempts: 2, window: 4 };

/** Two members joined by an in-memory channel. `drop` simulates lost signals. */
function connect(shares: FileShares, drop: (m: FileTransferMessage) => boolean = () => false) {
  const log: FileTransferMessage[] = [];
  const listeners = new Set<(m: FileTransferMessage) => void>();
  const toReceiver: FileTransferTransport = {
    send: async (_to: AgentPubKey, m) => {
      log.push(m);
      if (!drop(m)) setTimeout(() => [...listeners].forEach((l) => l(m)));
    },
    onMessage: () => () => {},
  };
  const receiver: FileTransferTransport = {
    send: async (_to: AgentPubKey, m) => {
      log.push(m);
      if (!drop(m)) setTimeout(() => void shares.answer(m, toReceiver));
    },
    onMessage: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { receiver, toReceiver, log, listeners };
}

function fileOf(size: number, name = 'data.bin'): File {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = (i * 31) % 251;
  return new File([bytes], name);
}

const get = (
  transport: FileTransferTransport,
  offer: FileOffer,
  onProgress: (done: number, total: number) => void = () => {},
  signal: AbortSignal = new AbortController().signal,
) => downloadFile(transport, RECEIVER, SENDER, offer, onProgress, signal, FAST);

describe('file transfer', () => {
  it('transfers a file of 3.5 chunks and reports progress', async () => {
    const shares = new FileShares();
    const file = fileOf(FILE_CHUNK_SIZE * 3.5);
    const offer = await shares.offer(file);
    const progress: string[] = [];
    const bytes = await get(connect(shares).receiver, offer, (d, t) => progress.push(`${d}/${t}`));
    expect(Buffer.from(bytes).equals(Buffer.from(await file.arrayBuffer()))).toBe(true);
    expect(progress).toEqual(['1/4', '2/4', '3/4', '4/4']);
  });

  it('transfers an empty file', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(0));
    expect(await get(connect(shares).receiver, offer)).toHaveLength(0);
  });

  it('sends no chunk before one is requested', async () => {
    const shares = new FileShares();
    const { log, receiver } = connect(shares);
    const offer = await shares.offer(fileOf(10));
    expect(log).toEqual([]);
    await get(receiver, offer);
    expect(log.map((m) => m.kind)).toEqual(['chunk-request', 'chunk']);
  });

  it('rejects a result that does not match the offer', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(10));
    const { receiver } = connect(shares);
    await expect(get(receiver, { ...offer, sha256: 'a'.repeat(64) })).rejects.toThrow(/sha256/i);
    await expect(get(receiver, { ...offer, size: 11 })).rejects.toThrow(/expected 11/);
  });

  it('asks again for a chunk that was lost', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(FILE_CHUNK_SIZE * 2));
    let lost = false;
    const { receiver } = connect(shares, (m) => {
      if (m.kind !== 'chunk' || m.index !== 1 || lost) return false;
      return (lost = true);
    });
    expect(await get(receiver, offer)).toHaveLength(offer.size);
    expect(lost).toBe(true);
  });

  it('fails when the sender stops answering, and stops listening', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(FILE_CHUNK_SIZE * 8));
    const { receiver, listeners } = connect(shares, (m) => m.kind === 'chunk' && m.index >= 2);
    await expect(get(receiver, offer)).rejects.toThrow(/Timed out/);
    expect(listeners.size).toBe(0);
  });

  it('fails at once when the sender no longer has the file', async () => {
    const offer = await new FileShares().offer(fileOf(10));
    const { receiver, log } = connect(new FileShares());
    await expect(get(receiver, offer)).rejects.toBeInstanceOf(FileUnavailableError);
    expect(log.map((m) => m.kind)).toEqual(['chunk-request', 'unavailable']);
  });

  it('answers unavailable when the file changed or was deleted on disk', async () => {
    const shares = new FileShares();
    const file = fileOf(10);
    const offer = await shares.offer(file);
    file.slice = () => {
      throw new DOMException('gone', 'NotReadableError');
    };
    await expect(get(connect(shares).receiver, offer)).rejects.toBeInstanceOf(FileUnavailableError);
    expect(shares.has(offer.fileId)).toBe(false);
  });

  it('stops requesting chunks after abort', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(FILE_CHUNK_SIZE * 20));
    const { receiver, log, listeners } = connect(shares);
    const abort = new AbortController();
    const download = get(receiver, offer, (done) => done === 1 && abort.abort(), abort.signal);
    await expect(download).rejects.toThrow(/abort/i);
    const requests = () => log.filter((m) => m.kind === 'chunk-request').length;
    const before = requests();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(requests()).toBe(before);
    expect(before).toBeLessThan(10);
    expect(listeners.size).toBe(0);
  });

  it('keeps answering through a second transport', async () => {
    const shares = new FileShares();
    const offer = await shares.offer(fileOf(10));
    await get(connect(shares).receiver, offer);
    expect(await get(connect(shares).receiver, offer)).toHaveLength(10);
  });

  it('ignores an index outside the file', async () => {
    const shares = new FileShares();
    const { fileId } = await shares.offer(fileOf(10));
    const { toReceiver, log } = connect(shares);
    for (const index of [1, -1, 0.5, NaN]) {
      await shares.answer(
        { kind: 'chunk-request', transferId: 't', fileId, from: RECEIVER, index },
        toReceiver,
      );
    }
    expect(log).toEqual([]);
  });

  it('refuses to offer a file over the limit', async () => {
    const file = fileOf(1);
    Object.defineProperty(file, 'size', { value: MAX_FILE_BYTES + 1 });
    await expect(new FileShares().offer(file)).rejects.toThrow(/too large/);
  });
});

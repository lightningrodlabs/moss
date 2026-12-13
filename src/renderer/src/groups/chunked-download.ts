export type ChunkedDownload = {
  totalSize: number;
  chunkSize: number;
  /** How many chunks are requested at the same time. */
  window: number;
  signal?: AbortSignal;
  fetchChunk(index: number): Promise<Uint8Array>;
  onProgress(done: number, total: number): void;
};

/**
 * Assembles a byte stream from chunks that are fetched one by one from a
 * peer. The first chunk that fails or has the wrong length ends the download.
 */
export async function downloadChunks(download: ChunkedDownload): Promise<Uint8Array> {
  const { totalSize, chunkSize, signal } = download;
  const chunkCount = Math.ceil(totalSize / chunkSize);
  const bytes = new Uint8Array(totalSize);
  let done = 0;
  let next = 0;
  let failed = false;
  // Each worker pulls the next unclaimed chunk until the stream is complete,
  // which keeps `window` requests in flight without any per-chunk bookkeeping.
  const worker = async () => {
    while (next < chunkCount && !failed) {
      const index = next++;
      try {
        signal?.throwIfAborted();
        const chunk = await download.fetchChunk(index);
        signal?.throwIfAborted();
        const expectedLength = Math.min(chunkSize, totalSize - index * chunkSize);
        if (chunk.length !== expectedLength) {
          throw new Error(`Chunk ${index} has ${chunk.length} bytes, expected ${expectedLength}`);
        }
        bytes.set(chunk, index * chunkSize);
        done++;
        download.onProgress(done, chunkCount);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, download.window) }, worker));
  return bytes;
}

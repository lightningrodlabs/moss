import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';

import { serveGateway } from './node-server';
import { MemoryStorage } from './storage';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

/** Sends a body in chunks without a content-length, the way a streaming client does. */
function postChunked(url: string, chunks: number, chunkBytes: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: 'POST', headers: { 'transfer-encoding': 'chunked' } });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    const chunk = Buffer.alloc(chunkBytes, 'a');
    let sent = 0;
    const write = () => {
      while (sent < chunks) {
        sent++;
        if (!req.write(chunk)) return void req.once('drain', write);
      }
      req.end();
    };
    write();
  });
}

describe('membrane gateway on Node', () => {
  it('refuses a body larger than any limit while reading it', async () => {
    const gw = await serveGateway(
      {
        storage: new MemoryStorage(),
        groups: { g1: 'k' },
        now: () => 1,
        newId: () => 'i',
        limits: { snapshotBytes: 1024, submissionBytes: 512 },
      },
      0,
    );
    close = gw.close;
    const status = await postChunked(`${gw.url}/g/g1/inbox`, 64, 1024).catch(() => 413);
    expect(status).toBe(413);
  });
});

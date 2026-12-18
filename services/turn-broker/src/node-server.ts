// Runs the broker on Node, for a droplet or for local development.
//
//   ADMIN_KEY=a-long-random-key PROVIDER=coturn COTURN_SECRET=... \
//   COTURN_URLS=turn:turn.example.org:3478 DATA_FILE=/var/lib/turn-broker/data.json \
//   PORT=8787 node dist/node-server.js
//
// The server listens on 127.0.0.1 unless HOST says otherwise; put a TLS
// reverse proxy in front of it.

import http from 'node:http';

import { envFromVars } from './env.js';
import { fileStorage } from './file-storage.js';
import { createBroker, type BrokerEnv } from './handler.js';
import { memoryStorage } from './storage.js';

// The largest request body is a small JSON document or a group update.
const MAX_BODY_BYTES = 64 * 1024;

/** Starts an HTTP server for the broker. Resolves once it listens. */
export function serveBroker(
  env: BrokerEnv,
  port: number,
  host = '127.0.0.1',
): Promise<{ url: string; close(): Promise<void> }> {
  const broker = createBroker(env);
  const server = http.createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).byteLength;
        if (size > MAX_BODY_BYTES) {
          res.writeHead(413, { connection: 'close' }).end('Too large');
          req.destroy();
          return;
        }
        chunks.push(chunk as Buffer);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const request = new Request(`http://${req.headers.host ?? host}${req.url ?? '/'}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
      });
      const response = await broker(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error('[turn-broker]', e instanceof Error ? e.message : 'request failed');
      res.writeHead(500).end('Internal error');
    }
  });
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        url: `http://${host}:${actualPort}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const dataFile = process.env.DATA_FILE;
  const env = envFromVars(process.env, dataFile ? fileStorage(dataFile) : memoryStorage());
  void serveBroker(env, Number(process.env.PORT ?? 8787), process.env.HOST ?? '127.0.0.1').then(
    ({ url }) => console.log(`turn broker listening on ${url}`),
  );
}

// Runs the gateway handler on Node, for a droplet or for local development.
//
//   GATEWAY_GROUPS='{"my-group":"a-long-random-key"}' \
//   GATEWAY_DATA=/var/lib/membrane-gateway/data.json PORT=8787 \
//   node dist/node-server.js
//
// Behind a reverse proxy, set TRUST_PROXY=1 so that the rate limit counts the
// address in X-Forwarded-For and not the proxy's address.

import http from 'node:http';
import { randomUUID } from 'node:crypto';

import { createGateway, DEFAULT_LIMITS, type GatewayEnv } from './handler.js';
import { FileStorage, MemoryStorage } from './storage.js';

/** Starts an HTTP server for the handler. Resolves once it listens. */
export function serveGateway(
  env: GatewayEnv,
  port: number,
  host = '127.0.0.1',
  opts: { trustProxy?: boolean } = {},
): Promise<{ url: string; close(): Promise<void> }> {
  const gateway = createGateway(env);
  const limits = { ...DEFAULT_LIMITS, ...env.limits };
  // No request the handler accepts is larger than this; stop reading past it.
  const maxBody = Math.max(limits.snapshotBytes, limits.submissionBytes, 64 * 1024);
  const server = http.createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).byteLength;
        if (size > maxBody) {
          res.writeHead(413, { connection: 'close' }).end('Too large');
          req.destroy();
          return;
        }
        chunks.push(chunk as Buffer);
      }
      const body = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const request = new Request(`http://${req.headers.host ?? host}${req.url ?? '/'}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      });
      const forwarded = opts.trustProxy
        ? String(req.headers['x-forwarded-for'] ?? '')
            .split(',')[0]
            ?.trim()
        : undefined;
      const client = forwarded || req.socket.remoteAddress || 'unknown';
      const response = await gateway.fetch(request, client);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error('[membrane-gateway]', e);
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
  const groups = JSON.parse(process.env.GATEWAY_GROUPS ?? '{}') as Record<string, string>;
  const dataFile = process.env.GATEWAY_DATA;
  void serveGateway(
    {
      storage: dataFile ? new FileStorage(dataFile) : new MemoryStorage(),
      groups,
      now: () => Date.now(),
      newId: () => randomUUID(),
    },
    Number(process.env.PORT ?? 8787),
    process.env.HOST ?? '127.0.0.1',
    { trustProxy: process.env.TRUST_PROXY === '1' },
  ).then(({ url }) => console.log(`membrane gateway listening on ${url}`));
}

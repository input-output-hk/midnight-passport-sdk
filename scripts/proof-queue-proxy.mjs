import { createServer, request } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {{response: import('node:http').ServerResponse, resolve: (acquired: boolean) => void}} Pending */

/** Forward binary proof requests without storing their witnesses or logging bodies. */
/** @param {{upstreamPort: number, parallel?: number, maxWaiting?: number}} config */
export function createProofQueueProxy({ upstreamPort, parallel = 2, maxWaiting = 64 }) {
  if (
    !Number.isSafeInteger(upstreamPort) ||
    upstreamPort < 1 ||
    upstreamPort > 65535 ||
    !Number.isSafeInteger(parallel) ||
    parallel < 1 ||
    !Number.isSafeInteger(maxWaiting) ||
    maxWaiting < 1
  )
    throw new Error('Invalid loopback proof queue configuration.');

  let active = 0;
  /** @type {Pending[]} */
  const waiting = [];
  const grant = () => {
    while (active < parallel && waiting.length) {
      const item = waiting.shift();
      if (!item) break;
      if (item.response.destroyed) item.resolve(false);
      else {
        active++;
        item.resolve(true);
      }
    }
  };
  /** @param {import('node:http').ServerResponse} response */
  const acquire = (response) => {
    if (active < parallel) {
      active++;
      return Promise.resolve(true);
    }
    if (waiting.length >= maxWaiting) return Promise.resolve(false);
    return new Promise((resolveWait) => {
      const item = { response, resolve: resolveWait };
      waiting.push(item);
      response.once('close', () => {
        const index = waiting.indexOf(item);
        if (index >= 0) {
          waiting.splice(index, 1);
          resolveWait(false);
        }
      });
    });
  };
  /** @param {import('node:http').IncomingMessage} incoming
   *  @param {import('node:http').ServerResponse} response
   *  @param {(() => void) | undefined} [release] */
  const forward = (incoming, response, release) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      release?.();
    };
    response.once('finish', done);
    response.once('close', done);
    const headers = { ...incoming.headers, host: `127.0.0.1:${upstreamPort}` };
    delete headers.connection;
    const upstream = request(
      {
        host: '127.0.0.1',
        port: upstreamPort,
        path: incoming.url,
        method: incoming.method,
        headers,
      },
      (reply) => {
        const replyHeaders = { ...reply.headers };
        delete replyHeaders.connection;
        response.writeHead(reply.statusCode ?? 502, replyHeaders);
        reply.pipe(response);
      },
    );
    upstream.on('error', () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    incoming.once('aborted', () => upstream.destroy());
    response.once('close', () => upstream.destroy());
    incoming.pipe(upstream);
  };

  const server = createServer(async (incoming, response) => {
    if (incoming.method === 'GET' && incoming.url === '/version') {
      forward(incoming, response);
      return;
    }
    if (incoming.method !== 'POST' || (incoming.url !== '/prove' && incoming.url !== '/check')) {
      response.writeHead(404).end();
      return;
    }
    const acquired = await acquire(response);
    if (!acquired) {
      if (!response.destroyed) response.writeHead(503).end();
      return;
    }
    forward(incoming, response, () => {
      active--;
      grant();
    });
  });
  server.requestTimeout = 300_000;
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createProofQueueProxy({ upstreamPort: 16321 });
  server.listen(16320, '127.0.0.1', () => {
    console.log('passport-proof-queue: loopback 16320 -> owned prover 16321, two requests');
  });
  const stop = () => server.close();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

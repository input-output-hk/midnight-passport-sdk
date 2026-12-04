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
    let completed = false;
    let uncertain = false;
    const done = () => {
      if (completed) return;
      completed = true;
      // The client may have disconnected while the prover kept working. Only
      // the complete upstream reply proves that its slot can be reused.
      release?.();
    };
    const unknown = () => {
      if (!response.destroyed) response.destroy();
      // A broken upstream connection does not prove that computation stopped.
      // Retain this slot until the owned proxy is restarted and reconciled.
      if (release && !completed && !uncertain) {
        uncertain = true;
        console.error('passport-proof-queue: upstream proof completion unknown; slot retained');
      }
    };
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
        reply.once('end', () => (reply.complete ? done() : unknown()));
        reply.once('aborted', unknown);
        reply.once('error', unknown);
        reply.once('close', () => {
          if (!reply.complete) unknown();
        });
        response.once('close', () => {
          // Keep reading the upstream reply after a browser timeout. Destroying
          // it here would free capacity before the prover finished its job.
          reply.unpipe(response);
          reply.resume();
        });
        const replyHeaders = { ...reply.headers };
        delete replyHeaders.connection;
        if (!response.destroyed) {
          response.writeHead(reply.statusCode ?? 502, replyHeaders);
          reply.pipe(response);
        } else reply.resume();
      },
    );
    upstream.on('error', () => {
      if (!response.destroyed && !response.headersSent) response.writeHead(502).end();
      unknown();
    });
    incoming.once('aborted', () => upstream.destroy());
    incoming.pipe(upstream);
  };

  const server = createServer(async (incoming, response) => {
    // The local Vite page and its wallet worker use a different loopback port.
    // Answer only their proof preflight; it must not occupy a proving slot.
    if (incoming.method === 'OPTIONS' && (incoming.url === '/prove' || incoming.url === '/check')) {
      const origin = incoming.headers.origin;
      const requestedMethod = incoming.headers['access-control-request-method'];
      const requestedHeaders = incoming.headers['access-control-request-headers'];
      const allowedHeaders = new Set(['content-type', 'b3', 'traceparent']);
      const headers =
        requestedHeaders?.split(',').map((header) => header.trim().toLowerCase()) ?? [];
      if (
        (origin !== 'http://localhost:5173' && origin !== 'http://127.0.0.1:5173') ||
        requestedMethod !== 'POST' ||
        headers.some((header) => !allowedHeaders.has(header))
      ) {
        response.writeHead(403).end();
        return;
      }
      response
        .writeHead(204, {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': 'content-type, b3, traceparent',
          'access-control-max-age': '600',
          vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
        })
        .end();
      return;
    }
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

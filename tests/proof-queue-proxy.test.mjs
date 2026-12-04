import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createProofQueueProxy } from '../scripts/proof-queue-proxy.mjs';

/** @param {import('node:http').Server} server @returns {Promise<number>} */
const listen = (server) =>
  new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      resolve(address.port);
    }),
  );
/** @param {import('node:http').Server} server @returns {Promise<void>} */
const close = (server) => new Promise((resolve) => server.close(() => resolve()));

test('one loopback queue bounds wallet and browser proof bursts without changing binary bodies', async () => {
  let active = 0;
  let peak = 0;
  const prover = createServer(async (request, response) => {
    if (request.url === '/version') return response.end('9.0.2');
    const body = [];
    for await (const chunk of request) body.push(chunk);
    active++;
    peak = Math.max(peak, active);
    try {
      await delay(5);
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      response.end(Buffer.concat(body));
    } finally {
      active--;
    }
  });
  const upstreamPort = await listen(prover);
  const proxy = createProofQueueProxy({ upstreamPort, parallel: 2 });
  const port = await listen(proxy);
  try {
    const proofs = await Promise.all(
      Array.from({ length: 14 }, async (_, index) => {
        const answer = await fetch(`http://127.0.0.1:${port}/prove`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: Uint8Array.of(index),
        });
        assert.equal(answer.status, 200);
        return new Uint8Array(await answer.arrayBuffer());
      }),
    );
    assert.equal(peak, 2);
    assert.deepEqual(
      proofs.map((bytes) => bytes[0]),
      Array.from({ length: 14 }, (_, i) => i),
    );
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/version`)).text(), '9.0.2');
    assert.equal((await fetch(`http://127.0.0.1:${port}/unknown`)).status, 404);
  } finally {
    await close(proxy);
    await close(prover);
  }
});

test('only the local browser can preflight binary proof requests without using an upstream slot', async () => {
  let upstreamRequests = 0;
  const prover = createServer((_request, response) => {
    upstreamRequests++;
    response.end('unexpected');
  });
  const upstreamPort = await listen(prover);
  const proxy = createProofQueueProxy({ upstreamPort });
  const port = await listen(proxy);
  try {
    /** @param {string} origin @param {string} [path] @param {string} [method] @param {string} [headers] */
    const preflight = (origin, path = '/prove', method = 'POST', headers = 'content-type') =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': method,
          'access-control-request-headers': headers,
        },
      });
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
      for (const path of ['/prove', '/check']) {
        const answer = await preflight(origin, path);
        assert.equal(answer.status, 204);
        assert.equal(answer.headers.get('access-control-allow-origin'), origin);
        assert.equal(answer.headers.get('access-control-allow-methods'), 'POST');
        assert.equal(
          answer.headers.get('access-control-allow-headers'),
          'content-type, b3, traceparent',
        );
      }
    }
    assert.equal(
      (await preflight('http://localhost:5173', '/prove', 'POST', 'b3, content-type, traceparent'))
        .status,
      204,
    );
    assert.equal((await preflight('https://elsewhere.example')).status, 403);
    assert.equal((await preflight('http://localhost:5173', '/prove', 'DELETE')).status, 403);
    assert.equal(
      (await preflight('http://localhost:5173', '/prove', 'POST', 'authorization')).status,
      403,
    );
    assert.equal((await preflight('http://localhost:5173', '/unknown')).status, 404);
    assert.equal(upstreamRequests, 0);
  } finally {
    await close(proxy);
    await close(prover);
  }
});

test('a disconnected browser holds its proof slot until the prover completes', async () => {
  let releaseFirst = () => {};
  const firstMayFinish = new Promise((resolve) => {
    releaseFirst = () => resolve(undefined);
  });
  let firstStarted = () => {};
  const firstAccepted = new Promise((resolve) => {
    firstStarted = () => resolve(undefined);
  });
  let active = 0;
  let peak = 0;
  let accepted = 0;
  const prover = createServer(async (request, response) => {
    for await (const _chunk of request) {
      // Drain the binary request without retaining witness bytes.
    }
    active++;
    peak = Math.max(peak, active);
    accepted++;
    if (accepted === 1) {
      firstStarted();
      await firstMayFinish;
    }
    response.end('ok');
    active--;
  });
  const upstreamPort = await listen(prover);
  const proxy = createProofQueueProxy({ upstreamPort, parallel: 1 });
  const port = await listen(proxy);
  try {
    const abort = new AbortController();
    const first = fetch(`http://127.0.0.1:${port}/prove`, {
      method: 'POST',
      body: Uint8Array.of(1),
      signal: abort.signal,
    });
    await firstAccepted;
    abort.abort();
    await assert.rejects(first, /abort/i);
    const second = fetch(`http://127.0.0.1:${port}/prove`, {
      method: 'POST',
      body: Uint8Array.of(2),
    });
    await delay(30);
    assert.equal(accepted, 1, 'the second request must wait for upstream completion');
    releaseFirst();
    assert.equal((await second).status, 200);
    assert.equal(accepted, 2);
    assert.equal(peak, 1);
  } finally {
    releaseFirst();
    await close(proxy);
    await close(prover);
  }
});

test('a truncated upstream reply fails the browser response and retains uncertain capacity', async () => {
  const prover = createServer(async (request, response) => {
    for await (const _chunk of request) {
      // Drain the binary request without retaining witness bytes.
    }
    response.writeHead(200, { 'content-length': '10' });
    response.write('x');
    await delay(10);
    response.socket?.destroy();
  });
  const upstreamPort = await listen(prover);
  const proxy = createProofQueueProxy({ upstreamPort, parallel: 1 });
  const port = await listen(proxy);
  try {
    await assert.rejects(
      async () => {
        const reply = await fetch(`http://127.0.0.1:${port}/prove`, {
          method: 'POST',
          body: Uint8Array.of(3),
          signal: AbortSignal.timeout(1000),
        });
        await reply.arrayBuffer();
      },
      (error) => error instanceof Error && error.name !== 'TimeoutError',
    );
  } finally {
    await close(proxy);
    await close(prover);
  }
});

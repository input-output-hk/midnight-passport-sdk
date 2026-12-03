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

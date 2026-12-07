import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureNightDepositAnchor } from '../src/midnames/night-send-anchor.js';

const head = '0x' + 'a'.repeat(64);
function node(options: { changed?: boolean; height?: string } = {}): typeof fetch {
  return async (_url, init) => {
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    const result =
      method === 'chain_getFinalizedHead'
        ? head
        : method === 'chain_getHeader'
          ? { number: options.height ?? '0x7' }
          : options.changed
            ? '0x' + 'b'.repeat(64)
            : head;
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  };
}

test('capture retains only a node-canonical finalized pre-submit anchor', async () => {
  assert.deepEqual(await captureNightDepositAnchor('http://127.0.0.1:9944', node()), {
    height: 7,
    hash: head.slice(2),
  });
  await assert.rejects(captureNightDepositAnchor('http://127.0.0.1:9944', node({ changed: true })));
  await assert.rejects(captureNightDepositAnchor('http://127.0.0.1:9944', node({ height: '0xg' })));
  await assert.rejects(captureNightDepositAnchor('https://example.com', node()));
});

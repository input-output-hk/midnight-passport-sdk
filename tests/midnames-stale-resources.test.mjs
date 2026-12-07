import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertIndependentResources } from '../examples/midnames-local/night-stale-resources.mjs';

/** @param {string} night @param {bigint} dust */
const transaction = (night, dust) => ({
  intents: new Map([
    [
      1,
      {
        dustActions: { spends: [{ oldNullifier: dust }] },
        guaranteedUnshieldedOffer: { inputs: [{ intentHash: night, outputNo: 0 }] },
      },
    ],
  ]),
});

test('stale-state probe requires independent NIGHT and DUST resources', () => {
  assert.doesNotThrow(() => assertIndependentResources(transaction('a', 1n), transaction('b', 2n)));
  assert.throws(() => assertIndependentResources(transaction('a', 1n), transaction('a', 2n)));
  assert.throws(() => assertIndependentResources(transaction('a', 1n), transaction('b', 1n)));
  assert.throws(() => assertIndependentResources(transaction('a', 1n), { intents: new Map() }));
});

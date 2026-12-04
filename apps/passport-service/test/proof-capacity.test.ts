import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { limitedProvingProvider } from '../src/proof-capacity.ts';

test('one deployment wave cannot flood the local prover with circuit requests', async () => {
  let active = 0;
  let peak = 0;
  const base = {
    check: async () => [1n],
    prove: async (bytes: Uint8Array) => {
      active++;
      peak = Math.max(peak, active);
      try {
        if (active > 2) throw new Error('Failed Proof Server response: code="429"');
        await delay(2);
        return bytes;
      } finally {
        active--;
      }
    },
    lookupKey: async () => undefined,
  };
  const limited = limitedProvingProvider(base, 2);
  const proofs = await Promise.all(
    Array.from({ length: 14 }, (_, index) => limited.prove(Uint8Array.of(index), 'circuit')),
  );
  assert.equal(peak, 2);
  assert.deepEqual(
    proofs.map((proof) => proof[0]),
    Array.from({ length: 14 }, (_, i) => i),
  );
});

test('only a proof-server capacity refusal is retried', async () => {
  let attempts = 0;
  const limited = limitedProvingProvider({
    check: async () => [],
    prove: async () => {
      attempts++;
      if (attempts === 1) throw new Error('Failed Proof Server response: code="429"');
      return Uint8Array.of(7);
    },
    lookupKey: async () => undefined,
  });
  assert.deepEqual(await limited.prove(Uint8Array.of(1), 'circuit'), Uint8Array.of(7));
  assert.equal(attempts, 2);
  const refusing = limitedProvingProvider({
    check: async () => [],
    prove: async () => {
      throw new Error('invalid witness');
    },
    lookupKey: async () => undefined,
  });
  await assert.rejects(() => refusing.prove(Uint8Array.of(1), 'circuit'), /invalid witness/);
});

test('JobQueueFull retries the same proof at most twice, including a wrapped refusal', async () => {
  let attempts = 0;
  const limited = limitedProvingProvider({
    check: async () => [],
    prove: async (bytes: Uint8Array) => {
      attempts++;
      if (attempts < 3)
        throw new Error('proof request rejected', { cause: new Error('JobQueueFull') });
      return bytes;
    },
    lookupKey: async () => undefined,
  });
  const input = Uint8Array.of(3);
  assert.deepEqual(await limited.prove(input, 'circuit'), input);
  assert.equal(attempts, 3);
  const exhausted = limitedProvingProvider({
    check: async () => [],
    prove: async () => {
      attempts++;
      throw new Error('JobQueueFull');
    },
    lookupKey: async () => undefined,
  });
  await assert.rejects(() => exhausted.prove(input, 'circuit'), /JobQueueFull/);
  assert.equal(attempts, 6);
});

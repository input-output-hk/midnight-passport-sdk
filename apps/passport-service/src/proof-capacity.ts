import { setTimeout as delay } from 'node:timers/promises';
import type { ProvingProvider } from '@midnightntwrk/ledger-v9';

/** Only explicit prover admission refusals are safe to retry before any submission. */
function proofQueueFull(cause: unknown): boolean {
  let current = cause;
  for (let depth = 0; depth < 4 && current instanceof Error; depth++) {
    if (
      /\bJobQueueFull\b/.test(current.message) ||
      /Failed Proof Server response:.*code="429"/.test(current.message)
    )
      return true;
    current = current.cause;
  }
  return false;
}

/** Bound one transaction's circuit burst before it reaches a small local prover. */
export function limitedProvingProvider(base: ProvingProvider, parallel = 2): ProvingProvider {
  if (!Number.isSafeInteger(parallel) || parallel < 1)
    throw new Error('Proof concurrency must be a positive integer.');
  const slots = Array.from({ length: parallel }, () => Promise.resolve());
  let next = 0;
  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    const slot = next++ % parallel;
    const previous = slots[slot];
    let release!: () => void;
    slots[slot] = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return await work();
        } catch (error) {
          // A proof computation is safe to repeat. A transaction submission is not.
          if (attempt >= 2 || !proofQueueFull(error)) throw error;
          await delay(150 * (attempt + 1));
        }
      }
    } finally {
      release();
    }
  };
  return {
    check: (...args) => run(() => base.check(...args)),
    prove: (...args) => run(() => base.prove(...args)),
    lookupKey: (...args) => base.lookupKey(...args),
  };
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { finalizedUnfencedWithdrawal } from '../apps/passport-dapp/e2e/midnames-payment-proof-gate.mjs';

const withdrawal = 'a'.repeat(64);

test('a failed journal read cannot interrupt an owner or wallet proof', async () => {
  let finalityChecks = 0;
  assert.equal(
    await finalizedUnfencedWithdrawal(
      async () => {
        throw new Error('IndexedDB temporarily unavailable');
      },
      async () => {
        finalityChecks++;
      },
    ),
    false,
  );
  assert.equal(finalityChecks, 0);
});

test('only a canonically finalized withdrawal with no deposit fence permits interruption', async () => {
  /** @param {string} hash */
  const finalized = async (hash) => assert.equal(hash, withdrawal);
  assert.equal(await finalizedUnfencedWithdrawal(async () => undefined, finalized), false);
  assert.equal(
    await finalizedUnfencedWithdrawal(async () => ({ withdrawal: null, deposit: null }), finalized),
    false,
  );
  assert.equal(
    await finalizedUnfencedWithdrawal(
      async () => ({ withdrawal, deposit: 'b'.repeat(64) }),
      finalized,
    ),
    false,
  );
  assert.equal(
    await finalizedUnfencedWithdrawal(
      async () => ({ withdrawal, deposit: null }),
      async () => {
        throw new Error('withdrawal not final');
      },
    ),
    false,
  );
  assert.equal(
    await finalizedUnfencedWithdrawal(async () => ({ withdrawal, deposit: null }), finalized),
    true,
  );
});

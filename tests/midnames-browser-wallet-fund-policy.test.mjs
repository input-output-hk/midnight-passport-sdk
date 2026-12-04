import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BROWSER_WALLET_FUND_AMOUNTS,
  browserWalletFundingPlan,
} from '../scripts/midnames-browser-wallet-fund-policy.mjs';

test('one local recipient has one bounded original, regardless of status', () => {
  const state = mkdtempSync(join(tmpdir(), 'passport-browser-wallet-fund-'));
  const address = `mn_addr_undeployed1${'a'.repeat(60)}`;
  try {
    const plan = browserWalletFundingPlan(state, state, address, '--send');
    assert.deepEqual(plan.amounts, [100_000_000n, 100_000_000_000n]);
    assert.equal(
      BROWSER_WALLET_FUND_AMOUNTS.reduce((sum, amount) => sum + amount),
      100_100_000_000n,
    );
    writeFileSync(plan.receiptPath, JSON.stringify({ status: 'complete' }));
    assert.throws(
      () => browserWalletFundingPlan(state, state, address, '--send'),
      /Original transfer exists/,
    );
    assert.throws(
      () => browserWalletFundingPlan(state, state, address, '--check'),
      /Expected --send/,
    );
    assert.throws(
      () => browserWalletFundingPlan(state, state, 'mn_addr_preview1' + 'a'.repeat(60), '--send'),
      /local unshielded/,
    );
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});

test('only an exact pre-submit refusal can reuse the same local wallet original', () => {
  const state = mkdtempSync(join(tmpdir(), 'passport-browser-wallet-retry-'));
  const address = `mn_addr_undeployed1${'b'.repeat(60)}`;
  try {
    const plan = browserWalletFundingPlan(state, state, address, '--send');
    const refusal = {
      schemaVersion: 1,
      status: 'pre-submit-refused',
      networkId: 'undeployed',
      recipient: address,
      amounts: plan.amounts.map(String),
      error: 'Job Queue full',
    };
    writeFileSync(plan.receiptPath, JSON.stringify(refusal));
    assert.deepEqual(
      browserWalletFundingPlan(state, state, address, '--retry-pre-submit').prior,
      refusal,
    );
    const legacyUnfunded = {
      ...refusal,
      amounts: ['100000000', '1000000000000'],
      error: 'Insufficient funds',
    };
    writeFileSync(plan.receiptPath, JSON.stringify(legacyUnfunded));
    assert.deepEqual(
      browserWalletFundingPlan(state, state, address, '--retry-pre-submit').prior,
      legacyUnfunded,
    );
    for (const unsafe of [
      { ...refusal, status: 'fenced' },
      { ...refusal, amounts: ['100000000', '1000000000000'] },
      { ...legacyUnfunded, transaction: { hash: 'a'.repeat(64) } },
      { ...refusal, transaction: { hash: 'a'.repeat(64) } },
    ]) {
      writeFileSync(plan.receiptPath, JSON.stringify(unsafe));
      assert.throws(
        () => browserWalletFundingPlan(state, state, address, '--retry-pre-submit'),
        /not a matching pre-submit refusal/,
      );
    }
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});

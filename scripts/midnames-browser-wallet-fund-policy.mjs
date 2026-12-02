import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const BROWSER_WALLET_FUND_AMOUNTS = [100_000_000n, 5_000_000_000_000n];

/** One local synthetic wallet gets one original transfer; a new ID cannot bypass its fence. */
/** @param {string} stateDir @param {string} reference @param {string} recipient @param {string} mode */
export function browserWalletFundingPlan(stateDir, reference, recipient, mode) {
  assert.equal(mode, '--send', 'Expected --send for an explicit local wallet transfer.');
  assert.ok(
    isAbsolute(stateDir) && resolve(stateDir) === stateDir,
    'Use an absolute state directory.',
  );
  assert.ok(
    isAbsolute(reference) && resolve(reference) === reference,
    'Use an absolute reference.',
  );
  assert.match(
    recipient,
    /^mn_addr_undeployed1[a-z0-9]{20,180}$/,
    'Use a local unshielded address.',
  );
  const key = createHash('sha256').update(recipient).digest('hex').slice(0, 24);
  const receiptPath = join(stateDir, `browser-wallet-fund-${key}.json`);
  assert.ok(
    !existsSync(receiptPath),
    `Original transfer exists; inspect ${receiptPath} before retrying.`,
  );
  return {
    stateDir,
    reference,
    recipient,
    receiptPath,
    bytesPath: join(stateDir, `browser-wallet-fund-${key}.private.bin`),
    registry: join(stateDir, 'registry-candidate.json'),
    amounts: BROWSER_WALLET_FUND_AMOUNTS,
  };
}

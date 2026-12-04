import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

export const BROWSER_WALLET_FUND_AMOUNTS = [100_000_000n, 100_000_000_000n];
const LEGACY_UNFUNDED_AMOUNTS = ['100000000', '1000000000000'];

/** One local synthetic wallet gets one original transfer; a new ID cannot bypass its fence. */
/** @param {string} stateDir @param {string} reference @param {string} recipient @param {string} mode */
export function browserWalletFundingPlan(stateDir, reference, recipient, mode) {
  assert.ok(
    mode === '--send' || mode === '--retry-pre-submit',
    'Expected --send or --retry-pre-submit for an explicit local wallet transfer.',
  );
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
  const amounts = BROWSER_WALLET_FUND_AMOUNTS.map(String);
  let prior;
  if (mode === '--retry-pre-submit') {
    assert.ok(existsSync(receiptPath), `No original transfer exists at ${receiptPath}.`);
    const stat = lstatSync(receiptPath);
    assert.ok(stat.isFile() && !stat.isSymbolicLink(), 'Original receipt must be a regular file.');
    const parsed = JSON.parse(readFileSync(receiptPath, 'utf8'));
    assert.ok(
      parsed?.schemaVersion === 1 &&
        parsed.status === 'pre-submit-refused' &&
        parsed.networkId === 'undeployed' &&
        parsed.recipient === recipient &&
        Array.isArray(parsed.amounts) &&
        parsed.amounts.length === amounts.length &&
        (parsed.amounts.every(
          (/** @type {unknown} */ amount, /** @type {number} */ index) => amount === amounts[index],
        ) ||
          (parsed.error === 'Insufficient funds' &&
            parsed.amounts.every(
              (/** @type {unknown} */ amount, /** @type {number} */ index) =>
                amount === LEGACY_UNFUNDED_AMOUNTS[index],
            ))) &&
        !('transaction' in parsed) &&
        !('returned' in parsed) &&
        !('block' in parsed) &&
        !('submissions' in parsed) &&
        (!parsed.attempts || (Array.isArray(parsed.attempts) && parsed.attempts.length < 5)),
      'Original transfer is not a matching pre-submit refusal; reconcile it before retrying.',
    );
    prior = parsed;
  } else {
    assert.ok(
      !existsSync(receiptPath),
      `Original transfer exists; inspect ${receiptPath} before retrying.`,
    );
  }
  return {
    stateDir,
    reference,
    recipient,
    receiptPath,
    bytesPath: join(stateDir, `browser-wallet-fund-${key}.private.bin`),
    registry: join(stateDir, 'registry-candidate.json'),
    amounts: BROWSER_WALLET_FUND_AMOUNTS,
    prior,
  };
}

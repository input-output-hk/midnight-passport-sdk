import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackgroundError } from '@input-output-hk/mn-passport-account/background';
import {
  checkedNightWithdrawalFeeReply,
  NightWithdrawalFeeWorkerError,
  validateWalletReply,
  walletBackgroundError,
} from '../src/wallet/dev-wallet.js';

test('worker failures keep the connector API error taxonomy and never expose provider details', () => {
  for (const code of ['Closed', 'Unavailable'] as const) {
    const error = walletBackgroundError(new BackgroundError(code));
    assert.equal(error.type, 'DAppConnectorAPIError');
    assert.equal(error.code, 'Disconnected');
  }
  const error = walletBackgroundError(new Error('private-provider-detail'));
  assert.equal(error.type, 'DAppConnectorAPIError');
  assert.equal(error.code, 'InternalError');
  assert.doesNotMatch(error.reason, /private-provider/);
  assert.equal(error.cause, undefined);
  const release = walletBackgroundError(new Error('private-provider-detail'), 'deposit-release');
  assert.match(release.reason, /reservation could not be released/);
  assert.doesNotMatch(release.reason, /outcome is unknown|private-provider/);
});

test('worker reply validation strips extensions and refuses malformed balances before UI publication', () => {
  assert.deepEqual(
    validateWalletReply('getUnshieldedAddress', {
      unshieldedAddress: 'test',
      privateExtension: 'drop',
    }),
    { unshieldedAddress: 'test' },
  );
  assert.deepEqual(validateWalletReply('getUnshieldedBalances', { ['00'.repeat(32)]: 1n }), {
    ['00'.repeat(32)]: 1n,
  });
  for (const value of [
    null,
    [],
    { bad: 1n },
    { ['00'.repeat(32)]: -1n },
    { ['00'.repeat(32)]: '1' },
  ])
    assert.throws(() => validateWalletReply('getUnshieldedBalances', value), /Invalid worker/);
  assert.throws(() => validateWalletReply('getDustBalance', { balance: 1n }), /Invalid worker/);
  assert.throws(
    () =>
      validateWalletReply('getConnectionStatus', {
        status: 'disconnected',
        networkId: 'undeployed',
      }),
    /Invalid worker/,
  );
});

test('NIGHT fee worker projects only fixed stage and cleanup diagnostics', () => {
  const bytes = Uint8Array.of(1, 2);
  const prepared = checkedNightWithdrawalFeeReply({ status: 'prepared', bytes });
  assert.deepEqual(prepared, bytes);
  assert.notEqual(prepared, bytes);
  for (const cleanup of ['reverted', 'unknown']) {
    assert.throws(
      () =>
        checkedNightWithdrawalFeeReply({
          status: 'failed',
          stage: 'sign',
          cleanup,
          privateProviderMessage: 'secret must not cross',
        }),
      (error) => {
        assert.ok(error instanceof NightWithdrawalFeeWorkerError);
        assert.equal(error.type, 'DAppConnectorAPIError');
        assert.equal(error.code, 'InternalError');
        assert.equal(error.stage, 'sign');
        assert.equal(error.cleanup, cleanup);
        assert.doesNotMatch(error.message, /secret must not cross/);
        return true;
      },
    );
  }
  for (const value of [
    { status: 'prepared', bytes: new Uint8Array() },
    { status: 'prepared', bytes: 'private value' },
    { status: 'failed', stage: 'private value', cleanup: 'unknown' },
    { status: 'failed', stage: 'sign', cleanup: 'private value' },
  ])
    assert.throws(
      () => checkedNightWithdrawalFeeReply(value),
      /Invalid balanced NIGHT withdrawal reply/,
    );
});

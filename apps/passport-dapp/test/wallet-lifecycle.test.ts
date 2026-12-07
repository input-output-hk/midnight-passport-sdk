import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devWalletSession } from '../src/wallet/lifecycle.ts';
import type { DevWalletConnectedApi } from '../src/wallet/dev-wallet.ts';

test('wallet stop invalidates existing handles, new connections and late balance reads', async () => {
  let resolve!: (v: Record<string, bigint>) => void;
  let stops = 0;
  const api = {
    getUnshieldedBalances: () =>
      new Promise<Record<string, bigint>>((r) => {
        resolve = r;
      }),
    getConnectionStatus: async () => ({ status: 'connected' as const, networkId: 'undeployed' }),
  } as DevWalletConnectedApi;
  const wallet = devWalletSession('undeployed', api, async () => {
    stops++;
  });
  const handle = await wallet.descriptor.connect('undeployed');
  await assert.rejects(wallet.descriptor.connect('testnet'), { code: 'InvalidRequest' });
  const pending = handle.getUnshieldedBalances();
  const refused = assert.rejects(pending, { code: 'Disconnected' });
  await Promise.all([wallet.stop(), wallet.stop()]);
  resolve({ NIGHT: 1n });
  await refused;
  await assert.rejects(handle.getConnectionStatus(), { code: 'Disconnected' });
  await assert.rejects(wallet.descriptor.connect('undeployed'), { code: 'Disconnected' });
  assert.equal(stops, 1);
});

test('failed runtime cleanup still leaves the old session invalid and is not repeated', async () => {
  let stops = 0;
  const wallet = devWalletSession('undeployed', {} as DevWalletConnectedApi, async () => {
    stops++;
    throw new Error('cleanup failed');
  });
  await assert.rejects(wallet.stop(), /cleanup failed/);
  await assert.rejects(wallet.stop(), /cleanup failed/);
  await assert.rejects(wallet.descriptor.connect('undeployed'), { code: 'Disconnected' });
  assert.equal(stops, 1);
});

test('internal NIGHT observation is guarded by the wallet lifetime and absent from connector', async () => {
  let finish!: (available: boolean) => void;
  let finishSubmit!: (identifier: string) => void;
  const wallet = devWalletSession('undeployed', {} as DevWalletConnectedApi, async () => {}, {
    getAddress: async () => 'b'.repeat(64),
    hasOutput: () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    prepareDeposit: async () => ({ hash: 'a'.repeat(64), identifiers: ['01' + 'b'.repeat(64)] }),
    submitDeposit: () =>
      new Promise<string>((resolve) => {
        finishSubmit = resolve;
      }),
    releaseUnfencedDeposit: async () => true,
    inspectSavedDeposit: async () => {
      throw new Error('Unexpected terminal inspection in wallet lifetime fixture.');
    },
    balanceWithdrawalFee: async () => {
      throw new Error('Unexpected fee balance in wallet lifetime fixture.');
    },
    prepareDustRegistration: async () => {
      throw new Error('Unexpected DUST registration in wallet lifetime fixture.');
    },
    submitDustRegistration: async () => {
      throw new Error('Unexpected DUST submission in wallet lifetime fixture.');
    },
  });
  const bridge = wallet.nightBridge;
  assert.ok(bridge);
  const connector = await wallet.descriptor.connect('undeployed');
  assert.equal('nightBridge' in connector, false);
  assert.equal(await bridge.getAddress(), 'b'.repeat(64));
  const pending = bridge.hasOutput({
    transactionHash: 'e'.repeat(64),
    intentHash: 'd'.repeat(64),
    outputNo: 0,
    owner: 'b'.repeat(64),
    type: '00'.repeat(32),
    value: 4n,
  });
  const refusal = assert.rejects(pending, { code: 'Disconnected' });
  const submitted = bridge.submitDeposit({
    hash: 'a'.repeat(64),
    identifiers: ['01' + 'b'.repeat(64)],
  });
  const uncertain = assert.rejects(submitted, {
    code: 'Disconnected',
    reason: /outcome is unknown/,
  });
  await wallet.stop();
  finish(true);
  finishSubmit('01' + 'b'.repeat(64));
  await refusal;
  await uncertain;
  await assert.rejects(bridge.getAddress(), { code: 'Disconnected' });
});

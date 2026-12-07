import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import type { WalletFacade } from '@midnightntwrk/wallet-sdk-facade';
import { openBrowserNightSendJournal } from '../src/midnames/night-send-journal.js';
import {
  exactFencedNightDeposit,
  journaledNightBridgeOutput,
  supersededUnfencedNightDeposit,
} from '../src/wallet/night-deposit-fence.js';
import { deviceNightDeposit } from '../src/wallet/night-deposit.js';
import { NIGHT_SEND_OPERATIONS, type NightSendIntent } from '../src/midnames/night-send.js';
import type { NightBridgeTransaction } from '../src/midnames/night-bridge-output.js';
import type { GuaranteedNightDepositScan } from '../src/midnames/night-terminal-scan.js';
import type { readFinalizedNightLeg } from '../src/midnames/night-finality.js';

const scope = {
  networkId: 'undeployed' as const,
  source: 'a'.repeat(64),
  credentialId: 'b'.repeat(64),
};
const output = {
  transactionHash: 'c'.repeat(64),
  intentHash: 'd'.repeat(64),
  outputNo: 0,
  owner: 'e'.repeat(64),
  type: '00'.repeat(32),
  value: 4n,
};
const intent: NightSendIntent = {
  requestId: 'a1234567-a123-4123-8123-a123456789ab',
  networkId: 'undeployed',
  source: scope.source,
  bridge: output.owner,
  asset: 'NIGHT',
  amount: '4',
  name: 'alice.night',
  target: 'f'.repeat(64),
  providerId: `midnames:${'1'.repeat(64)}`,
  namespace: 'night',
  operations: NIGHT_SEND_OPERATIONS,
};
const withdrawal = { hash: output.transactionHash, identifiers: ['00' + '1'.repeat(64)] };
const deposit = { hash: '2'.repeat(64), identifiers: ['01' + '3'.repeat(64)] };

test('worker dispatch requires the matching committed original in IndexedDB', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  assert.equal(
    await exactFencedNightDeposit(scope, deposit, output, intent.target, factory),
    false,
  );
  await journal.createIntent(intent);
  await journal.fenceLeg('withdraw', withdrawal);
  assert.equal(
    await exactFencedNightDeposit(scope, deposit, output, intent.target, factory),
    false,
  );
  await journal.fenceLeg('deposit', deposit);
  assert.equal(await exactFencedNightDeposit(scope, deposit, output, intent.target, factory), true);
  for (const [changedScope, changedDeposit, changedOutput, changedTarget] of [
    [scope, { ...deposit, hash: '4'.repeat(64) }, output, intent.target],
    [scope, deposit, { ...output, owner: '5'.repeat(64) }, intent.target],
    [scope, deposit, { ...output, value: 3n }, intent.target],
    [scope, deposit, output, '6'.repeat(64)],
  ] as const)
    assert.equal(
      await exactFencedNightDeposit(
        changedScope,
        changedDeposit,
        changedOutput,
        changedTarget,
        factory,
      ),
      false,
    );
  await assert.rejects(
    () =>
      exactFencedNightDeposit(
        { ...scope, credentialId: '7'.repeat(64) },
        deposit,
        output,
        intent.target,
        factory,
      ),
    /credential|Stored NIGHT|scope/i,
  );
  journal.close();
});

test('worker dispatch binds the signed original to the atomic encrypted evidence fence', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  const sealedOriginal = {
    version: 1 as const,
    nonce: new Uint8Array(12).fill(1),
    ciphertext: new Uint8Array(17).fill(2),
  };
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    assert.equal(
      await exactFencedNightDeposit(scope, deposit, output, intent.target, factory, sealedOriginal),
      false,
    );
    await journal.fenceDeposit(deposit, {
      beforeSubmit: { height: 7, hash: '8'.repeat(64) },
      sealedOriginal,
    });
    assert.equal(
      await exactFencedNightDeposit(scope, deposit, output, intent.target, factory, sealedOriginal),
      true,
    );
    const changed = { ...sealedOriginal, ciphertext: new Uint8Array(17).fill(3) };
    assert.equal(
      await exactFencedNightDeposit(scope, deposit, output, intent.target, factory, changed),
      false,
    );
  } finally {
    journal.close();
  }
});

test('only a competing durable review or fence releases an unfenced repair original', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  const reviewed = { ...intent, recipientBindingId: 'acc-s3r1.1' as const };
  const replacementA = { hash: '4'.repeat(64), identifiers: ['01' + '5'.repeat(64)] };
  const replacementB = { hash: '6'.repeat(64), identifiers: ['01' + '7'.repeat(64)] };
  await journal.createIntent(reviewed);
  await journal.fenceLeg('withdraw', withdrawal);
  await journal.fenceLeg('deposit', deposit);
  const approve = () =>
    journal.approveFailedDepositRepair(reviewed, withdrawal, deposit, reviewed, async () => true);
  const firstReview = await approve();
  const superseded = (original: typeof replacementA, reviewId = firstReview) =>
    supersededUnfencedNightDeposit(scope, original, output, reviewed.target, reviewId, factory);
  assert.equal(await superseded(replacementA), false);
  const secondReview = await approve();
  assert.notEqual(firstReview, secondReview);
  assert.equal(await superseded(replacementA), true);
  assert.equal(await superseded(replacementA, secondReview), false);
  assert.equal(await superseded(deposit), false);
  assert.equal(
    await supersededUnfencedNightDeposit(
      scope,
      replacementA,
      { ...output, owner: '8'.repeat(64) },
      reviewed.target,
      firstReview,
      factory,
    ),
    false,
  );
  await journal.fenceFailedDepositRepair(
    reviewed,
    withdrawal,
    deposit,
    replacementB,
    secondReview,
    async () => true,
  );
  assert.equal(await superseded(replacementA), true);
  assert.equal(await superseded(replacementB, secondReview), false);
  const thirdReview = await journal.approveFailedDepositRepair(
    reviewed,
    withdrawal,
    replacementB,
    reviewed,
    async () => true,
  );
  assert.equal(await superseded(replacementA), true);
  assert.equal(await superseded(replacementB, thirdReview), false);
  journal.close();
});

test('worker terminal repair requires the encrypted original and the same finalized absence block', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  const reviewed = { ...intent, recipientBindingId: 'acc-s3r1.1' };
  const beforeSubmit = { height: 7, hash: '8'.repeat(64) };
  const evidence = {
    beforeSubmit,
    sealedOriginal: {
      version: 1 as const,
      nonce: new Uint8Array(12).fill(1),
      ciphertext: new Uint8Array(17).fill(2),
    },
  };
  const scan = {
    status: 'ABSENT_AFTER_TTL' as const,
    beforeSubmit,
    finalized: { height: 8, hash: '9'.repeat(64), timestamp: 100 },
    expiresAt: new Date(99).toISOString(),
    scannedBlocks: 2,
    indexerOriginalPresent: false,
    releaseAuthorized: false as const,
  };
  const transaction: NightBridgeTransaction = {
    transactionHash: () => withdrawal.hash,
    identifiers: () => [...withdrawal.identifiers],
    intents: new Map([
      [
        0,
        {
          intentHash: () => output.intentHash,
          guaranteedUnshieldedOffer: {
            inputs: [],
            outputs: [{ owner: output.owner, type: output.type, value: output.value }],
          },
        },
      ],
    ]),
  };
  try {
    await journal.createIntent(reviewed);
    await journal.fenceLeg('withdraw', withdrawal);
    await journal.fenceDeposit(deposit, evidence);
    const reviewId = await journal.approveTerminalDepositRepair(
      reviewed,
      withdrawal,
      deposit,
      reviewed,
      async () => scan,
    );
    const verify = (terminal: GuaranteedNightDepositScan, restarted = false) =>
      journaledNightBridgeOutput(
        scope,
        reviewed.target,
        output,
        'indexer',
        'node',
        factory,
        async (_indexer, _node, leg) =>
          leg.hash === withdrawal.hash
            ? { transaction, blockHash: '9'.repeat(64), blockHeight: 8 }
            : undefined,
        async () => undefined,
        restarted ? undefined : deposit,
        reviewId,
        'terminal',
        async (height) => {
          assert.equal(height, scan.finalized.height);
          return terminal;
        },
      );
    assert.deepEqual(await verify(scan), output);
    // A cold wallet has no in-memory prepared transaction; durable encrypted
    // evidence and exact unspent coin ownership must still permit recovery.
    assert.deepEqual(await verify(scan, true), output);
    await assert.rejects(
      verify({ ...scan, finalized: { ...scan.finalized, hash: 'a'.repeat(64) } }),
      /terminal non-inclusion/,
    );
    await assert.rejects(
      verify({ ...scan, status: 'INCLUDED', includedHeight: 8, indexerOriginalPresent: true }),
      /terminal non-inclusion/,
    );
    const competing = await journal.approveTerminalDepositRepair(
      reviewed,
      withdrawal,
      deposit,
      reviewed,
      async () => scan,
    );
    assert.notEqual(reviewId, competing);
    assert.equal(
      await supersededUnfencedNightDeposit(
        scope,
        { hash: '4'.repeat(64), identifiers: ['01' + '5'.repeat(64)] },
        output,
        reviewed.target,
        reviewId,
        factory,
      ),
      true,
    );
    await assert.rejects(verify(scan), /terminal repair review/);
  } finally {
    journal.close();
  }
});

test('worker refuses a same-value coin from another withdrawal before signing or deposit fencing', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  await journal.createIntent(intent);
  await journal.fenceLeg('withdraw', withdrawal);
  const alien = { ...output, intentHash: '9'.repeat(64) };
  const originalTransaction: NightBridgeTransaction = {
    transactionHash: () => withdrawal.hash,
    identifiers: () => [...withdrawal.identifiers],
    intents: new Map([
      [
        0,
        {
          intentHash: () => output.intentHash,
          guaranteedUnshieldedOffer: {
            inputs: [],
            outputs: [{ owner: output.owner, type: output.type, value: output.value }],
          },
        },
      ],
    ]),
  };
  const finalized: typeof readFinalizedNightLeg = async (_indexer, _node, original) => {
    assert.deepEqual(original, withdrawal);
    return { transaction: originalTransaction, blockHash: '8'.repeat(64), blockHeight: 7 };
  };
  let adopted = 0;
  const facade = Object.assign(Object.create(null) as WalletFacade, {
    adoptTransaction: () => {
      adopted++;
      throw new Error('A swapped coin must never reach the wallet signer.');
    },
  });
  const verify = (candidate: typeof output) =>
    journaledNightBridgeOutput(
      scope,
      intent.target,
      candidate,
      'indexer',
      'node',
      factory,
      finalized,
    );
  const signer = deviceNightDeposit(
    facade,
    async () => {
      throw new Error('A swapped coin must never request a signature.');
    },
    async () => [{ utxo: { ...alien } }],
    output.owner,
    'undeployed',
    true,
    (_scope, _target, candidate) => verify(candidate),
    async () => true,
  );
  await assert.rejects(
    () =>
      signer.prepare({
        scope,
        target: intent.target,
        output: alien,
        proven: Uint8Array.of(1),
      }),
    /does not come from the journaled withdrawal/,
  );
  assert.equal(adopted, 0);
  assert.deepEqual(await verify(output), output);
  await journal.fenceLeg('deposit', deposit);
  assert.equal(await exactFencedNightDeposit(scope, deposit, alien, intent.target, factory), true);
  journal.close();
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { createMidnamesNameService } from '../src/midnames/resolver.js';
import { openBrowserNightSendJournal } from '../src/midnames/night-send-journal.js';
import { repairFailedNightDeposit } from '../src/midnames/night-send-deposit-repair.js';
import { NIGHT_SEND_OPERATIONS, type NightSendIntent } from '../src/midnames/night-send.js';
import { journaledNightBridgeOutput } from '../src/wallet/night-deposit-fence.js';
import type { NightBridgeTransaction } from '../src/midnames/night-bridge-output.js';

const source = 'a'.repeat(64);
const target = 'b'.repeat(64);
const withdrawal = { hash: 'c'.repeat(64), identifiers: ['0'.repeat(66)] };
const failedDeposit = { hash: 'd'.repeat(64), identifiers: ['1'.repeat(66)] };
const replacement = { hash: 'e'.repeat(64), identifiers: ['2'.repeat(66)] };
const intent: NightSendIntent = {
  requestId: 'a1234567-a123-4123-8123-a123456789ab',
  name: 'alice.night',
  networkId: 'undeployed',
  source,
  bridge: 'f'.repeat(64),
  target,
  asset: 'NIGHT',
  amount: '4',
  providerId: `midnames:${'9'.repeat(64)}`,
  namespace: 'night',
  recipientBindingId: 'acc-s3r1.1',
  operations: NIGHT_SEND_OPERATIONS,
};
const scope = { networkId: 'undeployed' as const, source, credentialId: '1'.repeat(32) };

async function fixture() {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  await journal.createIntent(intent);
  await journal.fenceLeg('withdraw', withdrawal);
  await journal.fenceLeg('deposit', failedDeposit);
  let namedTarget = target;
  let reviewCount = 0;
  let preparedCount = 0;
  let dispatchCount = 0;
  let releaseCount = 0;
  let canonicalFailure = true;
  let loseReply = false;
  let reviewApproved = true;
  let releaseAllowed = false;
  let releaseFailure = false;
  let duringPrepare: () => void | Promise<void> = () => {};
  const names = createMidnamesNameService(
    { networkId: 'undeployed', namespace: 'night', registryAddress: '9'.repeat(64) },
    {
      async readTarget() {
        return { kind: 'contract' as const, address: namedTarget };
      },
      async isSupportedAccount() {
        return true;
      },
    },
  );
  const ports = {
    names,
    journal,
    async isSupportedRecipient() {
      return 'acc-s3r1.1';
    },
    async finalized(leg: { hash: string }) {
      return leg.hash === withdrawal.hash;
    },
    async failed(leg: { hash: string }) {
      return canonicalFailure && leg.hash === failedDeposit.hash;
    },
    async review() {
      reviewCount++;
      return reviewApproved;
    },
    async prepareDeposit() {
      preparedCount++;
      await duringPrepare();
      return {
        original: replacement,
        async releaseIfSuperseded() {
          releaseCount++;
          if (releaseFailure) throw new Error('private wallet revert failure');
          return releaseAllowed;
        },
        async dispatch() {
          dispatchCount++;
          if (loseReply) throw new Error('lost response');
        },
      };
    },
    checkScope() {},
  };
  return {
    factory,
    journal,
    ports,
    setNamedTarget(value: string) {
      namedTarget = value;
    },
    setCanonicalFailure(value: boolean) {
      canonicalFailure = value;
    },
    setReviewApproved(value: boolean) {
      reviewApproved = value;
    },
    onPrepare(callback: () => void | Promise<void>) {
      duringPrepare = callback;
    },
    releases() {
      return releaseCount;
    },
    setReleaseAllowed(value: boolean) {
      releaseAllowed = value;
    },
    setReleaseFailure(value: boolean) {
      releaseFailure = value;
    },
    setLostReply() {
      loseReply = true;
    },
    counts() {
      return { reviewCount, preparedCount, dispatchCount };
    },
  };
}

test('one reviewed replacement keeps the withdrawal and failed deposit after a lost reply', async () => {
  const run = await fixture();
  run.setLostReply();
  const result = await repairFailedNightDeposit(run.ports);
  assert.equal(result.phase, 'deposit-pending');
  assert.deepEqual(run.counts(), { reviewCount: 1, preparedCount: 1, dispatchCount: 1 });
  run.journal.close();
  const reopened = await openBrowserNightSendJournal(run.factory, scope);
  const saved = await reopened.readActive();
  assert.deepEqual(saved?.withdrawal, withdrawal);
  assert.deepEqual(saved?.deposit, replacement);
  assert.deepEqual(saved?.failedDepositRepairs?.[0]?.failedDeposit, failedDeposit);
  assert.deepEqual(saved?.failedDepositRepairs?.[0]?.replacementDeposit, replacement);
  reopened.close();
});

test('canonical failure and fresh review are required before a replacement proof', async () => {
  const run = await fixture();
  run.setCanonicalFailure(false);
  await assert.rejects(repairFailedNightDeposit(run.ports), /canonical finalized FAILURE/);
  assert.deepEqual(run.counts(), { reviewCount: 0, preparedCount: 0, dispatchCount: 0 });
  run.setCanonicalFailure(true);
  run.setNamedTarget('8'.repeat(64));
  const result = await repairFailedNightDeposit(run.ports);
  assert.equal(result.phase, 'deposit-pending');
  const saved = await run.journal.readActive();
  assert.equal(saved?.failedDepositRepairs?.[0]?.currentTarget, '8'.repeat(64));
  assert.equal(saved?.intent.target, target);
  run.journal.close();
});

test('worker derives the exact original output only after durable failed-leg review', async () => {
  const run = await fixture();
  const output = {
    transactionHash: withdrawal.hash,
    intentHash: '7'.repeat(64),
    outputNo: 0,
    owner: intent.bridge,
    type: '00'.repeat(32),
    value: 4n,
  };
  const tx: NightBridgeTransaction = {
    transactionHash: () => withdrawal.hash,
    identifiers: () => [...withdrawal.identifiers],
    intents: new Map([
      [
        0,
        {
          intentHash: () => output.intentHash,
          guaranteedUnshieldedOffer: {
            inputs: [],
            outputs: [
              {
                owner: output.owner,
                type: output.type,
                value: output.value,
              },
            ],
          },
        },
      ],
    ]),
  };
  const finalized = async (_indexer: string, _node: string, leg: { hash: string }) =>
    leg.hash === withdrawal.hash
      ? { transaction: tx, blockHash: '8'.repeat(64), blockHeight: 7 }
      : undefined;
  const failed = async (_indexer: string, _node: string, leg: { hash: string }) =>
    leg.hash === failedDeposit.hash
      ? { transaction: tx, blockHash: '8'.repeat(64), blockHeight: 7 }
      : undefined;
  const check = (reviewId?: string, prior = failedDeposit) =>
    journaledNightBridgeOutput(
      scope,
      target,
      output,
      'indexer',
      'node',
      run.factory,
      finalized,
      failed,
      prior,
      reviewId,
    );
  await assert.rejects(check(), /verified failed-leg repair review/);
  const reviewId = await run.journal.approveFailedDepositRepair(
    intent,
    withdrawal,
    failedDeposit,
    intent,
    async () => true,
  );
  await assert.rejects(check(), /verified failed-leg repair review/);
  assert.deepEqual(await check(reviewId), output);
  const renewed = await run.journal.approveFailedDepositRepair(
    intent,
    withdrawal,
    failedDeposit,
    intent,
    async () => true,
  );
  assert.notEqual(renewed, reviewId);
  await assert.rejects(check(reviewId), /verified failed-leg repair review/);
  assert.deepEqual(await check(renewed), output);
  await assert.rejects(
    check(renewed, { ...failedDeposit, hash: '6'.repeat(64) }),
    /verified failed-leg repair review/,
  );
  await run.journal.fenceFailedDepositRepair(
    intent,
    withdrawal,
    failedDeposit,
    replacement,
    renewed,
    async () => true,
  );
  await assert.rejects(check(renewed), /verified failed-leg repair review/);
  run.journal.close();
});

test('decline and name change preserve the failed original without dispatch', async () => {
  const declined = await fixture();
  declined.setReviewApproved(false);
  await assert.rejects(repairFailedNightDeposit(declined.ports), /declined/);
  assert.deepEqual(declined.counts(), { reviewCount: 1, preparedCount: 0, dispatchCount: 0 });
  assert.equal((await declined.journal.readActive())?.pendingFailedDepositRepair, undefined);
  declined.journal.close();

  const changed = await fixture();
  changed.onPrepare(() => changed.setNamedTarget('8'.repeat(64)));
  await assert.rejects(
    repairFailedNightDeposit(changed.ports),
    /changed during failed-deposit repair/,
  );
  assert.deepEqual(changed.counts(), { reviewCount: 1, preparedCount: 1, dispatchCount: 0 });
  const saved = await changed.journal.readActive();
  assert.deepEqual(saved?.deposit, failedDeposit);
  assert.deepEqual(saved?.pendingFailedDepositRepair?.failedDeposit, failedDeposit);
  changed.journal.close();
});

test('failure evidence lost before fencing leaves the reviewed original intact', async () => {
  const run = await fixture();
  run.onPrepare(() => run.setCanonicalFailure(false));
  await assert.rejects(repairFailedNightDeposit(run.ports), /not canonically finalized/);
  assert.deepEqual(run.counts(), { reviewCount: 1, preparedCount: 1, dispatchCount: 0 });
  assert.deepEqual((await run.journal.readActive())?.deposit, failedDeposit);
  run.journal.close();
});

test('a competing review or fence releases only the losing prepared repair before dispatch', async () => {
  for (const winningFence of [false, true]) {
    const run = await fixture();
    run.setReleaseAllowed(true);
    const winner = { hash: '8'.repeat(64), identifiers: ['3'.repeat(66)] };
    run.onPrepare(async () => {
      const competing = await run.journal.approveFailedDepositRepair(
        intent,
        withdrawal,
        failedDeposit,
        intent,
        async () => true,
      );
      if (winningFence)
        await run.journal.fenceFailedDepositRepair(
          intent,
          withdrawal,
          failedDeposit,
          winner,
          competing,
          async () => true,
        );
    });
    await assert.rejects(repairFailedNightDeposit(run.ports), /Another tab superseded/);
    assert.equal(run.releases(), 1);
    assert.deepEqual(run.counts(), { reviewCount: 1, preparedCount: 1, dispatchCount: 0 });
    const saved = await run.journal.readActive();
    assert.deepEqual(saved?.withdrawal, withdrawal);
    assert.deepEqual(saved?.deposit, winningFence ? winner : failedDeposit);
    run.journal.close();
  }
});

test('a failed losing-worker cleanup reports unconfirmed reservation and retains the original error', async () => {
  const run = await fixture();
  run.setReleaseFailure(true);
  run.onPrepare(async () => {
    await run.journal.approveFailedDepositRepair(
      intent,
      withdrawal,
      failedDeposit,
      intent,
      async () => true,
    );
  });
  await assert.rejects(repairFailedNightDeposit(run.ports), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /reservation cleanup is unconfirmed/);
    assert.doesNotMatch(error.message, /private wallet/);
    assert.ok(error.cause instanceof Error);
    assert.match(error.cause.message, /repair fence changed/);
    return true;
  });
  assert.equal(run.releases(), 1);
  assert.deepEqual(run.counts(), { reviewCount: 1, preparedCount: 1, dispatchCount: 0 });
  assert.deepEqual((await run.journal.readActive())?.deposit, failedDeposit);
  run.journal.close();
});

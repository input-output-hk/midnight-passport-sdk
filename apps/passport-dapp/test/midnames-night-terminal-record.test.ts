import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { openBrowserNightSendJournal } from '../src/midnames/night-send-journal.js';
import { NIGHT_SEND_OPERATIONS } from '../src/midnames/night-send.js';
import { createMidnamesNameService } from '../src/midnames/resolver.js';
import { repairTerminalNightDeposit } from '../src/midnames/night-send-terminal-repair.js';

const scope = {
  networkId: 'undeployed' as const,
  source: 'a'.repeat(64),
  credentialId: 'b'.repeat(64),
};
const intent = {
  requestId: 'a1234567-a123-4123-8123-a123456789ab',
  networkId: 'undeployed' as const,
  source: scope.source,
  bridge: 'c'.repeat(64),
  asset: 'NIGHT' as const,
  amount: '4',
  name: 'bob.night',
  target: 'd'.repeat(64),
  providerId: `midnames:${'e'.repeat(64)}`,
  namespace: 'night' as const,
  operations: NIGHT_SEND_OPERATIONS,
};
const withdrawal = { hash: '1'.repeat(64), identifiers: ['00' + '2'.repeat(64)] };
const current = { ...intent, recipientBindingId: 'acc-s3r1.1' };
const deposit = { hash: '3'.repeat(64), identifiers: ['01' + '4'.repeat(64)] };
const replacement = { hash: '5'.repeat(64), identifiers: ['01' + '6'.repeat(64)] };
const later = { hash: '7'.repeat(64), identifiers: ['01' + '8'.repeat(64)] };
const beforeSubmit = { height: 7, hash: '9'.repeat(64) };
const seal = (nonce: number) => ({
  version: 1 as const,
  nonce: new Uint8Array(12).fill(nonce),
  ciphertext: new Uint8Array(17).fill(2),
});
const evidence = (nonce: number) => ({ beforeSubmit, sealedOriginal: seal(nonce) });
const scan = () => ({
  status: 'ABSENT_AFTER_TTL' as const,
  beforeSubmit,
  finalized: { height: 8, hash: 'a'.repeat(64), timestamp: 100 },
  expiresAt: new Date(99).toISOString(),
  scannedBlocks: 2,
  indexerOriginalPresent: false,
  releaseAuthorized: false as const,
});

test('terminal review and replacement keep exact original evidence across tabs and reload', async () => {
  const factory = new IDBFactory();
  const first = await openBrowserNightSendJournal(factory, scope);
  const second = await openBrowserNightSendJournal(factory, scope);
  try {
    await first.createIntent(intent);
    await first.fenceLeg('withdraw', withdrawal);
    await first.fenceDeposit(deposit, evidence(1));
    await assert.rejects(
      first.approveTerminalDepositRepair(intent, withdrawal, deposit, current, async () => ({
        ...scan(),
        status: 'INCLUDED',
        includedHeight: 8,
        indexerOriginalPresent: true,
      })),
      /terminal non-inclusion/,
    );
    assert.equal((await first.readActive())?.pendingTerminalDepositRepair, undefined);
    const firstReview = await first.approveTerminalDepositRepair(
      intent,
      withdrawal,
      deposit,
      current,
      async () => scan(),
    );
    assert.equal((await second.readActive())?.pendingTerminalDepositRepair?.reviewId, firstReview);
    const secondReview = await second.approveTerminalDepositRepair(
      intent,
      withdrawal,
      deposit,
      current,
      async () => scan(),
    );
    assert.notEqual(firstReview, secondReview);
    await assert.rejects(
      first.fenceTerminalDepositRepair(
        intent,
        withdrawal,
        deposit,
        replacement,
        firstReview,
        async () => scan(),
        evidence(3),
      ),
      /fence changed/,
    );
    await assert.rejects(
      second.fenceTerminalDepositRepair(
        intent,
        withdrawal,
        deposit,
        replacement,
        secondReview,
        async () => ({ ...scan(), finalized: { ...scan().finalized, hash: 'b'.repeat(64) } }),
        evidence(3),
      ),
      /finalized terminal block changed/,
    );
    await second.fenceTerminalDepositRepair(
      intent,
      withdrawal,
      deposit,
      replacement,
      secondReview,
      async () => scan(),
      evidence(3),
    );
    const active = await first.readActive();
    assert.deepEqual(active?.deposit, replacement);
    assert.deepEqual(active?.depositEvidence, evidence(3));
    assert.deepEqual(active?.terminalDepositRepairs?.[0]?.originalDeposit, deposit);
    assert.deepEqual(active?.terminalDepositRepairs?.[0]?.originalEvidence, evidence(1));
    assert.equal(active?.pendingTerminalDepositRepair, undefined);
  } finally {
    first.close();
    second.close();
  }
  const reopened = await openBrowserNightSendJournal(factory, scope);
  try {
    assert.deepEqual((await reopened.readActive())?.deposit, replacement);
    await assert.rejects(
      reopened.fenceTerminalDepositRepair(
        intent,
        withdrawal,
        deposit,
        later,
        crypto.randomUUID(),
        async () => scan(),
        evidence(4),
      ),
      /fence changed/,
    );
  } finally {
    reopened.close();
  }
});

test('terminal and finalized-failure repairs form one append-only deposit chain', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    await journal.fenceDeposit(deposit, evidence(1));
    const terminalReview = await journal.approveTerminalDepositRepair(
      intent,
      withdrawal,
      deposit,
      current,
      async () => scan(),
    );
    await journal.fenceTerminalDepositRepair(
      intent,
      withdrawal,
      deposit,
      replacement,
      terminalReview,
      async () => scan(),
      evidence(3),
    );
    const failureReview = await journal.approveFailedDepositRepair(
      intent,
      withdrawal,
      replacement,
      current,
      async () => true,
    );
    await journal.fenceFailedDepositRepair(
      intent,
      withdrawal,
      replacement,
      later,
      failureReview,
      async () => true,
      evidence(4),
    );
    const saved = await journal.readActive();
    assert.deepEqual(saved?.deposit, later);
    assert.deepEqual(saved?.failedDepositRepairs?.[0]?.failedDepositEvidence, evidence(3));
    assert.deepEqual(saved?.terminalDepositRepairs?.[0]?.originalEvidence, evidence(1));
    await journal.archiveCompleted(intent, withdrawal, later, async () => true);
    const archived = await journal.readArchived(intent.requestId);
    assert.deepEqual(archived?.terminalDepositRepairs, saved?.terminalDepositRepairs);
    assert.deepEqual(archived?.failedDepositRepairs, saved?.failedDepositRepairs);
  } finally {
    journal.close();
  }
});

test('reviewed terminal recovery keeps one withdrawal and both original deposit IDs after a lost reply', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  let nameTarget = intent.target;
  let approve = true;
  let dispatches = 0;
  let prepared = 0;
  let scans = 0;
  const names = createMidnamesNameService(
    { networkId: 'undeployed', namespace: 'night', registryAddress: 'e'.repeat(64) },
    {
      async readTarget() {
        return { kind: 'contract' as const, address: nameTarget };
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
    async failed() {
      return false;
    },
    async terminal(height?: number) {
      scans++;
      if (height !== undefined) assert.equal(height, scan().finalized.height);
      return scan();
    },
    async review() {
      return approve;
    },
    async prepareDeposit(_intent: unknown, _withdrawal: unknown, _reviewId: string, kind: string) {
      assert.equal(kind, 'terminal');
      prepared++;
      return {
        original: replacement,
        evidence: evidence(3),
        async releaseIfSuperseded() {
          return true;
        },
        async dispatch() {
          dispatches++;
          throw new Error('lost submission answer');
        },
      };
    },
    checkScope() {},
  };
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    await journal.fenceDeposit(deposit, evidence(1));
    approve = false;
    await assert.rejects(repairTerminalNightDeposit(ports), /declined/);
    assert.equal(prepared, 0);
    approve = true;
    nameTarget = 'f'.repeat(64);
    const result = await repairTerminalNightDeposit(ports);
    assert.equal(result.phase, 'deposit-pending');
    assert.equal(prepared, 1);
    assert.equal(dispatches, 1);
    assert.ok(scans >= 3);
    const active = await journal.readActive();
    assert.deepEqual(active?.withdrawal, withdrawal);
    assert.deepEqual(active?.deposit, replacement);
    assert.deepEqual(active?.terminalDepositRepairs?.[0]?.originalDeposit, deposit);
    assert.deepEqual(active?.terminalDepositRepairs?.[0]?.originalEvidence, evidence(1));
    assert.equal(active?.terminalDepositRepairs?.[0]?.currentTarget, nameTarget);
    assert.equal(active?.intent.target, intent.target);
  } finally {
    journal.close();
  }
});

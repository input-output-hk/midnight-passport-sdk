import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { openBrowserNightSendJournal } from '../src/midnames/night-send-journal.js';
import { NIGHT_SEND_OPERATIONS } from '../src/midnames/night-send.js';
import { inspectSavedNightDeposit } from '../src/wallet/night-deposit-terminal.js';
import { checkedNightTerminalReply } from '../src/wallet/night-terminal-reply.js';
import { nightOriginalSealKey, sealNightOriginal } from '../src/wallet/night-original-seal.js';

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
const deposit = { hash: '3'.repeat(64), identifiers: ['01' + '4'.repeat(64)] };
const config = {
  networkId: 'undeployed',
  nodeUri: 'http://127.0.0.1:9944/',
  indexerUri: 'http://127.0.0.1:8088/api/v4/graphql',
  indexerWsUri: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  proofServerUri: 'http://127.0.0.1:6300',
};

test('selected wallet decrypts only the saved original for a read-only terminal scan', async () => {
  const factory = new IDBFactory();
  const journal = await openBrowserNightSendJournal(factory, scope);
  const key = await nightOriginalSealKey(new Uint8Array(64).fill(7));
  const raw = Uint8Array.of(7, 8, 9);
  let scanned: Uint8Array | undefined;
  let calls = 0;
  const scan = async (input: Parameters<inspectScan>[0]) => {
    calls++;
    assert.deepEqual(input.original, raw);
    assert.deepEqual(input.leg, deposit);
    assert.equal(input.target, intent.target);
    assert.deepEqual(input.beforeSubmit, { height: 7, hash: '5'.repeat(64) });
    assert.equal(input.nodeUrl, config.nodeUri);
    assert.equal(input.indexerUrl, config.indexerUri);
    assert.equal(input.throughHeight, 8);
    scanned = input.original;
    return {
      status: 'ABSENT_AFTER_TTL' as const,
      beforeSubmit: input.beforeSubmit,
      finalized: { height: 8, hash: '6'.repeat(64), timestamp: 100 },
      expiresAt: new Date(99).toISOString(),
      scannedBlocks: 2,
      indexerOriginalPresent: false,
      releaseAuthorized: false as const,
    };
  };
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    await assert.rejects(
      inspectSavedNightDeposit(scope, key, config, 8, factory, scan),
      /no encrypted terminal evidence/,
    );
    await journal.fenceDeposit(deposit, {
      beforeSubmit: { height: 7, hash: '5'.repeat(64) },
      sealedOriginal: await sealNightOriginal(key, raw, {
        scope,
        target: intent.target,
        original: deposit,
      }),
    });
    await assert.rejects(
      inspectSavedNightDeposit(
        scope,
        await nightOriginalSealKey(new Uint8Array(64).fill(8)),
        config,
        8,
        factory,
        scan,
      ),
    );
    assert.equal(calls, 0);
    await assert.rejects(
      inspectSavedNightDeposit(scope, key, config, -1, factory, scan),
      /height is invalid/,
    );
    const result = await inspectSavedNightDeposit(scope, key, config, 8, factory, scan);
    assert.equal(result.status, 'ABSENT_AFTER_TTL');
    assert.equal(result.releaseAuthorized, false);
    assert.deepEqual(scanned, new Uint8Array(3));
    assert.equal(calls, 1);
  } finally {
    journal.close();
  }
});

type inspectScan =
  typeof import('../src/midnames/night-terminal-scan.js').scanGuaranteedNightDeposit;

test('browser accepts only a bounded non-authorizing terminal worker result', () => {
  const result = {
    status: 'ABSENT_AFTER_TTL',
    beforeSubmit: { height: 7, hash: '5'.repeat(64) },
    finalized: { height: 8, hash: '6'.repeat(64), timestamp: 100 },
    expiresAt: new Date(99).toISOString(),
    scannedBlocks: 2,
    indexerOriginalPresent: false,
    releaseAuthorized: false,
  };
  assert.deepEqual(checkedNightTerminalReply(result), result);
  for (const changed of [
    { ...result, releaseAuthorized: true },
    { ...result, finalized: { ...result.finalized, timestamp: 99 } },
    { ...result, indexerOriginalPresent: true },
    { ...result, scannedBlocks: 4097 },
    { ...result, beforeSubmit: { ...result.beforeSubmit, hash: 'wrong' } },
  ])
    assert.throws(() => checkedNightTerminalReply(changed), /Invalid NIGHT terminal/);
});

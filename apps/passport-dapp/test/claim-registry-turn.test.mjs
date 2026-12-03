import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ClaimRegistryTurnBusy,
  createClaimRegistryTurn,
} from '../../../examples/midnames-local/claim-registry-turn.mts';
import { openClaimDispatch } from '../../../examples/midnames-local/claim-dispatch.mts';
import { claimRetiredArchivePath } from '../../../examples/midnames-local/claim-preparation.mts';
import { claimQuoteDigest } from '../src/midnames/claim-quote.ts';

const registryAddress = '12'.repeat(32);
const accounts = ['34'.repeat(32), '56'.repeat(32)];

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'passport-registry-turn-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const lanes = ['alice', 'bob'].map((id, index) => {
    const journalDirectory = join(root, id, 'claim-journal');
    mkdirSync(journalDirectory, { recursive: true, mode: 0o700 });
    return { id, sponsorPort: 15001 + index * 2, ownerPort: 15002 + index * 2, journalDirectory };
  });
  const quotes = lanes.map((_lane, index) => ({
    networkId: 'undeployed',
    registryAddress,
    accountAddress: accounts[index],
    name: `${['alice', 'bob'][index]}.night`,
    id: `${index + 1}`.repeat(64),
    sponsorAddress: 'b2'.repeat(32),
    sponsorPaymentAddress: 'c3'.repeat(32),
    registryPayee: 'd4'.repeat(32),
    night: '10',
    maximumDust: '20',
    expiresAt: Date.now() + 200_000,
  }));
  lanes.forEach((lane, index) =>
    writeFileSync(
      join(lane.journalDirectory, `quote-${quotes[index].id}.json`),
      JSON.stringify(quotes[index]),
      { mode: 0o600 },
    ),
  );
  return { root, lanes, quotes };
}

test('one durable registry turn admits only its exact lane and original until indexed finality', async (t) => {
  const { root, lanes, quotes } = fixture(t);
  const first = createClaimRegistryTurn(root, registryAddress, lanes);
  await first.admit(quotes[0], lanes[0]);
  await first.admit(quotes[0], lanes[0]);
  await assert.rejects(first.admit(quotes[1], lanes[1]), ClaimRegistryTurnBusy);
  assert.throws(() => first.assertOwner(lanes[1]), /no registry turn/);
  await assert.rejects(first.assertPrepare(quotes[1], lanes[1]), /no current registry turn/);
  const restarted = createClaimRegistryTurn(root, registryAddress, lanes);
  await assert.rejects(restarted.admit(quotes[1], lanes[1]), ClaimRegistryTurnBusy);
  const bytes = Uint8Array.of(2, 3, 5);
  const receipt = {
    networkId: 'undeployed',
    registryAddress,
    accountAddress: accounts[0],
    name: quotes[0].name,
    ownerCommitment: '45'.repeat(32),
    quoteSha256: await claimQuoteDigest(quotes[0]),
    transaction: {
      identifiers: Array.from(
        { length: 64 },
        (_, index) => '00' + index.toString(16).padStart(64, '0'),
      ),
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  };
  assert.ok(JSON.stringify(receipt).length > 2048, 'Exercise the full valid receipt bound.');
  openClaimDispatch(lanes[0].journalDirectory).retain(bytes, receipt);
  assert.throws(
    () =>
      restarted.beginDispatch(
        { ...receipt, transaction: { ...receipt.transaction, sha256: 'ff'.repeat(32) } },
        lanes[0],
      ),
    /differs from its sponsor original/,
  );
  const release = restarted.beginDispatch(receipt, lanes[0]);
  assert.equal(restarted.settle(), false, 'An in-flight dispatch retains the turn.');
  writeFileSync(
    join(lanes[0].journalDirectory, 'claim-dispatch-fence.json'),
    JSON.stringify(receipt),
    { mode: 0o600 },
  );
  release();
  assert.equal(restarted.settle(), false, 'A fence without finality retains the turn.');
  const archive = join(root, 'alice', `claim-journal-completed-${receipt.transaction.sha256}`);
  renameSync(lanes[0].journalDirectory, archive);
  mkdirSync(lanes[0].journalDirectory, { mode: 0o700 });
  assert.throws(
    () => restarted.settle(),
    /indexed finality/,
    'A markerless archive cannot release a turn.',
  );
  writeFileSync(
    join(archive, 'claim-indexed-success.json'),
    JSON.stringify({ receipt, finalizedHash: 'ab'.repeat(32) }),
    { mode: 0o600 },
  );
  assert.equal(restarted.settle(), true);
  await restarted.admit(quotes[1], lanes[1]);
  restarted.assertOwner(lanes[1]);
});

test('an expired unfenced quote releases its registry turn without dispatch', async (t) => {
  const { root, lanes, quotes } = fixture(t);
  const registry = createClaimRegistryTurn(root, registryAddress, lanes);
  await registry.admit(quotes[0], lanes[0]);
  const now = Date.now;
  Date.now = () => quotes[0].expiresAt + 1;
  try {
    assert.equal(registry.settle(), true);
  } finally {
    Date.now = now;
  }
  await registry.admit(quotes[1], lanes[1]);
});

test('simultaneous admission leaves exactly one durable winner', async (t) => {
  const { root, lanes, quotes } = fixture(t);
  const registry = createClaimRegistryTurn(root, registryAddress, lanes);
  const results = await Promise.allSettled(
    quotes.map((quote, index) => registry.admit(quote, lanes[index])),
  );
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  const rejected = results.find((result) => result.status === 'rejected');
  assert.ok(rejected.reason instanceof ClaimRegistryTurnBusy);
  registry.assertOwner(lanes[results.findIndex((result) => result.status === 'fulfilled')]);
});

test('a pre-fence dispatch sidecar releases only after exact expired-unsent sponsor retirement', async (t) => {
  const { root, lanes, quotes } = fixture(t);
  const registry = createClaimRegistryTurn(root, registryAddress, lanes);
  await registry.admit(quotes[0], lanes[0]);
  const bytes = Uint8Array.of(7, 11, 13);
  const receipt = {
    networkId: 'undeployed',
    registryAddress,
    accountAddress: accounts[0],
    name: quotes[0].name,
    ownerCommitment: '45'.repeat(32),
    quoteSha256: await claimQuoteDigest(quotes[0]),
    transaction: {
      identifiers: ['00' + '78'.repeat(32)],
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  };
  openClaimDispatch(lanes[0].journalDirectory).retain(bytes, receipt);
  registry.beginDispatch(receipt, lanes[0])();
  const now = Date.now;
  Date.now = () => quotes[0].expiresAt + 1;
  try {
    assert.equal(registry.settle(), false, 'A sidecar alone cannot prove no send occurred.');
    const archive = claimRetiredArchivePath(lanes[0].journalDirectory, receipt);
    renameSync(lanes[0].journalDirectory, archive);
    mkdirSync(lanes[0].journalDirectory, { mode: 0o700 });
    writeFileSync(
      join(archive, `quote-${quotes[0].id}.json`),
      JSON.stringify({ ...quotes[0], name: 'changed.night' }),
      { mode: 0o600 },
    );
    assert.throws(() => registry.settle(), /exact unfenced sponsor archive/);
    writeFileSync(join(archive, `quote-${quotes[0].id}.json`), JSON.stringify(quotes[0]), {
      mode: 0o600,
    });
    assert.equal(registry.settle(), true);
  } finally {
    Date.now = now;
  }
  await registry.admit(quotes[1], lanes[1]);
});

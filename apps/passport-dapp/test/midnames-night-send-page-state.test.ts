import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIGHT_SEND_OPERATIONS } from '../src/midnames/night-send.js';
import type { BrowserNightSendRecord } from '../src/midnames/night-send-journal.js';
import {
  inlineNamedNightResultStatus,
  namedNightResultStatus,
  terminalRepairAvailable,
} from '../src/midnames/night-send-page-result.js';
import type { DevWallet } from '../src/wallet/contracts.js';
import {
  localNightChain,
  localNightEndpoint,
  localNightNetwork,
  localNightService,
  namedNightStatus,
  unsubmittedNamedNightDepositStatus,
  newNamedNightRequest,
  requiresNewNightLegFee,
  sameLocalNightIndexer,
} from '../src/midnames/night-send-page-state.js';

const request = {
  requestId: '12345678-1234-1234-1234-123456789abc',
  name: 'alice.night',
  amount: '4',
  networkId: 'undeployed',
  source: '1'.repeat(64),
  bridge: '2'.repeat(64),
};
const record: BrowserNightSendRecord = {
  version: 1,
  credentialId: '3'.repeat(64),
  intent: {
    ...request,
    asset: 'NIGHT',
    target: '4'.repeat(64),
    providerId: `midnames:${'5'.repeat(64)}`,
    namespace: 'night',
    operations: NIGHT_SEND_OPERATIONS,
  },
};
const withdrawal = { hash: '6'.repeat(64), identifiers: [`07${'8'.repeat(64)}`] };
const deposit = { hash: '9'.repeat(64), identifiers: [`07${'a'.repeat(64)}`] };

test('unavailable terminal proof leaves the original held with an immediate explanation', async () => {
  const active = {
    ...record,
    withdrawal,
    deposit,
    depositEvidence: {
      beforeSubmit: { height: 7, hash: 'b'.repeat(64) },
      sealedOriginal: {
        version: 1 as const,
        nonce: new Uint8Array(12),
        ciphertext: new Uint8Array(17),
      },
    },
  };
  const scope = {
    networkId: 'undeployed' as const,
    source: request.source,
    credentialId: record.credentialId,
  };
  const wallet = {
    nightBridge: {
      inspectSavedDeposit: async () => {
        throw new Error('private indexer detail');
      },
    },
  } as unknown as DevWallet;
  assert.deepEqual(await terminalRepairAvailable(active, undefined, wallet, scope), {
    available: false,
    unavailable: true,
  });
  const status = namedNightResultStatus(
    { phase: 'deposit-pending', withdrawal, deposit },
    undefined,
    false,
    true,
  );
  assert.match(status, /remains held.*Terminal absence could not be verified/);
  assert.doesNotMatch(status, /private indexer detail/);
  assert.equal(
    inlineNamedNightResultStatus({ phase: 'deposit-pending', withdrawal, deposit }, status, true),
    status,
  );
});

test('opt-in named NIGHT payment accepts only local demo endpoints', () => {
  assert.equal(localNightNetwork('undeployed'), true);
  assert.equal(localNightNetwork('preview'), false);
  for (const endpoint of ['http://localhost:6300', 'http://127.0.0.1:6300', 'http://[::1]:6300'])
    assert.equal(localNightEndpoint(endpoint, 'http'), true);
  for (const endpoint of ['https://localhost:6300', 'http://example.com:6300', 'not-a-url'])
    assert.equal(localNightEndpoint(endpoint, 'http'), false);
  assert.equal(localNightEndpoint('ws://localhost:6300', 'ws'), true);
  assert.equal(localNightEndpoint('wss://localhost:6300', 'ws'), false);
  assert.equal(localNightEndpoint(undefined, 'ws'), false);
  for (const endpoint of ['http://localhost:8787', 'http://127.0.0.1:8787/', 'https://[::1]:8787'])
    assert.equal(localNightService(endpoint), true);
  for (const endpoint of [
    'https://proof.example',
    'http://localhost:8787/proxy',
    'http://user:pass@localhost:8787',
    'http://localhost:8787/?token=x',
    'http://localhost:8787/#fragment',
    'not-a-url',
  ])
    assert.equal(localNightService(endpoint), false);
  const serviceConfig = {
    indexerUri: 'http://127.0.0.1:6300',
    indexerWsUri: 'ws://127.0.0.1:6300',
    nodeUri: 'http://127.0.0.1:19944',
  };
  assert.equal(localNightChain(serviceConfig), true);
  assert.equal(localNightChain({ ...serviceConfig, nodeUri: 'ws://127.0.0.1:19944' }), false);
  assert.equal(localNightChain({ ...serviceConfig, nodeUri: 'https://node.example' }), false);
  assert.equal(
    sameLocalNightIndexer(serviceConfig, serviceConfig.indexerUri, serviceConfig.indexerWsUri),
    true,
  );
  assert.equal(
    sameLocalNightIndexer(serviceConfig, 'http://127.0.0.1:18088', serviceConfig.indexerWsUri),
    false,
  );
  assert.equal(
    sameLocalNightIndexer(serviceConfig, serviceConfig.indexerUri, 'ws://127.0.0.1:18088'),
    false,
  );
});

test('page validates the human request before name lookup or owner approval', () => {
  assert.deepEqual(newNamedNightRequest({ ...request, name: ' alice.night ', amount: ' 4 ' }), {
    ...request,
    asset: 'NIGHT',
  });
  for (const changed of [
    { name: 'Alice.night' },
    { name: 'alice.midnight' },
    { amount: '0' },
    { amount: '-1' },
    { amount: (1n << 128n).toString() },
    { bridge: 'not-a-wallet-address' },
    { source: 'not-an-account-address' },
    { networkId: 'preview' },
    { requestId: 'reused' },
  ]) {
    assert.throws(() => newNamedNightRequest({ ...request, ...changed }), /canonical .night name/);
  }
});

test('page keeps each original NIGHT payment phase and transaction ID visible', () => {
  assert.match(namedNightStatus(undefined), /No named NIGHT payment/);
  assert.match(namedNightStatus(record), /no saved transaction ID/);
  assert.match(namedNightStatus(record), /cannot be retried automatically/);
  assert.match(namedNightStatus({ ...record, withdrawal }), new RegExp(withdrawal.hash));
  assert.match(namedNightStatus({ ...record, withdrawal }), /Check its original finality first/);
  assert.match(namedNightStatus({ ...record, withdrawal }), /Do not withdraw again/);
  assert.match(namedNightStatus({ ...record, withdrawal, deposit }), new RegExp(deposit.hash));
  assert.match(namedNightStatus({ ...record, withdrawal, deposit }), /Reconcile those originals/);
});

test('only the exact fenced withdrawal with no deposit ID gets a known partial-send status', () => {
  const nightRequest = { ...request, asset: 'NIGHT' };
  const pending = { ...record, withdrawal };
  const status = unsubmittedNamedNightDepositStatus(pending, nightRequest, withdrawal);
  assert.match(status ?? '', /Withdrawal 6666.* finalized/);
  assert.match(status ?? '', /No deposit transaction was submitted by this app/);
  assert.match(status ?? '', /Resume original NIGHT payment/);
  assert.equal(unsubmittedNamedNightDepositStatus(undefined, nightRequest, withdrawal), undefined);
  assert.equal(unsubmittedNamedNightDepositStatus(record, nightRequest, withdrawal), undefined);
  assert.equal(
    unsubmittedNamedNightDepositStatus({ ...pending, deposit }, nightRequest, withdrawal),
    undefined,
  );
  for (const changed of [
    { requestId: '00000000-0000-0000-0000-000000000000' },
    { name: 'other.night' },
    { networkId: 'preview' },
    { source: 'a'.repeat(64) },
    { bridge: 'b'.repeat(64) },
    { asset: 'OTHER' },
    { amount: '5' },
  ])
    assert.equal(
      unsubmittedNamedNightDepositStatus(pending, { ...nightRequest, ...changed }, withdrawal),
      undefined,
    );
  assert.equal(
    unsubmittedNamedNightDepositStatus(pending, nightRequest, {
      ...withdrawal,
      hash: 'c'.repeat(64),
    }),
    undefined,
  );
  assert.equal(
    unsubmittedNamedNightDepositStatus(pending, nightRequest, {
      ...withdrawal,
      identifiers: [`07${'d'.repeat(64)}`],
    }),
    undefined,
  );
});

test('a retained deposit ID can reconcile after the wallet has spent its last DUST', () => {
  assert.equal(requiresNewNightLegFee(undefined), true);
  assert.equal(requiresNewNightLegFee({ ...record, withdrawal }), true);
  assert.equal(requiresNewNightLegFee({ ...record, withdrawal, deposit }), false);
});

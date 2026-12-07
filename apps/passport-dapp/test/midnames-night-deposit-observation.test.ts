import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractCall } from '@midnightntwrk/ledger-v9';
import {
  observedNightDepositIntent,
  observedPartialNightDepositFailure,
} from '../src/midnames/night-deposit-observation.js';
import type { NightBridgeTransaction } from '../src/midnames/night-bridge-output.js';

const target = 'a'.repeat(64);
const night = '00'.repeat(32);
const coin = {
  value: 4n,
  type: night,
  owner: 'b'.repeat(64),
  intentHash: 'c'.repeat(64),
  outputNo: 0,
};
const call = Object.defineProperties(Object.create(ContractCall.prototype) as object, {
  address: { value: target },
  entryPoint: { value: 'deposit_unshielded' },
});

function transaction(
  changes: {
    readonly fee?: Record<string, unknown>;
    readonly deposit?: Record<string, unknown>;
    readonly top?: Record<string, unknown>;
  } = {},
): NightBridgeTransaction {
  return {
    transactionHash: () => 'd'.repeat(64),
    identifiers: () => ['00' + 'e'.repeat(64)],
    ...changes.top,
    intents: new Map([
      [
        1,
        {
          intentHash: () => 'f'.repeat(64),
          dustActions: { spends: [{}], registrations: [] },
          ...changes.fee,
        },
      ],
      [
        14969,
        {
          intentHash: () => '1'.repeat(64),
          actions: [call],
          guaranteedUnshieldedOffer: { inputs: [coin], outputs: [] },
          ...changes.deposit,
        },
      ],
    ]),
  } as NightBridgeTransaction;
}

test('read-only deposit observation accepts the single-input no-change shape', () => {
  assert.equal(observedNightDepositIntent(transaction(), target), 14969);
});

test('read-only deposit observation refuses extra input, output and effects', () => {
  for (const changed of [
    transaction({
      deposit: { guaranteedUnshieldedOffer: { inputs: [coin, coin], outputs: [] } },
    }),
    transaction({
      deposit: { guaranteedUnshieldedOffer: { inputs: [coin], outputs: [coin] } },
    }),
    transaction({
      deposit: {
        guaranteedUnshieldedOffer: { inputs: [{ ...coin, type: '1'.repeat(64) }], outputs: [] },
      },
    }),
    transaction({ deposit: { fallibleUnshieldedOffer: { inputs: [], outputs: [] } } }),
    transaction({ deposit: { dustActions: { spends: [{}], registrations: [] } } }),
    transaction({ fee: { actions: [call] } }),
    transaction({ fee: { dustActions: { spends: [], registrations: [] } } }),
    transaction({ top: { rewards: {} } }),
    transaction({ top: { guaranteedOffer: {} } }),
    transaction({ top: { fallibleOffer: new Map([[0, {}]]) } }),
  ])
    assert.throws(() => observedNightDepositIntent(changed, target));
  assert.throws(() => observedNightDepositIntent(transaction(), '2'.repeat(64)));
});

test('partial result identifies only the exact failed deposit segment with a paid fee', () => {
  const failed = [
    { id: 0, success: true },
    { id: 1, success: true },
    { id: 14969, success: false },
  ];
  assert.equal(observedPartialNightDepositFailure(transaction(), target, failed), true);
  for (const changed of [
    failed.slice(1),
    [...failed, { id: 2, success: false }],
    [{ id: 0, success: false }, ...failed.slice(1)],
    [failed[0], { id: 1, success: false }, failed[2]],
    [failed[0], failed[1], { id: 14969, success: true }],
    [failed[0], failed[1], { id: 14969, success: 'false' }],
    [failed[0], failed[1], { id: 1, success: false }],
    [failed[0], failed[1], { id: 2, success: false }],
  ])
    assert.equal(observedPartialNightDepositFailure(transaction(), target, changed), false);
  assert.throws(() =>
    observedPartialNightDepositFailure(transaction({ fee: { actions: [call] } }), target, failed),
  );
});

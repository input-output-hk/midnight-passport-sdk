import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readFinalizedNightFailure,
  readFinalizedNightLeg,
  readFinalizedNightObservation,
} from '../src/midnames/night-finality.js';
import type { NightBridgeTransaction } from '../src/midnames/night-bridge-output.js';

const hash = 'a'.repeat(64);
const firstId = '00' + 'b'.repeat(64);
const ids = [firstId, '01' + 'c'.repeat(64)];
const blockHash = 'd'.repeat(64);
const head = '0x' + 'e'.repeat(64);
const original = { hash, identifiers: ids };
const indexer = {
  data: {
    transactions: [
      {
        __typename: 'RegularTransaction',
        protocolVersion: 2001000,
        hash,
        raw: 'ab',
        identifiers: ids,
        transactionResult: { status: 'SUCCESS' },
        block: { hash: blockHash, height: 42 },
      },
    ],
  },
};

function network(row: unknown = indexer, height = '0x2a', canonical = '0x' + blockHash) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const request = (async (url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body)) as Record<string, unknown>;
    calls.push({ url, body });
    const answer =
      url === 'http://indexer'
        ? row
        : body.method === 'chain_getFinalizedHead'
          ? { jsonrpc: '2.0', id: 1, result: head }
          : body.method === 'chain_getHeader'
            ? { jsonrpc: '2.0', id: 1, result: { number: height } }
            : { jsonrpc: '2.0', id: 1, result: canonical };
    return new Response(JSON.stringify(answer), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { request, calls };
}

function decoder(actual: Uint8Array): NightBridgeTransaction {
  assert.deepEqual(actual, Uint8Array.of(0xab));
  return { transactionHash: () => hash, identifiers: () => ids, intents: new Map() };
}

test('the exact original is final only after indexer identity and canonical node agreement', async () => {
  const { request, calls } = network();
  const result = await readFinalizedNightLeg(
    'http://indexer',
    'http://node',
    original,
    request,
    decoder,
  );
  assert.equal(result?.blockHash, blockHash);
  assert.equal(result?.blockHeight, 42);
  assert.equal(result?.transaction.transactionHash(), hash);
  assert.deepEqual(
    calls.map((call) => [call.url, call.body.method]),
    [
      ['http://indexer', undefined],
      ['http://node', 'chain_getFinalizedHead'],
      ['http://node', 'chain_getHeader'],
      ['http://node', 'chain_getBlockHash'],
    ],
  );
  assert.deepEqual(calls[0]?.body.variables, { offset: { identifier: ids[0] } });
  assert.doesNotMatch(String(calls[0]?.body.query), /segments/);
  assert.deepEqual(calls[3]?.body.params, [42]);
});

test('the current Ledger 9 protocol version accepts the same exact original checks', async () => {
  const row = {
    data: {
      transactions: [{ ...indexer.data.transactions[0], protocolVersion: 2001100 }],
    },
  };
  const { request } = network(row);
  const result = await readFinalizedNightLeg(
    'http://indexer',
    'http://node',
    original,
    request,
    decoder,
  );
  assert.equal(result?.transaction.transactionHash(), hash);
});

test('only an exact indexed FAILURE at a node-canonical block identifies a terminal original', async () => {
  const failure = {
    data: {
      transactions: [{ ...indexer.data.transactions[0], transactionResult: { status: 'FAILURE' } }],
    },
  };
  const { request } = network(failure);
  assert.equal(
    (await readFinalizedNightFailure('http://indexer', 'http://node', original, request, decoder))
      ?.blockHeight,
    42,
  );
  assert.equal(
    await readFinalizedNightLeg('http://indexer', 'http://node', original, request, decoder),
    undefined,
  );
  for (const [row, height, canonical] of [
    [failure, '0x29', '0x' + blockHash],
    [failure, '0x2a', '0x' + 'f'.repeat(64)],
    [
      {
        data: {
          transactions: [{ ...failure.data.transactions[0], identifiers: [...ids].reverse() }],
        },
      },
      '0x2a',
      '0x' + blockHash,
    ],
    [
      {
        data: {
          transactions: [
            { ...failure.data.transactions[0], transactionResult: { status: 'PARTIAL_SUCCESS' } },
          ],
        },
      },
      '0x2a',
      '0x' + blockHash,
    ],
  ] as const) {
    const changed = network(row, height, canonical);
    assert.equal(
      await readFinalizedNightFailure(
        'http://indexer',
        'http://node',
        original,
        changed.request,
        decoder,
      ),
      undefined,
    );
  }
});

test('diagnostic observation preserves an exact finalized partial status without authorizing repair', async () => {
  const segments = [
    { id: 0, success: true },
    { id: 1, success: true },
    { id: 14969, success: false },
  ];
  const partial = {
    data: {
      transactions: [
        {
          ...indexer.data.transactions[0],
          transactionResult: { status: 'PARTIAL_SUCCESS', segments },
        },
      ],
    },
  };
  const { request, calls } = network(partial);
  const observed = await readFinalizedNightObservation(
    'http://indexer',
    'http://node',
    original,
    request,
    decoder,
  );
  assert.equal(observed?.status, 'PARTIAL_SUCCESS');
  assert.deepEqual(observed?.segments, segments);
  assert.equal(observed?.blockHeight, 42);
  assert.match(String(calls[0]?.body.query), /segments/);
  assert.equal(
    await readFinalizedNightFailure('http://indexer', 'http://node', original, request, decoder),
    undefined,
  );
  assert.equal(
    await readFinalizedNightObservation(
      'http://indexer',
      'http://node',
      original,
      network(partial, '0x29').request,
      decoder,
    ),
    undefined,
  );
});

test('an included transaction is not final at a shorter or different canonical chain', async () => {
  for (const [height, canonical] of [
    ['0x29', '0x' + blockHash],
    ['0x2a', '0x' + 'f'.repeat(64)],
  ]) {
    const { request } = network(indexer, height, canonical);
    assert.equal(
      await readFinalizedNightLeg('http://indexer', 'http://node', original, request, decoder),
      undefined,
    );
  }
});

test('partial success, changed IDs and a different transaction cannot authorize the deposit', async () => {
  for (const changed of [
    { transactionResult: { status: 'PARTIAL_SUCCESS' } },
    { identifiers: [...ids].reverse() },
    { hash: 'f'.repeat(64) },
    { protocolVersion: 123 },
    { raw: 'not-hex' },
  ]) {
    const candidate = {
      data: { transactions: [{ ...indexer.data.transactions[0], ...changed }] },
    };
    const { request, calls } = network(candidate);
    assert.equal(
      await readFinalizedNightLeg('http://indexer', 'http://node', original, request, decoder),
      undefined,
    );
    assert.equal(calls.length, 1);
  }
  for (const decoded of [
    { transactionHash: () => 'f'.repeat(64), identifiers: () => ids, intents: new Map() },
    { transactionHash: () => hash, identifiers: () => [...ids].reverse(), intents: new Map() },
  ]) {
    const { request, calls } = network();
    assert.equal(
      await readFinalizedNightLeg(
        'http://indexer',
        'http://node',
        original,
        request,
        () => decoded,
      ),
      undefined,
    );
    assert.equal(calls.length, 1);
  }
});

test('malformed original IDs and unavailable network data remain unknown', async () => {
  const { request, calls } = network();
  assert.equal(
    await readFinalizedNightLeg(
      'http://indexer',
      'http://node',
      { hash, identifiers: [firstId, firstId] },
      request,
      decoder,
    ),
    undefined,
  );
  assert.equal(calls.length, 0);
  const unavailable = (async () => {
    throw new Error('indexer offline');
  }) as typeof fetch;
  assert.equal(
    await readFinalizedNightLeg('http://indexer', 'http://node', original, unavailable, decoder),
    undefined,
  );
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractCall } from '@midnightntwrk/ledger-v9';
import { scanGuaranteedNightDeposit } from '../src/midnames/night-terminal-scan.js';
import type { NightBridgeTransaction } from '../src/midnames/night-bridge-output.js';

const hashes = ['a', 'b', 'c', 'd'].map((value) => value.repeat(64));
const original = Uint8Array.of(0xab, 0xcd);
const target = 'e'.repeat(64);
const leg = { hash: 'f'.repeat(64), identifiers: ['00' + '1'.repeat(64)] };
const expiresAt = Date.parse('2026-12-07T10:00:00Z');
const call = Object.defineProperties(Object.create(ContractCall.prototype) as object, {
  address: { value: target },
  entryPoint: { value: 'deposit_unshielded' },
  guaranteedTranscript: { value: { program: [{}] } },
  fallibleTranscript: { value: undefined },
});

function transaction(fallible = false): NightBridgeTransaction {
  return {
    transactionHash: () => leg.hash,
    identifiers: () => [...leg.identifiers],
    intents: new Map([
      [
        1,
        {
          ttl: new Date(expiresAt),
          intentHash: () => '2'.repeat(64),
          dustActions: { spends: [{}], registrations: [] },
        },
      ],
      [
        2,
        {
          ttl: new Date(expiresAt - 1000),
          intentHash: () => '3'.repeat(64),
          actions: [
            fallible
              ? Object.defineProperties(Object.create(ContractCall.prototype) as object, {
                  address: { value: target },
                  entryPoint: { value: 'deposit_unshielded' },
                  guaranteedTranscript: { value: undefined },
                  fallibleTranscript: { value: { program: [{}] } },
                })
              : call,
          ],
          guaranteedUnshieldedOffer: {
            inputs: [
              {
                type: '00'.repeat(32),
                value: 4n,
                owner: '4'.repeat(64),
                intentHash: '5'.repeat(64),
                outputNo: 0,
              },
            ],
            outputs: [],
          },
        },
      ],
    ]),
  } as NightBridgeTransaction;
}

function fixture(
  options: {
    included?: boolean;
    indexed?: boolean;
    timestamp?: number;
    wrongAnchor?: boolean;
    missingBlock?: boolean;
    fallible?: boolean;
    wrongIndexedHash?: boolean;
  } = {},
) {
  const methods: string[] = [];
  const request: typeof fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const method = body.method as string | undefined;
    const params = (body.params ?? []) as unknown[];
    let result: unknown;
    if (method) {
      methods.push(method);
      if (method === 'chain_getFinalizedHead') result = '0x' + hashes[3];
      else if (method === 'chain_getHeader') result = { number: '0xa' };
      else if (method === 'chain_getBlockHash') {
        const height = params[0] as number;
        result =
          height === 7 && options.wrongAnchor ? '0x' + '6'.repeat(64) : '0x' + hashes[height - 7];
      } else if (method === 'chain_getBlock') {
        const height = hashes.indexOf(String(params[0]).slice(2)) + 7;
        result =
          options.missingBlock && height === 8
            ? null
            : {
                block: {
                  header: { number: '0x' + height.toString(16) },
                  extrinsics: options.included && height === 8 ? ['0x00abcdff'] : ['0x0001'],
                },
              };
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
    }
    assert.equal(String(url), 'http://127.0.0.1:8088/api/v4/graphql');
    const query = String(body.query);
    if (query.includes('NightTerminalBlock'))
      return new Response(
        JSON.stringify({
          data: {
            block: {
              height: 9,
              hash: hashes[2],
              timestamp: options.timestamp ?? expiresAt + 60_000,
            },
          },
        }),
      );
    assert.ok(query.includes('NightTerminalOriginal'));
    return new Response(
      JSON.stringify({
        data: {
          transactions: options.indexed
            ? [{ hash: options.wrongIndexedHash ? '6'.repeat(64) : leg.hash }]
            : [],
        },
      }),
    );
  };
  return {
    methods,
    options: {
      original,
      leg,
      target,
      beforeSubmit: { height: 7, hash: hashes[0]! },
      throughHeight: 9,
      nodeUrl: 'http://127.0.0.1:9944',
      indexerUrl: 'http://127.0.0.1:8088/api/v4/graphql',
      request,
      decode: () => transaction(options.fallible),
    },
  };
}

test('only a complete canonical scan beyond TTL reports exact-original non-inclusion', async () => {
  const run = fixture();
  const result = await scanGuaranteedNightDeposit(run.options);
  assert.equal(result.status, 'ABSENT_AFTER_TTL');
  assert.equal(result.scannedBlocks, 3);
  assert.equal(result.indexerOriginalPresent, false);
  assert.equal(result.releaseAuthorized, false);
  assert.equal(run.methods.filter((method) => method === 'chain_getBlock').length, 3);
});

test('an original found in a canonical block cannot be called absent', async () => {
  const run = fixture({ included: true, indexed: true });
  const result = await scanGuaranteedNightDeposit(run.options);
  assert.equal(result.status, 'INCLUDED');
  assert.equal(result.includedHeight, 8);
  assert.equal(result.scannedBlocks, 2);
  assert.equal(result.releaseAuthorized, false);
});

test('TTL, anchor, block body and indexer disagreement fail closed', async () => {
  for (const options of [
    { timestamp: expiresAt },
    { wrongAnchor: true },
    { missingBlock: true },
    { indexed: true },
    { included: true },
    { included: true, indexed: true, wrongIndexedHash: true },
  ])
    await assert.rejects(scanGuaranteedNightDeposit(fixture(options).options));
});

test('wrong original, fallible call, nonfinalized range and nonlocal endpoint refuse', async () => {
  const run = fixture();
  await assert.rejects(
    scanGuaranteedNightDeposit({ ...run.options, leg: { ...leg, hash: '6'.repeat(64) } }),
  );
  await assert.rejects(scanGuaranteedNightDeposit(fixture({ fallible: true }).options));
  await assert.rejects(scanGuaranteedNightDeposit({ ...run.options, throughHeight: 11 }));
  await assert.rejects(
    scanGuaranteedNightDeposit({ ...run.options, nodeUrl: 'https://example.com' }),
  );
});

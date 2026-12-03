import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareMainnetIndexers, selectedScan } from './compare-mainnet-indexers.mjs';

const blockHash = 'a'.repeat(64);
const registryAddress = '83b0d57aba442f92e12b5cdf92642adb9927ccd554a9061b5bd0992fc72596bb';
const scan = Object.freeze({
  schemaVersion: 1,
  kind: 'midnames-mainnet-node-anchored-contract-target-scan',
  networkId: 'mainnet',
  indexerOrigin: 'https://api.midnames.com',
  nodeOrigin: 'https://rpc.midnight-mainnet.blockfrost.io',
  registryAddress,
  selectedBlock: { height: 3, hash: blockHash },
  registryStateBytes: 1,
  nodeStateBytesMatchIndexer: true,
});

function fixture({ blockfrostState = 'ab', blockfrostHash = blockHash } = {}) {
  const calls = [];
  async function fetcher(url, options) {
    calls.push({ url, options });
    const body = JSON.parse(options.body);
    let reply;
    if (url === 'https://rpc.midnight-mainnet.blockfrost.io/') {
      const results = {
        system_chain: 'Midnight Mainnet',
        chain_getFinalizedHead: `0x${blockHash}`,
        chain_getHeader: { number: '0x3' },
        chain_getBlockHash: `0x${blockHash}`,
        midnight_contractState: 'ab',
      };
      reply = { jsonrpc: '2.0', id: 1, result: results[body.method] };
    } else {
      const blockfrost = url === 'https://midnight-mainnet.blockfrost.io/api/v0';
      reply = {
        data: {
          block: { height: 3, hash: blockfrost ? blockfrostHash : blockHash },
          contract: { state: blockfrost ? blockfrostState : 'ab' },
        },
      };
    }
    return { ok: true, json: async () => reply };
  }
  return { calls, fetcher };
}

const env = { BLOCKFROST_PROJECT_ID: 'nightmainnetTEST123' };

test('compares both pinned indexer origins with one canonical finalized node state', async () => {
  const { calls, fetcher } = fixture();
  const receipt = await compareMainnetIndexers(scan, { fetcher, env });
  assert.equal(receipt.allMatchNode, true);
  assert.deepEqual(
    receipt.indexerReads.map(({ origin, stateSha256 }) => [origin, stateSha256]),
    [
      ['https://api.midnames.com', receipt.nodeStateSha256],
      ['https://midnight-mainnet.blockfrost.io', receipt.nodeStateSha256],
    ],
  );
  assert.equal(
    calls.filter(({ url }) => url === 'https://rpc.midnight-mainnet.blockfrost.io/').length,
    6,
  );
  for (const { url, options } of calls) {
    assert.equal(options.redirect, 'error');
    assert.equal(new URL(url).search, '');
    assert.equal(
      options.headers.project_id,
      url.startsWith('https://api.midnames.com') ? undefined : env.BLOCKFROST_PROJECT_ID,
    );
  }
  assert.equal(JSON.stringify(receipt).includes(env.BLOCKFROST_PROJECT_ID), false);
});

test('rejects a retired-node scan or wrong-network token before I/O', async () => {
  const { calls, fetcher } = fixture();
  assert.throws(() =>
    selectedScan({ ...scan, nodeOrigin: 'https://rpc.mainnet.midnight.network' }),
  );
  await assert.rejects(
    compareMainnetIndexers(
      { ...scan, nodeOrigin: 'https://rpc.mainnet.midnight.network' },
      { fetcher, env },
    ),
  );
  await assert.rejects(
    compareMainnetIndexers(scan, {
      fetcher,
      env: { BLOCKFROST_PROJECT_ID: 'nightpreprodWRONG' },
    }),
  );
  assert.equal(calls.length, 0);
});

test('refuses a divergent registry state or a different indexer block', async () => {
  for (const variation of [{ blockfrostState: 'ac' }, { blockfrostHash: 'b'.repeat(64) }]) {
    const { fetcher } = fixture(variation);
    await assert.rejects(compareMainnetIndexers(scan, { fetcher, env }));
  }
});

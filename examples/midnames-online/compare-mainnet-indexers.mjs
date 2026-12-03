// Read-only comparison at one node-finalized Mainnet registry block.
// Two named indexer origins do not prove independent backend operators.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nodeProjectId } from './check-known-mapping.mjs';

const registryAddress = '83b0d57aba442f92e12b5cdf92642adb9927ccd554a9061b5bd0992fc72596bb';
const nodeUrl = 'https://rpc.midnight-mainnet.blockfrost.io/';
const indexers = Object.freeze([
  { origin: 'https://api.midnames.com', url: 'https://api.midnames.com/api/v4/graphql' },
  {
    origin: 'https://midnight-mainnet.blockfrost.io',
    url: 'https://midnight-mainnet.blockfrost.io/api/v0',
  },
]);
const hex64 = /^[a-f0-9]{64}$/;

/** Refuse an old-RPC or otherwise unanchored input before any network read. */
export function selectedScan(input) {
  if (
    input?.schemaVersion !== 1 ||
    input.kind !== 'midnames-mainnet-node-anchored-contract-target-scan' ||
    input.networkId !== 'mainnet' ||
    input.registryAddress !== registryAddress ||
    input.indexerOrigin !== indexers[0].origin ||
    input.nodeOrigin !== new URL(nodeUrl).origin ||
    input.nodeStateBytesMatchIndexer !== true ||
    !Number.isSafeInteger(input.selectedBlock?.height) ||
    input.selectedBlock.height < 0 ||
    !hex64.test(input.selectedBlock.hash) ||
    !Number.isSafeInteger(input.registryStateBytes) ||
    input.registryStateBytes <= 0
  )
    throw new Error('Provide a node-anchored scan from the current Mainnet profile.');
  return {
    height: input.selectedBlock.height,
    hash: input.selectedBlock.hash,
    stateBytes: input.registryStateBytes,
  };
}

async function postJson(fetcher, url, body, projectId) {
  const response = await fetcher(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      ...(projectId ? { project_id: projectId } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${new URL(url).origin} read failed.`);
  return response.json();
}

async function nodeRead(fetcher, projectId, method, params = []) {
  const reply = await postJson(
    fetcher,
    nodeUrl,
    { jsonrpc: '2.0', id: 1, method, params },
    projectId,
  );
  if (reply?.jsonrpc !== '2.0' || reply.id !== 1 || reply.error || reply.result == null)
    throw new Error(`Mainnet node ${method} refused the read.`);
  return reply.result;
}

const stateHash = (hex) => createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex');

async function indexerRead(fetcher, source, selected, projectId) {
  const query = `query IndexCompare($address: HexEncoded!, $offset: BlockOffset) {
    block(offset: $offset) { height hash }
    contract(address: $address, offset: $offset) { state }
  }`;
  const reply = await postJson(
    fetcher,
    source.url,
    {
      query,
      variables: { address: registryAddress, offset: { hash: selected.hash } },
    },
    source.origin === indexers[1].origin ? projectId : undefined,
  );
  const served = reply?.data;
  const state = served?.contract?.state;
  if (
    reply?.errors?.length ||
    served?.block?.height !== selected.height ||
    served.block.hash !== selected.hash ||
    typeof state !== 'string' ||
    !/^[a-f0-9]+$/.test(state) ||
    state.length !== selected.stateBytes * 2
  )
    throw new Error(`${source.origin} did not serve the pinned registry state.`);
  return { origin: source.origin, stateBytes: state.length / 2, stateSha256: stateHash(state) };
}

/** Compare two indexer origins with the separately read canonical node state. */
export async function compareMainnetIndexers(scan, { fetcher = fetch, env = process.env } = {}) {
  const selected = selectedScan(scan);
  const projectId = nodeProjectId({ networkId: 'mainnet', nodeRpcUrl: nodeUrl }, env);
  assert.equal(await nodeRead(fetcher, projectId, 'system_chain'), 'Midnight Mainnet');
  const finalized = await nodeRead(fetcher, projectId, 'chain_getFinalizedHead');
  if (typeof finalized !== 'string' || !/^0x[a-f0-9]{64}$/.test(finalized))
    throw new Error('The Mainnet node did not report a finalized head.');
  const header = await nodeRead(fetcher, projectId, 'chain_getHeader', [finalized]);
  if (typeof header?.number !== 'string' || !/^0x[a-f0-9]+$/.test(header.number))
    throw new Error('The Mainnet node did not report a finalized height.');
  const finalizedHeight = BigInt(header.number);
  if (finalizedHeight < BigInt(selected.height))
    throw new Error('The selected registry block is not finalized.');
  const canonical = `0x${selected.hash}`;
  if ((await nodeRead(fetcher, projectId, 'chain_getBlockHash', [selected.height])) !== canonical)
    throw new Error('The selected registry block is no longer canonical.');
  const nodeState = await nodeRead(fetcher, projectId, 'midnight_contractState', [
    registryAddress,
    canonical,
  ]);
  if (
    typeof nodeState !== 'string' ||
    !/^[a-f0-9]+$/.test(nodeState) ||
    nodeState.length !== selected.stateBytes * 2
  )
    throw new Error('The node did not serve the pinned registry state.');
  const reads = await Promise.all(
    indexers.map((source) => indexerRead(fetcher, source, selected, projectId)),
  );
  const hash = stateHash(nodeState);
  if (reads.some((read) => read.stateSha256 !== hash))
    throw new Error('The indexers disagree with the node registry state.');
  if ((await nodeRead(fetcher, projectId, 'chain_getBlockHash', [selected.height])) !== canonical)
    throw new Error('The selected registry block changed during the read.');
  const receipt = {
    schemaVersion: 1,
    kind: 'midnames-mainnet-two-indexer-registry-byte-comparison',
    scanner: 'examples/midnames-online/compare-mainnet-indexers.mjs',
    observedAt: new Date().toISOString(),
    networkId: 'mainnet',
    registryAddress,
    selectedBlock: { height: selected.height, hash: selected.hash },
    nodeFinalizedHeight: Number(finalizedHeight),
    indexerReads: reads,
    nodeOrigin: new URL(nodeUrl).origin,
    nodeStateSha256: hash,
    allMatchNode: true,
    limits: [
      'Two named indexer origins do not prove independent backend ownership or cryptographic state inclusion.',
      'This registry has no known Passport ACC contract target at the selected block; no online name-to-ACC admission follows.',
      'A dated read does not qualify later blocks or another registry.',
    ],
  };
  if (JSON.stringify(receipt).includes(projectId))
    throw new Error('Credential reached the receipt.');
  return receipt;
}

async function main() {
  const [scanPath, outputPath] = process.argv.slice(2);
  if (!scanPath || !outputPath || !isAbsolute(scanPath) || !isAbsolute(outputPath))
    throw new Error('Pass an absolute anchored scan path and a fresh absolute receipt path.');
  const receipt = await compareMainnetIndexers(JSON.parse(readFileSync(scanPath, 'utf8')));
  writeFileSync(outputPath, JSON.stringify(receipt, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
  console.log(
    JSON.stringify({ selectedBlock: receipt.selectedBlock, allMatchNode: receipt.allMatchNode }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : 'Registry comparison failed.';
    const token = process.env.BLOCKFROST_PROJECT_ID;
    console.error(token ? message.replaceAll(token, '[redacted]') : message);
    process.exitCode = 1;
  });
}

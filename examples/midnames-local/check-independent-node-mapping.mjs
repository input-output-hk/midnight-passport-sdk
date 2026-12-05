// Read-only local qualification: decode each name independently from the
// indexer and the canonical node's contract-state bytes at one finalized block.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePassportName } from '../../packages/account/src/names.ts';
import {
  createMidnamesIndexer,
  createMidnamesLedgerReads,
} from '../../apps/passport-dapp/src/midnames/ledger-reader.ts';
import { localCandidateAccount } from '../../apps/passport-dapp/src/midnames/candidate-account.ts';
import { createMidnamesNameService } from '../../apps/passport-dapp/src/midnames/resolver.ts';
import { nodeRpc } from '../midnames-online/check-known-mapping.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const requireApp = createRequire(new URL('../../apps/passport-dapp/package.json', import.meta.url));
const { resolvePinnedBinding } = await import(
  requireApp.resolve('@input-output-hk/mn-passport-contract')
);
const address = /^[a-f0-9]{64}$/;
const hash = /^0x[a-f0-9]{64}$/;
const name = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?\.night$/;
const MAX_STATE_BYTES = 2 * 1024 * 1024;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function exactProfile(input) {
  assert.equal(input?.schemaVersion, 1);
  assert.equal(input.networkId, 'undeployed');
  assert.match(input.genesisHash, hash);
  assert.equal(input.registryProfile, 'standalone-0.36.1');
  assert.match(input.registryAddress, address);
  assert.equal(input.bindingId, 'acc-s3r1.1-zkir036');
  assert.equal(input.mappings?.length, 2);
  for (const pair of input.mappings) {
    assert.match(pair.name, name);
    assert.match(pair.accountAddress, address);
  }
  assert.notEqual(input.mappings[0].name, input.mappings[1].name);
  assert.notEqual(input.mappings[0].accountAddress, input.mappings[1].accountAddress);
  return input;
}

function snapshot(states, block) {
  return {
    async queryBlock(offset) {
      if (offset && (offset.type !== 'blockHash' || offset.blockHash !== block.hash))
        throw new Error('Unpinned block requested.');
      return block;
    },
    async queryContractState(contract, offset) {
      if (offset?.type !== 'blockHash' || offset.blockHash !== block.hash)
        throw new Error('Unpinned contract state requested.');
      const bytes = states.get(contract);
      if (!bytes) throw new Error('Unknown contract requested.');
      return {
        contractState: {
          serialize: () => bytes,
          deserialize: ({ v9 }) => v9.deserialize(bytes),
        },
      };
    },
  };
}

async function resolvedPairs(states, block, profile) {
  const pin = resolvePinnedBinding(profile.bindingId);
  const candidate = localCandidateAccount(
    profile.bindingId,
    pin.manifestSha256,
    profile.registryProfile,
  );
  assert.ok(candidate, 'The local candidate binding pin is unavailable.');
  const reads = createMidnamesLedgerReads(
    snapshot(states, block),
    profile.networkId,
    profile.bindingId,
    profile.registryProfile,
    candidate,
  );
  const names = createMidnamesNameService(
    {
      networkId: profile.networkId,
      namespace: 'night',
      registryAddress: profile.registryAddress,
    },
    reads,
  );
  const result = [];
  for (const pair of profile.mappings) {
    const observed = await resolvePassportName(names, {
      name: pair.name,
      networkId: profile.networkId,
      operation: 'contract-call',
    });
    assert.equal(observed?.accountAddress, pair.accountAddress);
    assert.equal(observed?.addressClass, 'contract');
    assert.equal(observed?.resolvedOperation, 'contract-call');
    result.push({ name: pair.name, accountAddress: observed.accountAddress });
  }
  return result;
}

async function check(profile) {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  assert.equal(
    execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }),
    '',
    'Local qualification requires a clean source tree.',
  );
  const attached = JSON.parse(
    execFileSync('bash', ['scripts/midnight-attach.sh'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 15_000,
      maxBuffer: 8_192,
    }),
  );
  assert.equal(attached.networkId, profile.networkId);
  assert.equal(attached.genesisHash, profile.genesisHash);
  const nodeProfile = { nodeRpcUrl: attached.urls.nodeRpcUrl };
  const rpc = (method, params = []) => nodeRpc(nodeProfile, undefined, method, params);
  assert.ok(
    Number.isSafeInteger(attached.indexedBlock?.height) && attached.indexedBlock.height > 0,
  );
  assert.match(attached.indexedBlock.hash, hash);
  const selected = {
    height: attached.indexedBlock.height,
    hash: attached.indexedBlock.hash.slice(2),
  };
  const canonical = `0x${selected.hash}`;
  const finalized = await rpc('chain_getFinalizedHead');
  assert.match(finalized, hash);
  const header = await rpc('chain_getHeader', [finalized]);
  assert.match(header?.number, /^0x[0-9a-f]+$/);
  assert.ok(BigInt(header.number) >= BigInt(selected.height));
  assert.equal(await rpc('chain_getBlockHash', [selected.height]), canonical);

  const indexer = createMidnamesIndexer(
    profile.networkId,
    attached.urls.indexerHttpUrl,
    attached.urls.indexerWsUrl,
  );
  const contracts = [
    profile.registryAddress,
    ...profile.mappings.map((pair) => pair.accountAddress),
  ];
  const nodeStates = new Map();
  const indexerStates = new Map();
  try {
    for (const contract of contracts) {
      const [nodeHex, indexed] = await Promise.all([
        rpc('midnight_contractState', [contract, canonical]),
        indexer.queryContractState(contract, { type: 'blockHash', blockHash: selected.hash }),
      ]);
      assert.match(nodeHex, /^(?:[a-f0-9]{2})+$/);
      const nodeBytes = Buffer.from(nodeHex, 'hex');
      const indexerBytes = indexed?.contractState.serialize();
      assert.ok(nodeBytes.length > 0 && nodeBytes.length <= MAX_STATE_BYTES);
      assert.ok(indexerBytes instanceof Uint8Array);
      assert.ok(indexerBytes.length > 0 && indexerBytes.length <= MAX_STATE_BYTES);
      assert.deepEqual(nodeBytes, Buffer.from(indexerBytes), 'Indexer and node state diverged.');
      nodeStates.set(contract, nodeBytes);
      indexerStates.set(contract, Buffer.from(indexerBytes));
    }
    const [fromNode, fromIndexer] = await Promise.all([
      resolvedPairs(nodeStates, selected, profile),
      resolvedPairs(indexerStates, selected, profile),
    ]);
    assert.deepEqual(fromNode, fromIndexer);
    assert.equal(await rpc('chain_getBlockHash', [selected.height]), canonical);
    assert.equal(
      execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      head,
    );
    assert.equal(
      execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }),
      '',
      'Source changed during the local mapping read.',
    );
    return {
      schemaVersion: 1,
      kind: 'local-independent-node-and-indexer-name-to-acc-read',
      observedAt: new Date().toISOString(),
      sourceHead: head,
      sourceTree: tree,
      networkId: profile.networkId,
      genesisHash: profile.genesisHash,
      indexerOrigin: new URL(attached.urls.indexerHttpUrl).origin,
      indexerApi: 'v4',
      nodeOrigin: new URL(attached.urls.nodeRpcUrl).origin,
      registryProfile: profile.registryProfile,
      registryAddress: profile.registryAddress,
      bindingId: profile.bindingId,
      block: selected,
      mapping: fromNode,
      stateSha256: Object.fromEntries(
        contracts.map((contract) => [contract, sha256(nodeStates.get(contract))]),
      ),
      nodeAndIndexerStateMatch: true,
      independentNodeDecodeMatchesIndexer: true,
      limits: [
        'One local node and one local indexer; this does not prove independent online operators.',
        'The local candidate ACC binding and .night registry do not establish public passport.night ownership.',
        'A block snapshot does not establish a physical passkey or installed release.',
      ],
    };
  } finally {
    await indexer.dispose?.();
  }
}

const [inputPath, receiptPath] = process.argv.slice(2);
if (!inputPath || !receiptPath || !isAbsolute(inputPath) || !isAbsolute(receiptPath))
  throw new Error('Pass an absolute local mapping profile and fresh receipt path.');
assert.equal(statSync(inputPath).mode & 0o077, 0, 'Input profile must be private.');
assert.equal(statSync(dirname(receiptPath)).mode & 0o077, 0, 'Receipt directory must be private.');
const profileBytes = readFileSync(inputPath);
const profile = exactProfile(JSON.parse(profileBytes.toString('utf8')));
const receipt = { ...(await check(profile)), inputSha256: sha256(profileBytes) };
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', {
  flag: 'wx',
  mode: 0o600,
});
console.log(
  JSON.stringify({
    result: 'PASS',
    block: receipt.block,
    mapping: receipt.mapping,
    receipt: receiptPath,
  }),
);

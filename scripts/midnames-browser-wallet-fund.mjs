#!/usr/bin/env node
// Explicit local-only fee-wallet preparation. Stop the Passport demo before using
// the shared genesis wallet; a fenced or submitted original is never auto-retried.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserWalletFundingPlan } from './midnames-browser-wallet-fund-policy.mjs';
import { checkSharedState } from './midnight-shared-state.mjs';
import { sharedSponsorLease } from './midnight-shared-sponsor-lease.mjs';
import { saveIsolationReceipt } from './qualification/native-isolation-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
assert.ok(process.env.IN_NIX_SHELL && process.env.COMPACT_DIRECTORY, 'Use the pinned Nix shell.');
const [stateDir, reference, browserAddress, mode] = process.argv.slice(2);
assert.ok(
  stateDir && reference && browserAddress && mode,
  'Expected state, reference, address and --send.',
);
const plan = browserWalletFundingPlan(stateDir, reference, browserAddress, mode);
for (const path of [plan.stateDir, plan.reference]) {
  const stat = statSync(path);
  assert.ok(stat.isDirectory() && realpathSync(path) === path, 'Use a real directory.');
}
const state = statSync(plan.stateDir);
assert.ok((state.mode & 0o077) === 0 && state.uid === process.getuid?.(), 'State must be private.');
assert.ok(
  existsSync(join(plan.reference, 'src/node/wallet.ts')),
  'Reference wallet is unavailable.',
);
for (const path of [`${plan.registry}.v1`, `${plan.registry}.chain-anchor.json`]) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink(), 'Candidate registry pin is unavailable.');
}
assert.ok(!existsSync(plan.bytesPath), 'Prepared original bytes exist; reconcile them first.');

const profile = JSON.parse(
  execFileSync('bash', ['scripts/midnight-attach.sh'], { cwd: root, encoding: 'utf8' }),
);
assert.equal(profile.networkId, 'undeployed');
assert.equal(profile.urls.nodeRpcUrl, 'http://127.0.0.1:9944');
assert.equal(profile.urls.indexerHttpUrl, 'http://127.0.0.1:8088/api/v4/graphql');
assert.equal(profile.urls.proofServerUrl, 'http://127.0.0.1:6300');
await checkSharedState({ mode: 'check', registryPath: plan.registry, profile });
sharedSponsorLease('check', plan.registry);
for (const [key, value] of Object.entries({
  MN_NETWORK_ID: 'undeployed',
  MN_NODE_URL: profile.urls.nodeRpcUrl,
  MN_INDEXER_URL: profile.urls.indexerHttpUrl,
  MN_INDEXER_WS_URL: profile.urls.indexerWsUrl,
  MN_PROOF_SERVER_URL: profile.urls.proofServerUrl,
})) {
  assert.ok(!process.env[key] || process.env[key] === value, `Conflicting ${key}.`);
  process.env[key] = value;
}

const walletModule = await import(pathToFileURL(join(plan.reference, 'src/node/wallet.ts')).href);
assert.deepEqual(walletModule.CONFIG, {
  networkId: 'undeployed',
  node: profile.urls.nodeRpcUrl,
  indexer: profile.urls.indexerHttpUrl,
  indexerWS: profile.urls.indexerWsUrl,
  proofServer: profile.urls.proofServerUrl,
});
/** @param {string} name */
const get = (name) =>
  import(import.meta.resolve(name, pathToFileURL(join(plan.reference, 'package.json')).href));
const [{ Transaction }, { MidnightBech32m, UnshieldedAddress }] = await Promise.all([
  get('@midnightntwrk/ledger-v9'),
  get('@midnightntwrk/wallet-sdk-address-format'),
]);
const recipient = MidnightBech32m.parse(plan.recipient).decode(UnshieldedAddress, 'undeployed');
/** @type {{schemaVersion:number,status:string,networkId:string,recipient:string,amounts:string[],transaction?:{hash:string,identifiers:string[],sha256:string},returned?:string,block?:{hash:string,height:number},error?:string}} */
const receipt = {
  schemaVersion: 1,
  status: 'intent',
  networkId: 'undeployed',
  recipient: plan.recipient,
  amounts: plan.amounts.map(String),
  ...(plan.prior && {
    attempts: [
      ...(plan.prior.attempts ?? []),
      { status: plan.prior.status, error: plan.prior.error },
    ],
  }),
};
/** @type {Awaited<ReturnType<typeof walletModule.createWallet>> | undefined} */
let wallet;
let leased = false;
let fenced = false;
let complete = false;
let intentSaved = false;
try {
  sharedSponsorLease('begin', plan.registry);
  leased = true;
  if (plan.prior)
    assert.deepEqual(
      browserWalletFundingPlan(stateDir, reference, browserAddress, mode).prior,
      plan.prior,
      'Original receipt changed while acquiring the sponsor lease.',
    );
  saveIsolationReceipt(plan.receiptPath, receipt);
  intentSaved = true;
  wallet = await walletModule.createWallet('0'.repeat(63) + '1');
  await walletModule.syncWallet(wallet, 'shared local genesis for synthetic browser wallet');
  const providers = await walletModule.createProviders(wallet);
  const transfer = await wallet.wallet.transferTransaction(
    [
      {
        type: 'unshielded',
        outputs: plan.amounts.map((amount) => ({
          type: '00'.repeat(32),
          receiverAddress: recipient,
          amount,
        })),
      },
    ],
    { ttl: new Date(Date.now() + 120_000) },
  );
  const signed = await wallet.wallet.signRecipe(transfer, (/** @type {Uint8Array} */ bytes) =>
    wallet.unshieldedKeystore.signDataAsync(bytes),
  );
  const finalized = await wallet.wallet.finalizeRecipe(signed);
  const bytes = Buffer.from(finalized.serialize());
  const tx = Transaction.deserialize('signature', 'proof', 'binding', bytes);
  const transaction = {
    hash: String(tx.transactionHash()),
    identifiers: tx.identifiers().map(String),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  receipt.transaction = transaction;
  const bytesFd = openSync(
    plan.bytesPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
  try {
    writeFileSync(bytesFd, bytes);
    fsyncSync(bytesFd);
  } finally {
    closeSync(bytesFd);
  }
  const parentFd = openSync(dirname(plan.bytesPath), 'r');
  try {
    fsyncSync(parentFd);
  } finally {
    closeSync(parentFd);
  }
  receipt.status = 'fenced';
  saveIsolationReceipt(plan.receiptPath, receipt);
  fenced = true;
  const returned = String(await providers.midnightProvider.submitTx({ version: 'v9', tx }));
  receipt.status = 'submitted';
  receipt.returned = returned;
  saveIsolationReceipt(plan.receiptPath, receipt);
  const query =
    'query($offset:TransactionOffset!){transactions(offset:$offset){hash block{hash height} ... on RegularTransaction{transactionResult{status}}}}';
  for (let attempt = 0; attempt < 36; attempt++) {
    const response = await fetch(profile.urls.indexerHttpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { offset: { hash: transaction.hash } } }),
      signal: AbortSignal.timeout(8_000),
    });
    const body =
      /** @type {{data?:{transactions?:{hash:string,block?:{hash:string,height:number},transactionResult?:{status:string}}[]}}} */ (
        await response.json()
      );
    const row = body.data?.transactions?.[0];
    if (
      row?.hash === transaction.hash &&
      row.block &&
      row.transactionResult?.status === 'SUCCESS'
    ) {
      /** @param {string} method @param {unknown[]} [params] */
      const rpc = async (method, params = []) => {
        const reply = await fetch(profile.urls.nodeRpcUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          signal: AbortSignal.timeout(8_000),
        });
        return /** @type {{result?:unknown}} */ (await reply.json()).result;
      };
      const head = await rpc('chain_getFinalizedHead');
      const header = /** @type {{number:string}} */ (await rpc('chain_getHeader', [head]));
      if (
        BigInt(header.number) >= BigInt(row.block.height) &&
        (await rpc('chain_getBlockHash', [row.block.height])) === `0x${row.block.hash}`
      ) {
        receipt.status = 'complete';
        receipt.block = row.block;
        saveIsolationReceipt(plan.receiptPath, receipt);
        complete = true;
        console.log(
          JSON.stringify({
            status: 'complete',
            recipient: plan.recipient,
            amounts: receipt.amounts,
            txHash: transaction.hash,
            block: row.block,
          }),
        );
        break;
      }
    }
    await delay(5_000);
  }
  if (!complete) throw new Error('Original browser-wallet funding is not canonically final.');
} catch (error) {
  if (leased && intentSaved && !fenced) {
    receipt.status = 'pre-submit-refused';
    receipt.error = error instanceof Error ? error.message : String(error);
    saveIsolationReceipt(plan.receiptPath, receipt);
  }
  throw error;
} finally {
  await wallet?.wallet.stop();
  if (leased && (complete || !fenced)) sharedSponsorLease('finish', plan.registry);
  if (leased && fenced && !complete)
    console.error(`Original transfer unsettled. Keep ${plan.receiptPath} and the sponsor lease.`);
}

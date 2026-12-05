import { CompiledContract } from '@midnight-ntwrk/compact-js';
import { ContractState as CompactContractState } from '@midnight-ntwrk/compact-runtime';
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import * as ledgerV9 from '@midnight-ntwrk/midnight-js-protocol/ledger';
import * as midnightTypes from '@midnight-ntwrk/midnight-js-types';
import { CostModel } from '@midnight-ntwrk/midnight-js-protocol/ledger';
import {
  ZKConfigProvider,
  ZKConfigRegistry,
  createProverKey,
  createVerifierKey,
  createZKIR,
  zkConfigToProvingKeyMaterial,
} from '@midnight-ntwrk/midnight-js-types';
import { AddressType, Contract, ledger } from './registry.mjs';
import manifest from './registry-manifest.json';
import { withoutDeletionCredit } from './deletion-credit.mjs';

const utf8 = (value) => new TextEncoder().encode(value);
const random = () => crypto.getRandomValues(new Uint8Array(32));
const sha = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const fromHex = (value) => Uint8Array.from(value.match(/../g), (byte) => parseInt(byte, 16));

async function binary(path, body) {
  const response = await fetch(path, {
    ...(body && { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' } }),
    mode: 'same-origin',
    // The local lane proxy needs its HttpOnly cookie to select this account's
    // owner host; it never forwards that cookie to the host or prover.
    credentials: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error('The trusted local proving endpoint refused the request.');
  return new Uint8Array(await response.arrayBuffer());
}

async function artifact(circuit, kind) {
  if (circuit !== 'create_domain') throw new Error('Unexpected Midnames proof circuit.');
  const bytes = await binary('/owner-artifact/' + kind);
  if (hex(await sha(bytes)) !== manifest.circuits[circuit][kind])
    throw new Error('Midnames artifact differs from the pinned bytes.');
  return bytes;
}

class ClaimArtifacts extends ZKConfigProvider {
  getArtifactRuntimeVersion() {
    return Promise.resolve(manifest.runtime);
  }
  async getZKIR(circuit) {
    return createZKIR(await artifact(circuit, 'bzkir'));
  }
  async getVerifierKey(circuit) {
    return createVerifierKey(await artifact(circuit, 'verifier'));
  }
  async getProverKey(circuit) {
    return createProverKey(await artifact(circuit, 'prover'));
  }
}

function localProver(artifacts, registryAddress) {
  const registry = new ZKConfigRegistry([artifacts]);
  const lookupKey = async (location) => {
    const config = await registry.resolveKeyLocation(location);
    return config && zkConfigToProvingKeyMaterial(config);
  };
  const worker = new Worker(new URL('./claim-owner-proof-worker.mjs', import.meta.url), {
    type: 'module',
  });
  const pending = new Map();
  let nextId = 0;
  let closed = false;
  let readyResolve;
  let readyReject;
  const ready = new Promise((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });
  void ready.catch(() => {});
  const readyTimer = setTimeout(() => fail('Local owner proof worker did not start.'), 30_000);
  const fail = (message = 'Local owner proof failed.') => {
    if (closed) return;
    closed = true;
    clearTimeout(readyTimer);
    readyReject(new Error(message));
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error(message));
    }
    pending.clear();
    worker.terminate();
  };
  worker.addEventListener('error', () => fail());
  worker.addEventListener('messageerror', () => fail());
  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'ready') {
      clearTimeout(readyTimer);
      readyResolve();
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    clearTimeout(request.timer);
    if (data.type === 'result') request.resolve(data.value);
    else request.reject(new Error('Local owner proof failed.'));
  });
  const run = (op, preimage, location, binding) =>
    new Promise((resolve, reject) => {
      if (closed) {
        reject(new Error('Local owner proof is closed.'));
        return;
      }
      const id = ++nextId;
      const timer = setTimeout(() => {
        fail('Local owner proof timed out.');
      }, 240_000);
      pending.set(id, { resolve, reject, timer });
      void ready
        .then(() => {
          if (!closed) worker.postMessage({ id, op, preimage, location, binding, registryAddress });
        })
        .catch(() => {
          if (!closed) fail();
        });
    });
  return {
    lookupKey,
    check: (preimage, location) => run('check', preimage, location),
    prove: (preimage, location, binding) => run('prove', preimage, location, binding),
    close: () => {
      fail();
    },
  };
}

export async function enroll() {
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: random(),
      rp: { name: 'Standalone Midnames owner' },
      user: { id: random(), name: 'midnames-owner', displayName: 'Midnames owner' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      extensions: { prf: {} },
    },
  });
  if (!credential) throw new Error('The owner credential was not created.');
  return hex(new Uint8Array(credential.rawId));
}

async function withNamingWitness(input, id, work, check = () => {}) {
  const salt = await sha(
    utf8(
      JSON.stringify([
        'midnight-passport:midnames-owner:v1',
        'undeployed',
        input.registryAddress,
        input.label + '.night',
      ]),
    ),
  );
  check();
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: random(),
      allowCredentials: [{ type: 'public-key', id: fromHex(id) }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  const result = assertion?.getClientExtensionResults().prf?.results?.first;
  // View the authenticator's original storage even if a host returns a typed view.
  const witness =
    result &&
    (ArrayBuffer.isView(result)
      ? new Uint8Array(result.buffer, result.byteOffset, result.byteLength)
      : new Uint8Array(result));
  try {
    check();
    if (hex(new Uint8Array(assertion?.rawId ?? [])) !== id || witness?.length !== 32)
      throw new Error('The original naming credential did not provide a PRF witness.');
    const commitment = new Uint8Array(64);
    commitment.set(utf8('midnight.domains'));
    commitment.set(witness, 32);
    const owner = await sha(commitment).finally(() => commitment.fill(0));
    return await work(witness, hex(owner));
  } finally {
    witness?.fill(0);
  }
}

export async function prove(input, id, check = () => {}) {
  setNetworkId('undeployed');
  const zkConfigProvider = new ClaimArtifacts();
  return withNamingWitness(
    input,
    id,
    async (witness, ownerCommitment) => {
      const compiledContract = CompiledContract.make('registry', Contract).pipe(
        CompiledContract.withWitnesses({ domainSecretKey: () => [{}, witness] }),
        CompiledContract.withCompiledFileAssets('.'),
      );
      const nameKey = new Uint8Array(32).fill(255);
      nameKey.set(utf8(input.label));
      const source = indexerPublicDataProvider(input.indexerUrl, input.indexerWsUrl);
      const release = manifest.runtime === '0.21.0';
      const result = await createUnprovenCallTx(
        {
          ...(release && { config: { networkId: 'undeployed', ttlSeconds: 120 } }),
          publicDataProvider: source,
          walletProvider: {
            getCoinPublicKey: () => input.walletKeys.coin,
            getEncryptionPublicKey: () => input.walletKeys.encryption,
          },
          zkConfigProvider,
        },
        {
          compiledContract,
          contractAddress: input.registryAddress,
          circuitId: 'create_domain',
          args: [
            { bytes: input.childOwnerAddress },
            nameKey,
            BigInt(input.label.length),
            input.rootId,
            fromHex(input.accountAddress),
            AddressType.ContractAddr,
            { is_some: false, value: '' },
            input.price,
            Array.from({ length: 10 }, () => ({ is_some: false, value: ['', ''] })),
          ],
        },
      );
      const state = await source.queryContractState(input.registryAddress);
      if (!state) throw new Error('The pinned registry is absent.');
      const rawResult = release
        ? {
            ...result,
            private: {
              ...result.private,
              unprovenTx: result.private.unprovenTx.deserialize({ v9: ledgerV9.Transaction }),
            },
          }
        : result;
      const rawState = release
        ? state.contractState.deserialize({ v9: ledgerV9.ContractState })
        : state;
      const unprovenTx = withoutDeletionCredit(
        rawResult,
        rawState,
        'undeployed',
        ledgerV9,
        midnightTypes,
        input.registryAddress,
      );
      check();
      const prover = localProver(zkConfigProvider, input.registryAddress);
      const tx = await unprovenTx
        .prove(prover, CostModel.initialCostModel())
        .finally(() => prover.close());
      return { ownerCommitment, bytes: tx.serialize() };
    },
    check,
  );
}

export const commitment = (input, id) =>
  withNamingWitness(input, id, async (_witness, owner) => owner);

/** The demo passes the approved terms and its already-open credential. */
export async function proveReviewedClaim(quote, credentialId, check) {
  const context = JSON.parse(new TextDecoder().decode(await binary('/owner-claim/context')));
  const localIndexer = new URL(context.indexerUrl);
  const allowedIndexer =
    localIndexer.origin === 'http://127.0.0.1:8088' ||
    localIndexer.origin === 'http://127.0.0.1:18108';
  if (
    context.networkId !== quote.networkId ||
    context.registryAddress !== quote.registryAddress ||
    context.sponsorAddress !== quote.sponsorAddress ||
    !allowedIndexer ||
    localIndexer.pathname !== '/api/v4/graphql' ||
    localIndexer.search ||
    localIndexer.hash ||
    context.indexerWsUrl !== `ws://127.0.0.1:${localIndexer.port}/api/v4/graphql/ws`
  )
    throw new Error('The local proof context differs from the approved quote.');
  check();
  setNetworkId('undeployed');
  const source = indexerPublicDataProvider(context.indexerUrl, context.indexerWsUrl);
  const state = await source.queryContractState(quote.registryAddress);
  if (!state) throw new Error('The pinned registry is absent.');
  const record = ledger(
    manifest.runtime === '0.21.0'
      ? CompactContractState.deserialize(
          state.contractState.deserialize({ v9: ledgerV9.ContractState }).serialize(),
        ).data
      : state.data,
  );
  const rootId = record.ROOT_ZONE_ID;
  const parent = record.id_to_data.lookup(rootId);
  const label = quote.name.slice(0, -'.night'.length);
  const payment = parent.payment_config;
  const night =
    label.length <= 3
      ? payment.cost_short
      : label.length === 4
        ? payment.cost_med
        : payment.cost_long;
  if (
    !payment.buy_enabled ||
    !payment.coin_color.every((byte) => byte === 0) ||
    String(night) !== quote.night ||
    hex(parent.owner_address.bytes) !== quote.registryPayee
  )
    throw new Error('The live registry terms differ from the approved quote.');
  return prove(
    {
      ...context,
      accountAddress: quote.accountAddress,
      childOwnerAddress: fromHex(quote.sponsorAddress),
      rootId,
      label,
      price: { ...payment, buy_enabled: false },
    },
    hex(credentialId),
    check,
  );
}

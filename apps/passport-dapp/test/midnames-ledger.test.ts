import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import * as ledgerV9 from '@midnightntwrk/ledger-v9';
import {
  ChargedState,
  ContractOperation,
  ContractState,
  createConstructorContext,
  StateMap,
  StateValue,
} from '@midnight-ntwrk/compact-runtime';
import {
  ContractState as LedgerContractState,
  LedgerParameters,
  PreTranscript,
  QueryContext,
  partitionTranscripts,
} from '@midnightntwrk/ledger-v9';
import type { AccRegistry } from '@input-output-hk/mn-passport-contract';
import {
  PassportNameError,
  resolvePassportContractCallName,
} from '@input-output-hk/mn-passport-account/names';
import { resolveBinding, resolvePinnedBinding } from '@input-output-hk/mn-passport-contract';
import {
  admitAccBindingFromState,
  createMidnamesIndexer,
  createMidnamesLedgerReads,
  detectAccBindingFromState,
} from '../src/midnames/ledger-reader.js';
import { createMidnamesNameService } from '../src/midnames/resolver.js';
import { MIDNAMES_REGISTRY_VERIFIERS } from '../src/midnames/registry-pins.js';

const profile = { networkId: 'undeployed', namespace: 'night', registryAddress: '11'.repeat(32) };
const target = '33'.repeat(32);
const defaultFieldAddress = '22'.repeat(32);
const claimSecret = new Uint8Array(32).fill(9);
const coin = '00'.repeat(32);
const payment = {
  cost_short: 1n,
  cost_med: 1n,
  cost_long: 1n,
  coin_color: new Uint8Array(32),
  buy_enabled: true,
};
const owner = { bytes: new Uint8Array(32).fill(4) };

test('ACC admission identifies a complete circuit assignment per account', async () => {
  const oldKeys = { alpha: Uint8Array.of(1), beta: Uint8Array.of(2) };
  const newKeys = { alpha: Uint8Array.of(3), beta: Uint8Array.of(4) };
  const hashes = (keys: typeof oldKeys) =>
    Object.fromEntries(
      Object.entries(keys).map(([name, key]) => [
        name,
        {
          pure: false,
          proof: true,
          keyLocation: `acc/test/${name}`,
          hashes: {
            zkir: '0'.repeat(64),
            bzkir: '0'.repeat(64),
            verifierKey: createHash('sha256').update(key).digest('hex'),
            proverKey: '0'.repeat(64),
          },
        },
      ]),
    );
  const base = resolveBinding('acc-s3r1.1');
  const registry: AccRegistry = {
    current: 'old',
    versions: {
      old: { ...base, circuits: hashes(oldKeys) },
      candidate: { ...base, provisional: true, circuits: hashes(newKeys) },
    },
  };
  const state = (keys: typeof oldKeys, names: readonly unknown[] = Object.keys(keys)) => ({
    operations: () => names,
    operation: (name: string) =>
      Object.hasOwn(keys, name) ? { verifierKey: keys[name as keyof typeof keys] } : undefined,
  });
  assert.equal(await detectAccBindingFromState(state(oldKeys), registry), 'old');
  assert.equal(await detectAccBindingFromState(state(newKeys), registry), 'candidate');
  assert.equal(await admitAccBindingFromState(state(oldKeys), registry), 'old');
  assert.equal(
    await admitAccBindingFromState(state(newKeys), registry),
    null,
    'a detected provisional roster must not become an admitted named ACC',
  );
  assert.equal(
    await detectAccBindingFromState(state({ alpha: oldKeys.alpha, beta: newKeys.beta }), registry),
    null,
  );
  assert.equal(await detectAccBindingFromState(state(oldKeys, ['alpha']), registry), null);
  assert.equal(await detectAccBindingFromState(state(oldKeys, ['alpha', 'alpha']), registry), null);
  assert.equal(
    await detectAccBindingFromState(
      state(oldKeys, [new TextEncoder().encode('alpha'), 'beta']),
      registry,
    ),
    'old',
  );
});

test('candidate account reads require the exact isolated local pin', () => {
  const bindingId = 'acc-s3r1.1-zkir036';
  const pin = resolvePinnedBinding(bindingId);
  const provider = {} as Parameters<typeof createMidnamesLedgerReads>[0];
  const decodeState = (() => {
    throw Error('No chain read in pin preflight');
  }) as NonNullable<Parameters<typeof createMidnamesLedgerReads>[4]>['decodeState'];
  const candidate = { bindingId, manifestSha256: pin.manifestSha256, decodeState };
  assert.doesNotThrow(() =>
    createMidnamesLedgerReads(provider, 'undeployed', bindingId, 'standalone-0.35', candidate),
  );
  assert.doesNotThrow(() =>
    createMidnamesLedgerReads(provider, 'undeployed', bindingId, 'standalone-0.36.1', candidate),
  );
  assert.doesNotThrow(() =>
    createMidnamesLedgerReads(
      provider,
      'undeployed',
      bindingId,
      'standalone-0.35',
      candidate,
      undefined,
      undefined,
      'acc-s3r1.1',
    ),
  );
  assert.throws(
    () =>
      createMidnamesLedgerReads(
        provider,
        'undeployed',
        bindingId,
        'standalone-0.35',
        candidate,
        undefined,
        undefined,
        'unknown-binding',
      ),
    /Mixed recipient admission/,
  );
  assert.throws(
    () => createMidnamesLedgerReads(provider, 'undeployed', bindingId, 'standalone-0.35'),
    { code: 'UNSUPPORTED_BINDING' },
  );
  assert.throws(
    () =>
      createMidnamesLedgerReads(provider, 'undeployed', bindingId, 'standalone-0.35', {
        ...candidate,
        manifestSha256: '0'.repeat(64),
      }),
    /exact local provisional pin/,
  );
  assert.throws(
    () => createMidnamesLedgerReads(provider, 'preview', bindingId, 'standalone-0.35', candidate),
    /registry profile|local/,
  );
});

function fields(values: [string, string][] = []) {
  return Array.from({ length: 10 }, (_, index) => {
    const value = values[index];
    return value
      ? { is_some: true, value }
      : { is_some: false, value: ['', ''] as [string, string] };
  });
}

async function registryFixture() {
  // Fixture construction needs the actual reader's generated state. The
  // package's root export also loads an older write artifact, so avoid it.
  const reader = new URL('./reader/contract/index.js', import.meta.resolve('@midnames/sdk/core'));
  const { AddressType, Contract, ledger }: typeof import('@midnames/sdk') = await import(
    reader.href
  );
  const contract = new Contract({ domainSecretKey: () => [{}, new Uint8Array(32).fill(3)] });
  const claimant = new Contract({ domainSecretKey: () => [{}, claimSecret] });
  const bytes = new Uint8Array(32).fill(0x33);
  const start = await contract.initialState(
    createConstructorContext({}, coin),
    'night',
    bytes,
    AddressType.ContractAddr,
    { is_some: false, value: '' },
    payment,
    owner,
    fields([]),
    { is_some: false, value: 0n },
    true,
  );
  const root = ledger(start.currentContractState.data).ROOT_ZONE_ID;
  const key = new Uint8Array(32).fill(255);
  key.set(new TextEncoder().encode('alice'));
  const runtimePath = createRequire(reader).resolve('@midnight-ntwrk/compact-runtime');
  const {
    createCircuitContext,
  }: {
    createCircuitContext(options: {
      circuitId:
        | 'create_domain'
        | 'transfer_domain'
        | 'update_target'
        | 'add_domain_field'
        | 'update_domain_default_field';
      contractAddress: string;
      coinPublicKeyOrZswapState: string;
      contractState: typeof start.currentContractState.data;
      privateState: object;
      time: number;
    }): Parameters<typeof contract.circuits.create_domain>[0];
  } = await import(pathToFileURL(runtimePath).href);
  const context = createCircuitContext({
    circuitId: 'create_domain',
    contractAddress: profile.registryAddress,
    coinPublicKeyOrZswapState: coin,
    contractState: start.currentContractState.data,
    privateState: {},
    time: 0,
  });
  const created = await claimant.circuits.create_domain(
    context,
    owner,
    key,
    5n,
    root,
    bytes,
    AddressType.ContractAddr,
    { is_some: true, value: 'profile' },
    payment,
    fields([['profile', defaultFieldAddress]]),
  );
  const trace = created.context.callProofDataTrace[0];
  assert.ok(trace);
  const state = ContractState.deserialize(start.currentContractState.serialize());
  // Transfer the simulated ledger data through the runtime boundary as serialized state.
  const createdState = start.currentContractState;
  createdState.data = created.context.callContext.currentQueryContext.state;
  const result = ContractState.deserialize(createdState.serialize());
  for (const name of Object.keys(MIDNAMES_REGISTRY_VERIFIERS)) {
    const verifier = new URL(
      `./managed/keys/${name}.verifier`,
      import.meta.resolve('@midnames/sdk'),
    );
    const operation = new ContractOperation();
    operation.verifierKey = readFileSync(verifier);
    result.setOperation(name, operation);
  }
  const transferState = ContractState.deserialize(result.serialize());
  const transferContext = createCircuitContext({
    circuitId: 'transfer_domain',
    contractAddress: profile.registryAddress,
    coinPublicKeyOrZswapState: coin,
    contractState: transferState.data,
    privateState: {},
    time: 0,
  });
  const transferred = await claimant.circuits.transfer_domain(
    transferContext,
    key,
    root,
    new Uint8Array(32).fill(7),
    owner,
  );
  const transferTrace = transferred.context.callProofDataTrace[0];
  assert.ok(transferTrace);
  const targetState = ContractState.deserialize(result.serialize());
  const targetContext = createCircuitContext({
    circuitId: 'update_target',
    contractAddress: profile.registryAddress,
    coinPublicKeyOrZswapState: coin,
    contractState: targetState.data,
    privateState: {},
    time: 0,
  });
  const nameId = ledger(targetState.data).name_to_id.lookup({ domain: key, parent_id: root });
  const updated = await claimant.circuits.update_target(
    targetContext,
    nameId,
    new Uint8Array(32).fill(4),
    AddressType.ContractAddr,
  );
  const targetTrace = updated.context.callProofDataTrace[0];
  assert.ok(targetTrace);
  const fieldState = ContractState.deserialize(result.serialize());
  const fieldContext = createCircuitContext({
    circuitId: 'add_domain_field',
    contractAddress: profile.registryAddress,
    coinPublicKeyOrZswapState: coin,
    contractState: fieldState.data,
    privateState: {},
    time: 0,
  });
  const addedField = await claimant.circuits.add_domain_field(
    fieldContext,
    nameId,
    'alternate',
    defaultFieldAddress,
  );
  const fieldTrace = addedField.context.callProofDataTrace[0];
  assert.ok(fieldTrace);
  fieldState.data = addedField.context.callContext.currentQueryContext.state;
  const defaultState = ContractState.deserialize(fieldState.serialize());
  const defaultContext = createCircuitContext({
    circuitId: 'update_domain_default_field',
    contractAddress: profile.registryAddress,
    coinPublicKeyOrZswapState: coin,
    contractState: defaultState.data,
    privateState: {},
    time: 0,
  });
  const updatedDefault = await claimant.circuits.update_domain_default_field(
    defaultContext,
    nameId,
    {
      is_some: true,
      value: 'alternate',
    },
  );
  const defaultTrace = updatedDefault.context.callProofDataTrace[0];
  assert.ok(defaultTrace);
  return {
    result,
    state,
    trace,
    transferState,
    transferTrace,
    targetState,
    targetTrace,
    fieldState,
    fieldTrace,
    defaultState,
    defaultTrace,
    decodeRegistry: ledger,
  };
}

function assertGasBoundary(
  state: ContractState,
  trace: Awaited<ReturnType<typeof registryFixture>>['trace'],
  deletionExpected = true,
) {
  const initial = LedgerContractState.deserialize(state.serialize());
  const params = LedgerParameters.initialParameters();
  const model = params.transactionCostModel.runtimeCostModel;
  const context = () => new QueryContext(initial.data, profile.registryAddress);
  const [partition] = partitionTranscripts(
    [new PreTranscript(context(), trace.publicTranscript)],
    params,
  );
  const transcript = partition?.[0];
  assert.ok(transcript);
  const gather = transcript.program.map((operation) =>
    typeof operation === 'object' && 'popeq' in operation
      ? { popeq: { ...operation.popeq, result: null } }
      : operation,
  );
  const measured = context().query(gather, model).gasCost;
  assert.equal(measured.bytesDeleted > 0n, deletionExpected);
  assert.throws(
    () =>
      context().runTranscript(
        { ...transcript, gas: { ...transcript.gas, bytesDeleted: measured.bytesDeleted + 1n } },
        model,
      ),
    /ran out of gas budget/,
  );
  assert.doesNotThrow(() =>
    context().runTranscript({ ...transcript, gas: { ...transcript.gas, bytesDeleted: 0n } }, model),
  );
}

test('installed Midnames reader matches the pinned ledger-9-live commit', () => {
  const reader = new URL('./reader/contract/index.js', import.meta.resolve('@midnames/sdk/core'));
  // midnames/ns-sdk@f8f2edd425221b95c9158d74e7318d2fbb4f61b2/src/reader/contract/index.js
  assert.equal(
    createHash('sha256').update(readFileSync(reader)).digest('hex'),
    '38d45296d24e11dcb3270937634836242d78a8563f685a982846f465b20fa6a3',
  );
});

test('create_domain replay refuses an overclaimed deletion credit', async () => {
  const { state, trace } = await registryFixture();
  assertGasBoundary(state, trace);
});

test('transfer_domain replay refuses an overclaimed deletion credit', async () => {
  const { transferState, transferTrace } = await registryFixture();
  assertGasBoundary(transferState, transferTrace);
});

test('update_target replay refuses an overclaimed deletion credit', async () => {
  const { targetState, targetTrace } = await registryFixture();
  assertGasBoundary(targetState, targetTrace);
});

test('field updates replay only with measured deletion credit', async () => {
  const { fieldState, fieldTrace, defaultState, defaultTrace } = await registryFixture();
  assertGasBoundary(fieldState, fieldTrace, false);
  assertGasBoundary(defaultState, defaultTrace);
});

test('standalone naming calls are rebuilt before proof without deletion credit', async () => {
  const {
    state,
    trace,
    transferState,
    transferTrace,
    targetState,
    targetTrace,
    fieldState,
    fieldTrace,
    defaultState,
    defaultTrace,
  } = await registryFixture();
  const { withoutDeletionCredit } = (await import(
    new URL('../../../examples/midnames-local/deletion-credit.mjs', import.meta.url).href
  )) as {
    withoutDeletionCredit: (
      result: unknown,
      state: unknown,
      networkId: string,
      ledger: typeof ledgerV9,
      types: unknown,
      address: string,
    ) => ledgerV9.UnprovenTransaction;
  };
  for (const [circuit, startingState, proof] of [
    ['create_domain', state, trace],
    ['transfer_domain', transferState, transferTrace],
    ['update_target', targetState, targetTrace],
    ['add_domain_field', fieldState, fieldTrace],
    ['update_domain_default_field', defaultState, defaultTrace],
  ] as const) {
    const ledgerState = LedgerContractState.deserialize(startingState.serialize());
    const operation = ledgerState.operation(circuit);
    assert.ok(operation);
    const [partition] = partitionTranscripts(
      [
        new PreTranscript(
          new QueryContext(ledgerState.data, profile.registryAddress),
          proof.publicTranscript,
        ),
      ],
      LedgerParameters.initialParameters(),
    );
    const transcript = partition?.[0];
    assert.ok(transcript);
    for (const segment of ['guaranteed', 'fallible'] as const) {
      const pair =
        segment === 'guaranteed'
          ? ([transcript, undefined] as const)
          : ([undefined, transcript] as const);
      const originalCall = new ledgerV9.ContractCallPrototype(
        profile.registryAddress,
        circuit,
        operation,
        pair[0],
        pair[1],
        proof.privateTranscriptOutputs,
        proof.input,
        proof.output,
        ledgerV9.communicationCommitmentRandomness(),
        'fixture',
      );
      const original = ledgerV9.Transaction.fromPartsRandomized(
        'undeployed',
        undefined,
        undefined,
        ledgerV9.Intent.new(new Date(Date.now() + 3_600_000)).addCall(originalCall),
      );
      const adjusted = withoutDeletionCredit(
        {
          private: { unprovenTx: original },
          calls: [
            {
              contractAddress: profile.registryAddress,
              circuitId: circuit,
              public: { partitionedTranscript: pair },
              private: {
                privateTranscriptOutputs: proof.privateTranscriptOutputs,
                input: proof.input,
                output: proof.output,
              },
            },
          ],
        },
        startingState,
        'undeployed',
        ledgerV9,
        { hashVerifierKey: () => 'fixture', encodeContractKeyLocation: () => 'fixture' },
        profile.registryAddress,
      );
      const decoded = ledgerV9.Transaction.deserialize(
        'signature',
        'pre-proof',
        'pre-binding',
        adjusted.serialize(),
      );
      const [call] = [...(decoded.intents?.values() ?? [])].flatMap((intent) => intent.actions);
      assert.ok(call instanceof ledgerV9.ContractCall);
      const adjustedTranscript =
        segment === 'guaranteed' ? call.guaranteedTranscript : call.fallibleTranscript;
      assert.ok(adjustedTranscript);
      assert.equal(adjustedTranscript.gas.bytesDeleted, 0n);
      assert.deepEqual(adjustedTranscript.program, transcript.program);
      assert.deepEqual(adjustedTranscript.effects, transcript.effects);
    }
  }
});

test('installed Midnames v2.1 reads its generated registry over the Ledger 9 indexer wire format', async (t) => {
  const { result, state, decodeRegistry } = await registryFixture();
  let registryState = Buffer.from(result.serialize()).toString('hex');
  const ledgerParameters = Buffer.from(LedgerParameters.initialParameters().serialize()).toString(
    'hex',
  );
  let queryCount = 0;
  const server = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      body += chunk;
    });
    request.on('end', () => {
      queryCount++;
      const { variables } = JSON.parse(body);
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          data: {
            block: { protocolVersion: 2001000, ledgerParameters },
            contract:
              variables.address === profile.registryAddress ? { state: registryState } : null,
          },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const indexer = createMidnamesIndexer(
    'undeployed',
    `http://127.0.0.1:${address.port}/api/v4/graphql`,
    `ws://127.0.0.1:${address.port}/api/v4/graphql/ws`,
  );
  const reads = createMidnamesLedgerReads(indexer, 'undeployed', 'acc-s3r1.1');
  const standalone = createMidnamesLedgerReads(
    indexer,
    'undeployed',
    'acc-s3r1.1',
    'standalone-0.35',
  );
  const registry = decodeRegistry(result.data);
  const label = new Uint8Array(32).fill(255);
  label.set(new TextEncoder().encode('alice'));
  const id = registry.name_to_id.lookup({ domain: label, parent_id: registry.ROOT_ZONE_ID });
  assert.equal(registry.id_to_data.lookup(id).default_field.value, 'profile');
  assert.equal(registry.domain_fields.lookup(id).lookup('profile'), defaultFieldAddress);
  assert.deepEqual(await reads.readTarget('alice.night', profile), {
    kind: 'contract',
    address: target,
  });
  assert.equal(queryCount, 1);
  const ownerTag = Buffer.alloc(32);
  ownerTag.write('midnight.domains');
  const expectedOwner = createHash('sha256').update(ownerTag).update(claimSecret).digest('hex');
  assert.deepEqual(await reads.readClaim('alice.night', profile), {
    ownerCommitment: expectedOwner,
    target: { kind: 'contract', address: target },
  });
  assert.equal(queryCount, 2);
  const operation = createMidnamesNameService(profile, {
    readTarget: reads.readTarget,
    isSupportedAccount: async (address) => address === target,
  });
  const contractCall = await resolvePassportContractCallName(operation, {
    name: 'alice.night',
    networkId: 'undeployed',
  });
  assert.equal(contractCall?.accountAddress, target);
  assert.notEqual(contractCall?.accountAddress, defaultFieldAddress);
  assert.equal(contractCall?.addressClass, 'contract');
  assert.equal(contractCall?.resolvedOperation, 'contract-call');
  await assert.rejects(standalone.readTarget('alice.night', profile), { code: 'InvalidRecord' });
  assert.equal(await reads.readTarget('missing.night', profile), undefined);
  assert.equal(await reads.readClaim('missing.night', profile), undefined);
  assert.equal(await reads.hasDomain('alice.night', profile), true);
  assert.equal(await reads.hasDomain('missing.night', profile), false);
  await assert.rejects(standalone.hasDomain('missing.night', profile), { code: 'InvalidRecord' });
  await assert.rejects(reads.hasDomain('missing.night', { ...profile, networkId: 'preview' }), {
    code: 'InvalidQuery',
  });
  assert.equal(await reads.isSupportedAccount(target, 'undeployed'), false);
  assert.equal(await reads.readSupportedNightBalance(target, 'undeployed'), undefined);
  assert.equal(await reads.readSupportedNightBalance(target, 'other-network'), undefined);
  const blockHash = 'aa'.repeat(32);
  const offsets: Array<{ address: string; offset: unknown }> = [];
  let blockReads = 0;
  let accountObserved = false;
  const pinnedProvider = {
    async queryBlock() {
      blockReads++;
      return { hash: blockHash, height: 100 };
    },
    async queryContractState(address: string, offset: unknown) {
      offsets.push({ address, offset });
      return address === profile.registryAddress
        ? { contractState: { deserialize: () => result, serialize: () => result.serialize() } }
        : address === target && accountObserved
          ? {
              contractState: {
                deserialize: () => {
                  throw new Error('not an ACC');
                },
                serialize: () => Uint8Array.of(1, 2, 3),
              },
            }
          : null;
    },
  } as unknown as Parameters<typeof createMidnamesLedgerReads>[0];
  const blocked = createMidnamesLedgerReads(
    pinnedProvider,
    'undeployed',
    'acc-s3r1.1',
    undefined,
    undefined,
    async (block) => {
      assert.deepEqual(block, { hash: blockHash, height: 100 });
      throw new Error('node finality unavailable');
    },
  );
  await assert.rejects(
    blocked.readSupportedTarget('alice.night', profile),
    /node finality unavailable/,
  );
  await assert.rejects(
    blocked.readClaimAt('alice.night', profile, { hash: blockHash, height: 100 }),
    /node finality unavailable/,
  );
  await assert.rejects(
    blocked.isSupportedAccountAt(target, 'undeployed', { hash: blockHash, height: 100 }),
    /node finality unavailable/,
  );
  await assert.rejects(
    blocked.readSupportedAccountBindingAt(target, 'undeployed', { hash: blockHash, height: 100 }),
    /node finality unavailable/,
  );
  await assert.rejects(
    blocked.readSupportedNightBalanceAt(target, 'undeployed', { hash: blockHash, height: 100 }),
    /node finality unavailable/,
  );
  assert.deepEqual(offsets, [], 'Do not read registry or ACC bytes before the node block check.');
  const atomic = createMidnamesLedgerReads(pinnedProvider, 'undeployed', 'acc-s3r1.1');
  assert.deepEqual(await atomic.readFinalizedBlock(), { hash: blockHash, height: 100 });
  const selectedReads = blockReads;
  assert.deepEqual(
    await atomic.readClaimAt('alice.night', profile, { hash: blockHash, height: 100 }),
    {
      ownerCommitment: expectedOwner,
      target: { kind: 'contract', address: target },
    },
  );
  assert.equal(
    await atomic.readClaimAt('missing.night', profile, { hash: blockHash, height: 100 }),
    undefined,
  );
  assert.equal(
    await atomic.isSupportedAccountAt(target, 'undeployed', { hash: blockHash, height: 100 }),
    false,
  );
  assert.deepEqual(offsets, [
    { address: profile.registryAddress, offset: { type: 'blockHash', blockHash } },
    { address: profile.registryAddress, offset: { type: 'blockHash', blockHash } },
    { address: target, offset: { type: 'blockHash', blockHash } },
  ]);
  offsets.length = 0;
  await assert.rejects(
    atomic.readSupportedTargetAt('alice.night', profile, { hash: blockHash, height: 100 }),
    { code: 'InvalidRecord' },
  );
  assert.equal(blockReads, selectedReads, 'A shared selected block must not be silently replaced.');
  assert.deepEqual(offsets, [
    { address: profile.registryAddress, offset: { type: 'blockHash', blockHash } },
    { address: target, offset: { type: 'blockHash', blockHash } },
  ]);
  offsets.length = 0;
  const checked: string[] = [];
  const authenticated = createMidnamesLedgerReads(
    pinnedProvider,
    'undeployed',
    'acc-s3r1.1',
    undefined,
    undefined,
    async () => {},
    async (address, selected, bytes) => {
      assert.deepEqual(selected, { hash: blockHash, height: 100 });
      checked.push(address);
      assert.deepEqual(bytes, address === target ? Uint8Array.of(1, 2, 3) : result.serialize());
    },
  );
  accountObserved = true;
  await assert.rejects(authenticated.readSupportedTarget('alice.night', profile), {
    code: 'InvalidRecord',
  });
  assert.deepEqual(checked, [profile.registryAddress, target]);
  checked.length = 0;
  offsets.length = 0;
  assert.equal(
    await authenticated.readSupportedAccountBindingAt(target, 'undeployed', {
      hash: blockHash,
      height: 100,
    }),
    undefined,
  );
  assert.equal(
    await authenticated.readSupportedNightBalanceAt(target, 'undeployed', {
      hash: blockHash,
      height: 100,
    }),
    undefined,
  );
  assert.deepEqual(checked, [target, target]);
  assert.deepEqual(offsets, [
    { address: target, offset: { type: 'blockHash', blockHash } },
    { address: target, offset: { type: 'blockHash', blockHash } },
  ]);
  checked.length = 0;
  offsets.length = 0;
  const rejected = createMidnamesLedgerReads(
    pinnedProvider,
    'undeployed',
    'acc-s3r1.1',
    undefined,
    undefined,
    async () => {},
    async (address) => {
      checked.push(address);
      throw new PassportNameError('Unavailable');
    },
  );
  await assert.rejects(rejected.readSupportedTarget('alice.night', profile), {
    code: 'Unavailable',
  });
  assert.deepEqual(checked, [profile.registryAddress]);
  assert.deepEqual(offsets, [
    { address: profile.registryAddress, offset: { type: 'blockHash', blockHash } },
  ]);
  checked.length = 0;
  offsets.length = 0;
  const rejectedAccount = createMidnamesLedgerReads(
    pinnedProvider,
    'undeployed',
    'acc-s3r1.1',
    undefined,
    undefined,
    async () => {},
    async (address) => {
      checked.push(address);
      if (address === target) throw new PassportNameError('Unavailable');
    },
  );
  await assert.rejects(rejectedAccount.readSupportedTarget('alice.night', profile), {
    code: 'Unavailable',
  });
  assert.deepEqual(checked, [profile.registryAddress, target]);
  checked.length = 0;
  await assert.rejects(
    rejectedAccount.readSupportedNightBalanceAt(target, 'undeployed', {
      hash: blockHash,
      height: 100,
    }),
    { code: 'Unavailable' },
  );
  assert.deepEqual(checked, [target]);
  accountObserved = false;
  offsets.length = 0;
  await assert.rejects(
    atomic.readClaimAt('alice.night', profile, { hash: '0x' + blockHash, height: 100 }),
    { code: 'Unavailable' },
  );
  await assert.rejects(
    atomic.isSupportedAccountAt(target, 'undeployed', { hash: '0x' + blockHash, height: 100 }),
    { code: 'Unavailable' },
  );
  await assert.rejects(
    atomic.readSupportedTargetAt('alice.night', profile, { hash: '0x' + blockHash, height: 100 }),
    { code: 'Unavailable' },
  );
  assert.deepEqual(offsets, [], 'Malformed shared block must refuse before contract reads.');
  await assert.rejects(atomic.readSupportedTarget('alice.night', profile), {
    code: 'InvalidRecord',
  });
  assert.deepEqual(offsets, [
    { address: profile.registryAddress, offset: { type: 'blockHash', blockHash } },
    { address: target, offset: { type: 'blockHash', blockHash } },
  ]);
  // Keep the name-to-ID index but remove its record map.
  const malformed = ContractState.deserialize(result.serialize());
  const slots = malformed.data.state.asArray();
  assert.ok(slots && slots[4]?.asMap());
  slots[4] = StateValue.newMap(new StateMap());
  malformed.data = new ChargedState(
    slots.reduce((value, slot) => value.arrayPush(slot), StateValue.newArray()),
  );
  registryState = Buffer.from(malformed.serialize()).toString('hex');
  await assert.rejects(reads.hasDomain('alice.night', profile), { code: 'InvalidRecord' });
  registryState = Buffer.from(state.serialize()).toString('hex');
  await assert.rejects(reads.readTarget('alice.night', profile), { code: 'InvalidRecord' });
  await assert.rejects(reads.readClaim('alice.night', profile), { code: 'InvalidRecord' });
  await assert.rejects(reads.hasDomain('missing.night', profile), { code: 'InvalidRecord' });
});

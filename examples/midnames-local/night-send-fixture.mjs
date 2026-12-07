import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { proveUnboundNightDeposit } from '../../packages/adapter-midnight-js/src/night-deposit.ts';
import { pinnedVerifierRoster } from '../../packages/contract/dist/index.js';
import {
  NightPaymentDeclined,
  NightSendPreflightError,
  sendNightByName,
} from '../../apps/passport-dapp/src/midnames/night-send.ts';
import { createMidnamesNameService } from '../../apps/passport-dapp/src/midnames/resolver.ts';
import {
  assertExactNightBridgeSpend,
  exactNightBridgeOutput,
  hasExactNightBridgeCoin,
} from '../../apps/passport-dapp/src/midnames/night-bridge-output.ts';
import { readFinalizedNightObservation } from '../../apps/passport-dapp/src/midnames/night-finality.ts';
import { captureNightDepositAnchor } from '../../apps/passport-dapp/src/midnames/night-send-anchor.ts';
import { scanGuaranteedNightDeposit } from '../../apps/passport-dapp/src/midnames/night-terminal-scan.ts';
import {
  observedNightDepositIntent,
  observedNightDepositIntentRaw,
} from '../../apps/passport-dapp/src/midnames/night-deposit-observation.ts';
import { readHostConfirmation } from '../../apps/passport-service/src/host-confirmation.ts';
import { prepareLocalnetNight } from '../../apps/passport-funding-service/src/night-preparation.ts';
import { assertIndependentResources } from './night-stale-resources.mjs';

import { createOnce } from './create-once.mts';
import { withMeasuredDeletionCredit } from './deletion-credit.mjs';
import { interactiveReviewRequested, reviewInTerminal } from './terminal-review.mjs';

function openJournal(directory) {
  const read = (name) => {
    const path = join(directory, name + '.json');
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
  };
  const write = (name, value) => createOnce(join(directory, name + '.json'), JSON.stringify(value));
  return {
    readIntent: async () => read('intent'),
    createIntent: async (intent) => write('intent', intent),
    readLeg: async (leg) => read(leg),
    fenceLeg: async (leg, original) => write(leg, original),
  };
}

async function withPinnedArtifacts(assets, bindingId, run) {
  const prefix = `/v1/zk/${bindingId}/`;
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    const file = path.startsWith(prefix) ? path.slice(prefix.length) : '';
    if (
      request.method !== 'GET' ||
      !/^(?:compiler\/contract-manifest\.json|(?:zkir|keys)\/[a-z][a-z0-9_]*\.(?:zkir|bzkir|prover|verifier))$/.test(
        file,
      )
    ) {
      response.writeHead(404).end();
      return;
    }
    try {
      const bytes = readFileSync(join(assets, file));
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      response.end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    return await run(`http://127.0.0.1:${address.port}${prefix.slice(0, -1)}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

async function until(read, timeout = 120_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (value) return value;
    await delay(1_000);
  }
  return undefined;
}

async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4_000),
  });
  if (!response.ok) throw Error('Isolated finality endpoint unavailable');
  return response.json();
}

async function canonicalReceipt(original, ledger, versionOfRecord) {
  const indexerUrl = process.env.MN_INDEXER_URL;
  const first = await readHostConfirmation(original, { indexerUrl, ledger, versionOfRecord });
  if (!first?.succeeded || first.txHash !== original.hash) return undefined;
  const { data, errors } = await post(indexerUrl, {
    query:
      'query($offset:TransactionOffset!){transactions(offset:$offset){hash block{hash height} contractActions{address}}}',
    variables: { offset: { hash: first.txHash } },
  });
  if (errors || data?.transactions?.length !== 1) return undefined;
  const [row] = data.transactions;
  assert.equal(row.hash, original.hash);
  assert.equal(row.block.height, first.blockHeight);
  const rpc = async (method, params = []) =>
    (await post(process.env.MN_NODE_URL, { jsonrpc: '2.0', id: 1, method, params })).result;
  const finalizedHash = await rpc('chain_getFinalizedHead');
  if (!finalizedHash) return undefined;
  const header = await rpc('chain_getHeader', [finalizedHash]);
  if (!header || BigInt(header.number) < BigInt(row.block.height)) return undefined;
  if ((await rpc('chain_getBlockHash', [row.block.height])) !== '0x' + row.block.hash)
    return undefined;
  return {
    ...first,
    blockHash: row.block.hash,
    actions: row.contractActions.map((a) => a.address),
  };
}

export async function qualifyNightSend({
  output,
  get,
  walletModule,
  wallet,
  providers,
  accountCompiled,
  contracts,
  ledger,
  binding,
  reads,
  recipientReads = reads,
  recipientBinding,
  recipientAssets,
  recipientProviders,
  mixedRecipient = false,
  source,
  device,
  jubjubChallenges,
  registryAddress,
  target,
  recipientName = 'alice.night',
  repointTarget,
  repointName,
  defaultField,
  priorSplitId,
  ref,
  probeKeyDirectory,
  verifyHybridSource,
  candidateAssets,
  candidateManifestSha256,
  staleDepositProbe = false,
  terminalRecovery = false,
  probeRosterNegative,
  step,
}) {
  assert.ok(!staleDepositProbe || (candidateAssets && !mixedRecipient));
  assert.ok(!terminalRecovery || staleDepositProbe);
  const [{ versionOfRecord }, rx, types] = await Promise.all([
    get('@midnight-ntwrk/midnight-js-protocol'),
    get('rxjs'),
    get('@midnight-ntwrk/midnight-js-types'),
  ]);
  const directory = join(output, 'night-send');
  mkdirSync(directory, { mode: 0o700 });
  const networkId = 'undeployed';
  const names = createMidnamesNameService(
    { networkId, namespace: 'night', registryAddress },
    recipientReads,
  );
  const color = new Uint8Array(32);
  const bridgeBytes = walletModule.userAddressBytes(wallet);
  const bridge = Buffer.from(bridgeBytes).toString('hex');
  const encodedBridge = wallet.unshieldedKeystore.getBech32Address().asString();
  const fund = 10n,
    amount = 4n;
  const state = async (address) =>
    binding.ledger((await providers.publicDataProvider.queryContractState(address)).data);
  const balance = async (address) => {
    const { unshielded_balances: holdings } = await state(address);
    return holdings.member(color) ? holdings.lookup(color) : 0n;
  };
  class AlternateKeyProofReturned extends Error {}
  const probeWithdrawal = async (unprovenTx, address) => {
    const [zk, proof, types] = await Promise.all([
      get('@midnight-ntwrk/midnight-js-node-zk-config-provider'),
      get('@midnight-ntwrk/midnight-js-http-client-proof-provider'),
      get('@midnight-ntwrk/midnight-js-types'),
    ]);
    const ordinaryRegistry = await zk.nodeZkConfigRegistry(join(ref, 'contracts/managed'));
    const alternateRegistry = await zk.nodeZkConfigRegistry(join(ref, 'contracts/managed'));
    const ordinary = proof.httpClientProvingProvider(
      process.env.MN_PROOF_SERVER_URL,
      ordinaryRegistry,
    );
    const oldResolve = alternateRegistry.resolveKeyLocation.bind(alternateRegistry);
    const alternateKeys = {
      proverKey: new Uint8Array(
        readFileSync(join(probeKeyDirectory, 'withdraw_unshielded_with_jubjub.prover')),
      ),
      verifierKey: new Uint8Array(
        readFileSync(join(probeKeyDirectory, 'withdraw_unshielded_with_jubjub.verifier')),
      ),
    };
    alternateRegistry.resolveKeyLocation = async (location) => {
      const resolved = await oldResolve(location);
      const parsed = types.parseContractKeyLocation(location);
      return parsed?.circuitId === 'withdraw_unshielded_with_jubjub' &&
        parsed.contractAddress === address
        ? { ...resolved, ...alternateKeys }
        : resolved;
    };
    const alternate = proof.httpClientProvingProvider(
      process.env.MN_PROOF_SERVER_URL,
      alternateRegistry,
    );
    let targetProofReturned = false;
    let oldKeyRefused = false;
    const proving = {
      check: (...args) => ordinary.check(...args),
      lookupKey: (...args) => ordinary.lookupKey(...args),
      async prove(...args) {
        const parsed = types.parseContractKeyLocation(args[1]);
        if (
          parsed?.circuitId === 'withdraw_unshielded_with_jubjub' &&
          parsed.contractAddress === address
        ) {
          const preimage = Uint8Array.from(args[0]);
          const proofArgs = () => [Uint8Array.from(preimage), args[1], args[2]];
          try {
            await ordinary.prove(...proofArgs());
          } catch (error) {
            assert.match(String(error), /code="400"/);
            oldKeyRefused = true;
          }
          assert.ok(oldKeyRefused, 'The old-key control unexpectedly returned a proof');
          // Both requests use the same serialized preimage, key location and
          // binding input. The next call changes only the key pair.
          const result = await alternate.prove(...proofArgs());
          assert.ok(result.length > 0, 'Stable prover returned an empty proof');
          targetProofReturned = true;
          throw new AlternateKeyProofReturned('Diagnostic proof returned; do not submit');
        }
        return ordinary.prove(...args);
      },
    };
    try {
      await unprovenTx.prove(proving, ledger.CostModel.initialCostModel());
    } catch (error) {
      // The ledger wraps callback errors. Only a returned proof from the exact
      // withdrawal can turn the diagnostic stop into a passing observation.
      if (oldKeyRefused && targetProofReturned)
        throw new AlternateKeyProofReturned('Same-witness old-key refusal and new-key response');
      throw error;
    }
    throw new Error('The diagnostic withdrawal proof was not requested');
  };
  const makeCall = async (address, circuitId, args, selected = {}) => {
    const callProviders = selected.providers ?? providers;
    const callCompiled = selected.compiled ?? accountCompiled;
    const { privateStateProvider, ...publicProviders } = callProviders;
    const captured = { snapshot: undefined };
    const pinned = new Proxy(publicProviders.publicDataProvider, {
      get(provider, property) {
        if (property === 'queryZSwapAndContractState')
          return async (...query) => {
            const snapshot = await provider.queryZSwapAndContractState(...query);
            if (query[0] === address) captured.snapshot = snapshot;
            return snapshot;
          };
        const value = Reflect.get(provider, property, provider);
        return typeof value === 'function' ? value.bind(provider) : value;
      },
    });
    const call = await contracts.createUnprovenCallTx(
      { ...publicProviders, publicDataProvider: pinned },
      {
        compiledContract: callCompiled,
        contractAddress: address,
        circuitId,
        args,
      },
    );
    let unprovenTx = call.private.unprovenTx;
    if (circuitId === 'deposit_unshielded') {
      assert.ok(captured.snapshot, 'NIGHT funding must use the executed chain snapshot');
      unprovenTx = withMeasuredDeletionCredit(
        call,
        captured.snapshot[1],
        captured.snapshot[2],
        networkId,
        ledger,
        types,
        address,
      );
    }
    if (probeKeyDirectory && circuitId === 'withdraw_unshielded_with_jubjub')
      await probeWithdrawal(unprovenTx, address);
    const proven = await callProviders.proofProvider.proveTx({ version: 'v9', tx: unprovenTx });
    assert.equal(proven.version, 'v9');
    const balanced = await callProviders.walletProvider.balanceTx(proven);
    assert.equal(balanced.version, 'v9');
    return balanced;
  };
  const request = {
    requestId: randomUUID(),
    name: recipientName,
    networkId,
    source,
    bridge,
    asset: 'NIGHT',
    amount: String(amount),
  };
  step(priorSplitId ? 'observe-original-funding-night' : 'split-exact-funding-night');
  const splitId =
    priorSplitId ??
    (await prepareLocalnetNight(
      wallet.wallet,
      bridgeBytes,
      (bytes) => wallet.unshieldedKeystore.signDataAsync(bytes),
      color,
      fund,
    ));
  createOnce(join(directory, 'funding-split-id.json'), JSON.stringify(splitId));
  // Wallet state can temporarily report unsynced while it catches the next block.
  // For funding and deposit we require the exact coin, then verify the input on
  // the finalized, balanced transaction before broadcasting.
  const availableNight = async () => {
    const view = await rx
      .firstValueFrom(wallet.wallet.state().pipe(rx.timeout(5_000)))
      .catch(() => undefined);
    return view?.unshielded.availableCoins ?? [];
  };
  assert.ok(
    await until(async () => (await availableNight()).some(({ utxo }) => utxo.value === fund)),
    'Exact setup funding output is unavailable in the wallet',
  );
  step('fund-source-acc-night');
  const funding = await makeCall(source, 'deposit_unshielded', [color, fund]);
  await providers.midnightProvider.submitTx(funding);
  assert.ok(await until(() => balance(source).then((value) => value === fund)));
  assert.equal(await balance(target), 0n);

  let approvals = 0,
    signatures = 0;
  const sent = { withdraw: 0, deposit: 0 };
  const finals = new Map();
  let staleCompeting;
  let staleSubmit;
  let staleFailure;
  let staleAnchor;
  let staleBalanced;
  const browserReviewRequested = process.env.PASSPORT_MIDNAMES_BROWSER_REVIEW === '1';
  const manualBrowserReview = process.env.PASSPORT_MIDNAMES_BROWSER_MANUAL === '1';
  const browserDecline = process.env.PASSPORT_MIDNAMES_BROWSER_DECISION === 'decline';
  const browserRepoint = process.env.PASSPORT_MIDNAMES_BROWSER_REPOINT === '1';
  assert.ok(!browserDecline || (browserReviewRequested && !manualBrowserReview));
  assert.ok(!browserRepoint || (browserReviewRequested && !manualBrowserReview && !browserDecline));
  assert.equal(!!repointName, browserRepoint);
  let browserReview;
  const prepareBalancedDeposit = async (value) => {
    const recipient = mixedRecipient
      ? {
          assets: recipientAssets,
          binding: recipientBinding,
          providers: recipientProviders,
          bindingId: 'acc-s3r1.1',
          manifestSha256: '77fb9c17b0d59047456c43115d9a58f5cb99a226ee73b6b974fd724930c3153f',
        }
      : candidateAssets
        ? {
            assets: candidateAssets,
            binding,
            providers,
            bindingId: 'acc-s3r1.1-zkir036',
            manifestSha256: candidateManifestSha256,
          }
        : undefined;
    const balanced = recipient
      ? await withPinnedArtifacts(recipient.assets, recipient.bindingId, async (artefactUrl) => {
          const proven = await proveUnboundNightDeposit({
            network: {
              networkId,
              bindingId: recipient.bindingId,
              manifestSha256: recipient.manifestSha256,
              nodeUrl: process.env.MN_NODE_URL + '/',
              indexerUrl: process.env.MN_INDEXER_URL,
              indexerWsUrl: process.env.MN_INDEXER_WS_URL,
              artefactUrl,
            },
            binding: recipient.binding,
            recipientVerifierRoster: pinnedVerifierRoster(recipient.bindingId),
            target,
            amount: value,
            walletKeys: {
              coinPublicKey: recipient.providers.walletProvider.getCoinPublicKey(),
              encryptionPublicKey: recipient.providers.walletProvider.getEncryptionPublicKey(),
            },
            prover: {
              async proveTx(bytes) {
                const tx = ledger.Transaction.deserialize(
                  'signature',
                  'pre-proof',
                  'pre-binding',
                  bytes,
                );
                const result = await recipient.providers.proofProvider.proveTx({
                  version: 'v9',
                  tx,
                });
                assert.equal(result.version, 'v9');
                return { tx: result.tx.serialize() };
              },
            },
            provisionalLocal: true,
          });
          const result = await recipient.providers.walletProvider.balanceTx({
            version: 'v9',
            tx: ledger.Transaction.deserialize('signature', 'proof', 'pre-binding', proven),
          });
          assert.equal(result.version, 'v9');
          return result;
        })
      : await makeCall(target, 'deposit_unshielded', [color, value]);
    return balanced;
  };
  const openPorts = (beforeDeposit) => ({
    names,
    journal: openJournal(directory),
    isSupportedRecipient: (address, network) => recipientReads.isSupportedAccount(address, network),
    async readSourceBalance(address) {
      if (verifyHybridSource && address === source) {
        await verifyHybridSource();
        return balance(address);
      }
      return (await reads.isSupportedAccount(address, networkId)) ? balance(address) : undefined;
    },
    async review(intent) {
      assert.equal(intent.target, target);
      assert.notEqual(intent.target, defaultField.value);
      if (browserReviewRequested) {
        assert.equal(signatures, 0);
        assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
        assert.equal(await openJournal(directory).readIntent(), undefined);
        const { reviewNamedNightSendInBrowser } = await import('./browser-value-review.mjs');
        browserReview = await reviewNamedNightSendInBrowser(
          intent,
          registryAddress,
          join(directory, 'browser-review.png'),
          manualBrowserReview ? undefined : browserDecline ? 'decline' : 'approve',
        );
        assert.equal(signatures, 0);
        assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
        createOnce(
          join(directory, 'browser-review.json'),
          JSON.stringify({
            intent,
            registryAddress,
            decision: browserReview,
            signaturesBefore: signatures,
            dispatchesBefore: sent,
          }),
        );
        if (browserReview.approved) {
          approvals++;
          if (browserRepoint) await repointName();
        }
        return browserReview.approved;
      }
      if (interactiveReviewRequested()) {
        const approved = await reviewInTerminal(intent, intent.target);
        if (approved) approvals++;
        return approved;
      }
      console.log('Synthetic owner approval', JSON.stringify(intent));
      approvals++;
      return true;
    },
    async prepareWithdrawal(intent) {
      const current = await state(source);
      const contractAddress = new Uint8Array(Buffer.from(source, 'hex'));
      assert.ok(current.devices.member(device.entryAt(contractAddress, current.device_epoch, 0n)));
      signatures++;
      const auth = device.sign(
        jubjubChallenges.withdrawUnshielded(
          { contractAddress, authNonce: current.auth_nonce },
          device.pk,
          color,
          BigInt(intent.amount),
          bridgeBytes,
        ),
        0n,
      );
      const balanced = await makeCall(source, intent.operations[0], [
        color,
        BigInt(intent.amount),
        { bytes: bridgeBytes },
        auth.pk,
        auth.use_counter,
        auth.sig_r,
        auth.sig_s,
        auth.grind_nonce,
      ]);
      return prepared('withdraw', balanced);
    },
    async prepareDeposit(intent, withdrawal) {
      beforeDeposit();
      const original = ledger.Transaction.deserialize(
        'signature',
        'proof',
        'binding',
        readFileSync(join(directory, 'withdraw-' + withdrawal.hash + '.private.bin')),
      );
      const expected = exactNightBridgeOutput(intent, withdrawal, original);
      assert.ok(
        await until(async () =>
          hasExactNightBridgeCoin(await availableNight(), expected, encodedBridge),
        ),
      );
      if (terminalRecovery) {
        staleAnchor = await captureNightDepositAnchor(process.env.MN_NODE_URL + '/');
        createOnce(join(directory, 'stale-pre-submit-anchor.json'), JSON.stringify(staleAnchor));
      }
      const balanced = await prepareBalancedDeposit(BigInt(intent.amount));
      assertExactNightBridgeSpend(balanced.tx, expected, ledger.addressFromKey);
      return prepared('deposit', balanced);
    },
    async finalized(original) {
      const confirmed = await until(() =>
        canonicalReceipt(original, ledger, versionOfRecord).catch(() => undefined),
      );
      if (confirmed) finals.set(original.hash, confirmed);
      return !!confirmed;
    },
  });
  function prepared(leg, balanced) {
    if (terminalRecovery && leg === 'deposit') staleBalanced = balanced;
    const raw = balanced.tx.serialize();
    const original = {
      hash: balanced.tx.transactionHash(),
      identifiers: balanced.tx.identifiers(),
    };
    createOnce(join(directory, leg + '-' + original.hash + '.private.bin'), raw);
    return {
      original,
      async dispatch() {
        if (staleDepositProbe && leg === 'deposit') {
          let stage = 'original-shape';
          try {
            assert.equal(staleCompeting, undefined, 'Only one stale-state mutation is allowed.');
            observedNightDepositIntentRaw(balanced.tx.serialize(), target);
            stage = 'competing-funding';
            const competingSplitId = await prepareLocalnetNight(
              wallet.wallet,
              bridgeBytes,
              (bytes) => wallet.unshieldedKeystore.signDataAsync(bytes),
              color,
              1n,
            );
            createOnce(
              join(directory, 'stale-competing-split-id.json'),
              JSON.stringify(competingSplitId),
            );
            assert.ok(
              await until(async () =>
                (await availableNight()).some(({ utxo }) => utxo.value === 1n),
              ),
              'The independent exact-value NIGHT coin is unavailable.',
            );
            stage = 'competing-preparation';
            const competing = await prepareBalancedDeposit(1n);
            stage = 'resource-check';
            // Both deposits use the pinned call builder and distinct exact coins.
            const pinnedCompeting = ledger.Transaction.deserialize(
              'signature',
              'proof',
              'binding',
              competing.tx.serialize(),
            );
            observedNightDepositIntentRaw(competing.tx.serialize(), target);
            assertIndependentResources(balanced.tx, pinnedCompeting);
            const competingOriginal = {
              hash: competing.tx.transactionHash(),
              identifiers: competing.tx.identifiers(),
            };
            stage = 'durable-original';
            createOnce(
              join(directory, 'stale-competing-' + competingOriginal.hash + '.private.bin'),
              competing.tx.serialize(),
            );
            createOnce(
              join(directory, 'stale-competing-attempt.json'),
              JSON.stringify(competingOriginal),
            );
            stage = 'competing-submit';
            await providers.midnightProvider.submitTx(competing);
            stage = 'competing-finality';
            assert.ok(await until(() => balance(target).then((value) => value === 1n)));
            const finalized = await until(() =>
              canonicalReceipt(competingOriginal, ledger, versionOfRecord).catch(() => undefined),
            );
            assert.ok(finalized, 'The competing ACC state change did not finalize.');
            staleCompeting = {
              ...competingOriginal,
              blockHash: finalized.blockHash,
              blockHeight: finalized.blockHeight,
            };
            createOnce(join(directory, 'stale-competing.json'), JSON.stringify(staleCompeting));
          } catch (error) {
            staleFailure = { stage, error: String(error) };
            createOnce(
              join(directory, 'stale-dispatch-failure.json'),
              JSON.stringify(staleFailure),
            );
            throw error;
          }
        }
        sent[leg]++;
        if (!staleDepositProbe || leg !== 'deposit') {
          await providers.midnightProvider.submitTx(balanced);
          return;
        }
        const timer = new AbortController();
        try {
          await Promise.race([
            providers.midnightProvider.submitTx(balanced),
            delay(60_000, undefined, { signal: timer.signal }).then(() => {
              throw new Error('The original deposit submission wait timed out.');
            }),
          ]);
          staleSubmit = 'returned';
        } catch (error) {
          staleSubmit = error instanceof Error ? error.message.slice(0, 200) : String(error);
          throw error;
        } finally {
          timer.abort();
        }
      },
    };
  }
  if (candidateAssets) {
    step('probe-pre-owner-night-refusals');
    const cases = [
      {
        request: { ...request, requestId: randomUUID(), asset: 'shielded' },
        code: 'NightUnsupportedRoute',
      },
      {
        request: { ...request, requestId: randomUUID(), amount: String(fund + 1n) },
        code: 'NightInsufficientBalance',
      },
    ];
    for (const { request: refused, code } of cases) {
      await assert.rejects(
        () =>
          sendNightByName(
            refused,
            openPorts(() => assert.fail('A refused route reached deposit preparation.')),
          ),
        (error) => error instanceof NightSendPreflightError && error.code === code,
      );
      assert.equal(approvals, 0);
      assert.equal(signatures, 0);
      assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
      assert.equal(await openJournal(directory).readIntent(), undefined);
      assert.equal(await openJournal(directory).readLeg('withdraw'), undefined);
      assert.equal(await openJournal(directory).readLeg('deposit'), undefined);
      assert.deepEqual(
        { source: String(await balance(source)), target: String(await balance(target)) },
        { source: String(fund), target: '0' },
      );
    }
    createOnce(
      join(directory, 'pre-owner-refusals.json'),
      JSON.stringify({
        cases: cases.map(({ request: refused, code }) => ({
          asset: refused.asset,
          amount: refused.amount,
          code,
        })),
        approvals,
        signatures,
        sent,
        journalEmpty: true,
        balances: { source: String(fund), target: '0' },
      }),
    );
    step('verified-pre-owner-night-refusals');
  }
  let rosterRefusal;
  if (probeRosterNegative) {
    assert.ok(candidateAssets);
    step('probe-native-recipient-roster-refusal');
    rosterRefusal = await probeRosterNegative(async (wrongRosterTarget) => {
      assert.equal(await reads.isSupportedAccount(wrongRosterTarget, networkId), false);
      assert.equal(
        (
          await reads.readClaim(recipientName, {
            networkId,
            namespace: 'night',
            registryAddress,
          })
        )?.target.address,
        wrongRosterTarget,
      );
      await assert.rejects(
        () =>
          sendNightByName(
            { ...request, requestId: randomUUID() },
            openPorts(() => assert.fail('A changed roster reached deposit preparation.')),
          ),
        (error) => error?.name === 'PassportNameError' && error.code === 'InvalidRecord',
      );
      assert.equal(approvals, 0);
      assert.equal(signatures, 0);
      assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
      assert.equal(await openJournal(directory).readIntent(), undefined);
      assert.equal(await openJournal(directory).readLeg('withdraw'), undefined);
      assert.equal(await openJournal(directory).readLeg('deposit'), undefined);
      assert.deepEqual(
        {
          source: String(await balance(source)),
          target: String(await balance(target)),
          wrongRoster: String(await balance(wrongRosterTarget)),
        },
        { source: '10', target: '0', wrongRoster: '0' },
      );
    });
    assert.equal((await names.resolve({ name: recipientName, networkId }))?.accountAddress, target);
    createOnce(join(directory, 'roster-refusal.json'), JSON.stringify(rosterRefusal));
    step('verified-native-recipient-roster-refusal');
  }
  const interrupted = new Error('Injected interruption after withdrawal finality');
  step(browserDecline ? 'review-before-owner-signature' : 'withdraw-then-interrupt-before-deposit');
  /** @type {unknown} */ let failure;
  try {
    await sendNightByName(
      request,
      openPorts(() => {
        throw interrupted;
      }),
    );
  } catch (error) {
    failure = error;
  }
  if (failure === undefined) assert.fail('Expected an interrupted withdrawal.');
  if (
    (interactiveReviewRequested() || browserReviewRequested) &&
    failure instanceof NightPaymentDeclined
  ) {
    assert.equal(signatures, 0);
    assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
    createOnce(
      join(directory, 'decline.json'),
      JSON.stringify({ reviewDecision: 'declined', approvals, signatures, sent }),
    );
    if (!browserDecline) throw failure;
    assert.equal(approvals, 0);
    assert.deepEqual(browserReview, { approved: false, displayed: true, mode: 'automated' });
    assert.equal(await openJournal(directory).readIntent(), undefined);
    assert.equal(await openJournal(directory).readLeg('withdraw'), undefined);
    assert.equal(await openJournal(directory).readLeg('deposit'), undefined);
    const final = { source: String(await balance(source)), target: String(await balance(target)) };
    assert.deepEqual(final, { source: '10', target: '0' });
    return {
      declined: true,
      source,
      target,
      name: request.name,
      fundingHash: funding.tx.transactionHash(),
      browserReview,
      approvals,
      signatures,
      sent,
      final,
    };
  }
  if (browserDecline) assert.fail('The browser decline did not stop the named payment.');
  if (probeKeyDirectory) {
    assert.ok(failure instanceof AlternateKeyProofReturned, String(failure));
    assert.equal(approvals, 1);
    assert.equal(signatures, 1);
    assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
    assert.equal((await openJournal(directory).readIntent())?.target, target);
    assert.equal(await openJournal(directory).readLeg('withdraw'), undefined);
    assert.equal(await openJournal(directory).readLeg('deposit'), undefined);
    const final = { source: String(await balance(source)), target: String(await balance(target)) };
    assert.deepEqual(final, { source: '10', target: '0' });
    return {
      keyProbe: true,
      sameWitnessOldKeyRefused: true,
      sameWitnessNewKeyReturnedProof: true,
      source,
      target,
      name: request.name,
      approvals,
      signatures,
      sent,
      final,
      browserReview,
    };
  }
  if (browserRepoint) {
    assert.match(String(failure), /The original payment scope changed/);
    assert.equal(approvals, 1);
    assert.equal(signatures, 0);
    assert.deepEqual(sent, { withdraw: 0, deposit: 0 });
    assert.ok(repointTarget);
    assert.equal(
      (await names.resolve({ name: request.name, networkId }))?.accountAddress,
      repointTarget,
    );
    const journal = openJournal(directory);
    assert.equal((await journal.readIntent())?.target, target);
    assert.equal(await journal.readLeg('withdraw'), undefined);
    assert.equal(await journal.readLeg('deposit'), undefined);
    const final = {
      source: String(await balance(source)),
      target: String(await balance(target)),
      repoint: String(await balance(repointTarget)),
    };
    assert.deepEqual(final, { source: '10', target: '0', repoint: '0' });
    createOnce(
      join(directory, 'repoint.json'),
      JSON.stringify({
        name: request.name,
        originalTarget: target,
        repointTarget,
        approvals,
        signatures,
        sent,
        final,
      }),
    );
    return {
      repointed: true,
      source,
      target,
      repointTarget,
      name: request.name,
      fundingHash: funding.tx.transactionHash(),
      browserReview,
      approvals,
      signatures,
      sent,
      final,
    };
  }
  assert.ok(failure instanceof Error);
  assert.equal(failure.cause, interrupted, `Unexpected withdrawal failure: ${String(failure)}`);
  const intermediate = {
    source: String(await balance(source)),
    target: String(await balance(target)),
  };
  assert.deepEqual(intermediate, { source: '6', target: '0' });
  assert.deepEqual(sent, { withdraw: 1, deposit: 0 });
  assert.equal(await openJournal(directory).readLeg('deposit'), undefined);
  step('reopen-durable-intent-and-deposit');
  const result = await sendNightByName(
    request,
    openPorts(() => {}),
  );
  if (staleDepositProbe) {
    if (staleFailure)
      throw new Error(`The stale probe stopped at ${staleFailure.stage}: ${staleFailure.error}`);
    assert.ok(staleCompeting, 'The competing state change was not finalized.');
    assert.ok(result.deposit, 'The original deposit was not fenced.');
    assert.deepEqual(sent, { withdraw: 1, deposit: 1 });
    const observed = await until(() =>
      readFinalizedNightObservation(
        process.env.MN_INDEXER_URL,
        process.env.MN_NODE_URL,
        result.deposit,
      ),
    );
    const depositIntent = observed
      ? observedNightDepositIntent(observed.transaction, target)
      : undefined;
    const originalResult = observed?.status ?? 'UNRESOLVED';
    const diagnostic = {
      diagnosticOnly: true,
      qualifiesRepair: false,
      originalResult,
      withdrawal: result.withdrawal,
      deposit: result.deposit,
      competing: staleCompeting,
      submitOutcome: staleSubmit,
      ...(observed && {
        block: { hash: observed.blockHash, height: observed.blockHeight },
        depositIntent,
      }),
      balances: {
        source: String(await balance(source)),
        target: String(await balance(target)),
      },
      limits: terminalRecovery
        ? 'This preliminary observation cannot authorize a replacement. A separate post-TTL canonical scan and exact-output review are required.'
        : 'This probe never releases or retries the saved bridge output. An absent finalized result is unresolved, not FAILURE.',
    };
    createOnce(join(directory, 'stale-deposit-observation.json'), JSON.stringify(diagnostic));
    if (terminalRecovery) {
      assert.equal(originalResult, 'UNRESOLVED', 'The original has an indexed result.');
      assert.ok(staleAnchor && staleBalanced, 'The saved original has no pre-submit evidence.');
      const originalRaw = readFileSync(
        join(directory, 'deposit-' + result.deposit.hash + '.private.bin'),
      );
      const originalTx = ledger.Transaction.deserialize(
        'signature',
        'proof',
        'binding',
        originalRaw,
      );
      const expiries = [...originalTx.intents].map(([, intent]) => intent.ttl?.getTime());
      assert.ok(expiries.length && expiries.every(Number.isSafeInteger));
      const expiresAt = Math.max(...expiries);
      assert.ok(expiresAt - Date.now() < 20 * 60_000, 'The original TTL exceeds this run.');
      step('wait-for-original-ttl-and-finalized-indexer-bound');
      await delay(Math.max(0, expiresAt - Date.now() + 1_000));
      const scanInput = {
        original: originalRaw,
        leg: result.deposit,
        target,
        beforeSubmit: staleAnchor,
        nodeUrl: process.env.MN_NODE_URL + '/',
        indexerUrl: process.env.MN_INDEXER_URL,
      };
      let terminal;
      const scanDeadline = Date.now() + 120_000;
      while (Date.now() < scanDeadline && !terminal) {
        try {
          terminal = await scanGuaranteedNightDeposit(scanInput);
        } catch (error) {
          if (!String(error).includes('TTL has no node-canonical finalized indexer bound'))
            throw error;
          await delay(5_000);
        }
      }
      assert.equal(terminal?.status, 'ABSENT_AFTER_TTL');
      assert.equal(terminal.releaseAuthorized, false);
      assert.deepEqual(terminal.beforeSubmit, staleAnchor);
      createOnce(join(directory, 'terminal-original-scan.json'), JSON.stringify(terminal));
      step('review-exact-terminal-original-and-current-name');
      const resolved = await names.resolve({
        name: request.name,
        networkId,
        operation: 'contract-call',
      });
      assert.equal(resolved?.accountAddress, target);
      assert.ok(await recipientReads.isSupportedAccount(target, networkId));
      assert.equal(String(await balance(source)), '6');
      assert.equal(String(await balance(target)), '1');
      const reviewed = {
        mode: 'synthetic-native-fixture',
        approved: true,
        name: request.name,
        registryAddress,
        source,
        target,
        amount: request.amount,
        withdrawal: result.withdrawal,
        oldDeposit: result.deposit,
        terminalBlock: terminal.finalized,
        operations: ['deposit_unshielded'],
      };
      createOnce(join(directory, 'terminal-replacement-review.json'), JSON.stringify(reviewed));
      step('release-only-terminally-absent-original-reservation');
      await wallet.wallet.revertTransaction(staleBalanced.tx);
      const withdrawalTx = ledger.Transaction.deserialize(
        'signature',
        'proof',
        'binding',
        readFileSync(join(directory, 'withdraw-' + result.withdrawal.hash + '.private.bin')),
      );
      const exactOutput = exactNightBridgeOutput(request, result.withdrawal, withdrawalTx);
      assert.ok(
        await until(async () =>
          hasExactNightBridgeCoin(await availableNight(), exactOutput, encodedBridge),
        ),
        'The exact saved withdrawal output is no longer available.',
      );
      step('prepare-distinct-reviewed-terminal-replacement');
      const balanced = await prepareBalancedDeposit(BigInt(request.amount));
      assertExactNightBridgeSpend(balanced.tx, exactOutput, ledger.addressFromKey);
      const replacement = {
        hash: balanced.tx.transactionHash(),
        identifiers: balanced.tx.identifiers(),
      };
      assert.notEqual(replacement.hash, result.deposit.hash);
      assert.notEqual(replacement.hash, result.withdrawal.hash);
      createOnce(
        join(directory, 'terminal-replacement-' + replacement.hash + '.private.bin'),
        balanced.tx.serialize(),
      );
      const rechecked = await scanGuaranteedNightDeposit({
        ...scanInput,
        throughHeight: terminal.finalized.height,
      });
      assert.equal(rechecked.status, 'ABSENT_AFTER_TTL');
      assert.deepEqual(rechecked.finalized, terminal.finalized);
      createOnce(join(directory, 'terminal-replacement-scan.json'), JSON.stringify(rechecked));
      assert.equal(
        (await names.resolve({ name: request.name, networkId, operation: 'contract-call' }))
          ?.accountAddress,
        target,
      );
      createOnce(
        join(directory, 'terminal-replacement-attempt.json'),
        JSON.stringify({ withdrawal: result.withdrawal, oldDeposit: result.deposit, replacement }),
      );
      step('submit-reviewed-terminal-replacement-once');
      sent.deposit++;
      await providers.midnightProvider.submitTx(balanced);
      const confirmed = await until(() =>
        canonicalReceipt(replacement, ledger, versionOfRecord).catch(() => undefined),
      );
      assert.ok(confirmed, 'The reviewed terminal replacement has no canonical finality.');
      assert.deepEqual(confirmed.actions, [target]);
      assert.ok(await until(() => balance(target).then((value) => value === 5n)));
      const final = {
        source: String(await balance(source)),
        target: String(await balance(target)),
      };
      assert.deepEqual(final, { source: '6', target: '5' });
      assert.deepEqual(sent, { withdraw: 1, deposit: 2 });
      assert.equal(signatures, 1);
      const recovery = {
        terminalRecovery: true,
        qualifiesRepair: true,
        qualificationScope: 'isolated-local-chain-synthetic-owner',
        diagnosticOnly: false,
        originalResult,
        withdrawal: result.withdrawal,
        originalDeposit: result.deposit,
        replacement,
        terminalBlock: terminal.finalized,
        replacementBlock: { hash: confirmed.blockHash, height: confirmed.blockHeight },
        final,
        sent,
        signatures,
        review: reviewed,
      };
      createOnce(join(directory, 'terminal-recovery-observation.json'), JSON.stringify(recovery));
      return { staleProbe: true, ...recovery, approvals, competing: staleCompeting };
    }
    return { staleProbe: true, ...diagnostic, sent, approvals, signatures };
  }
  assert.equal(result.phase, 'completed');
  const replay = await sendNightByName(
    request,
    openPorts(() => assert.fail('unexpected deposit replay')),
  );
  assert.deepEqual(replay, result);
  assert.equal(approvals, 1);
  assert.equal(signatures, 1);
  if (browserReviewRequested)
    assert.deepEqual(browserReview, {
      approved: true,
      displayed: true,
      mode: manualBrowserReview ? 'manual' : 'automated',
    });
  assert.deepEqual(sent, { withdraw: 1, deposit: 1 });
  const final = { source: String(await balance(source)), target: String(await balance(target)) };
  assert.deepEqual(final, { source: '6', target: '4' });
  const withdrawal = finals.get(result.withdrawal.hash);
  const deposit = finals.get(result.deposit.hash);
  assert.deepEqual(withdrawal.actions, [source]);
  assert.deepEqual(deposit.actions, [target]);
  return {
    source,
    target,
    bridge,
    name: request.name,
    requestId: request.requestId,
    splitId,
    amount: String(amount),
    fundingHash: funding.tx.transactionHash(),
    defaultField: defaultField.value,
    before: { source: '10', target: '0' },
    intermediate,
    final,
    approvals,
    signatures,
    browserReview,
    sent,
    withdrawal,
    deposit,
    exactBridgeOutputConsumed: true,
    candidateAdapterDeposit: Boolean(candidateAssets) && !mixedRecipient,
    mixedRecipient,
    replayBroadcasts: 0,
    rosterRefusal,
  };
}

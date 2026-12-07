// The built-in wallet: a stand-in for lace-sdk's Midnight wallet, shaped like the DApp Connector
// API 4.1.0 (spec §5.5). Its connector surface is read-only; the separately gated
// internal NIGHT bridge may sign one exact reviewed deposit. The construction mirrors the reference `createWallet`
// (experiments/acc-0.35/work/acc-45721e1/contract/src/node/wallet.ts), minus its Node-only pieces
// (`ws`, `node:http`, Level storage): the browser's own WebSocket serves the indexer subscription.
//
// Lines marked "FROM D.TS" were taken from the TypeScript declarations of
// @midnightntwrk/wallet-sdk-facade 5.0.0-rc.0 and its shielded, unshielded and dust wallet
// packages, not from a runtime probe (R22: the localnet was unavailable). They are to be confirmed
// by the runtime probe at the localnet session (see the task-12 report).
import '@midnightntwrk/ledger-v9'; // keeps the ledger WASM initialised before the facade uses it, as in the reference
import { NoOpTransactionHistoryStorage } from '@midnightntwrk/wallet-sdk-abstractions';
import { MidnightBech32m } from '@midnightntwrk/wallet-sdk-address-format';
import { DustWallet } from '@midnightntwrk/wallet-sdk-dust-wallet';
import { type FacadeState, WalletFacade } from '@midnightntwrk/wallet-sdk-facade';
import { HDWallet, Roles } from '@midnightntwrk/wallet-sdk-hd';
import { ShieldedWallet } from '@midnightntwrk/wallet-sdk-shielded';
import {
  createKeystore,
  PublicKey,
  UnshieldedWallet,
} from '@midnightntwrk/wallet-sdk-unshielded-wallet';
import * as Rx from 'rxjs';
import {
  checkedNightBridgeOutput,
  hasExactNightBridgeCoin,
} from '../midnames/night-bridge-output.js';
import { devWalletSession, walletApiError as apiError } from './lifecycle.ts';
import { walletSyncReady } from './sync.js';
import { deviceNightDeposit } from './night-deposit.js';
import { deviceNightWithdrawalFee } from './night-withdrawal-fee.js';
import { deviceDustRegistration } from './dust-registration.js';
import { nightOriginalSealKey, sealNightOriginal } from './night-original-seal.js';
import { inspectSavedNightDeposit } from './night-deposit-terminal.js';
import {
  exactFencedNightDeposit,
  journaledNightBridgeOutput,
  supersededUnfencedNightDeposit,
} from './night-deposit-fence.js';

import type { DevWallet, DevWalletConfig, DevWalletConnectedApi } from './contracts.js';
const SYNC_TIMEOUT_MS = 120_000;

function walletConnectedApi(
  config: DevWalletConfig,
  current: () => Promise<FacadeState>,
  synced: (part: 'unshielded' | 'dust') => Promise<FacadeState>,
): DevWalletConnectedApi {
  const bech32 = (address: Parameters<typeof MidnightBech32m.encode>[1]): string =>
    MidnightBech32m.encode(config.networkId, address).asString();
  return {
    getConfiguration: async () => ({
      indexerUri: config.indexerUri,
      indexerWsUri: config.indexerWsUri,
      substrateNodeUri: config.nodeUri,
      networkId: config.networkId,
    }),
    getConnectionStatus: async () => ({ status: 'connected', networkId: config.networkId }),
    getShieldedAddresses: async () => {
      const shielded = (await current()).shielded;
      return {
        shieldedAddress: bech32(shielded.address),
        shieldedCoinPublicKey: shielded.coinPublicKey.toHexString(),
        shieldedEncryptionPublicKey: shielded.encryptionPublicKey.toHexString(),
      };
    },
    getUnshieldedAddress: async () => ({
      unshieldedAddress: bech32((await current()).unshielded.address),
    }),
    getDustAddress: async () => ({ dustAddress: bech32((await current()).dust.address) }),
    getUnshieldedBalances: async () => ({ ...(await synced('unshielded')).unshielded.balances }),
    getDustBalance: async () => {
      const dust = (await synced('dust')).dust;
      return {
        balance: dust.balance(new Date()),
        cap: dust.availableCoins.reduce((total, coin) => total + coin.maxCap, 0n),
      };
    },
  };
}

/**
 * Builds the wallet from a BIP-32 master seed and starts its sync against the service's indexer
 * and node. In the page that seed is the passkey's 64-byte BIP-39 seed (Lace recipe v1,
 * `passkeySeed`), through `HDWallet.fromSeed`. Lace has no phrase-derived Midnight wallet in
 * scope yet, so this is the prototype's stand-in for one. The seed is used for key derivation
 * only; nothing here logs or returns it.
 */
export async function createWalletRuntime(
  seed: Uint8Array,
  config: DevWalletConfig,
): Promise<DevWallet> {
  const nightSealKey = await nightOriginalSealKey(seed);
  const hd = HDWallet.fromSeed(seed);
  if (hd.type !== 'seedOk') throw new Error('invalid wallet seed');
  const derived = hd.hdWallet
    .selectAccount(0)
    .selectRoles([Roles.Zswap, Roles.NightExternal, Roles.Dust])
    .deriveKeysAt(0);
  if (derived.type !== 'keysDerived') throw new Error('wallet key derivation failed');
  hd.hdWallet.clear();
  const keys = derived.keys;

  const unshieldedKeystore = createKeystore(
    { kind: 'schnorr', secret: keys[Roles.NightExternal] },
    config.networkId,
  );
  const facade = await WalletFacade.init({
    configuration: {
      networkId: config.networkId,
      indexerClientConnection: {
        indexerHttpUrl: config.indexerUri,
        indexerWsUrl: config.indexerWsUri,
      },
      provingServerUrl: new URL(config.proofServerUri),
      relayURL: new URL(config.nodeUri.replace(/^http/, 'ws')),
      costParameters: { feeBlocksMargin: 100 },
      txHistoryStorage: new NoOpTransactionHistoryStorage(),
    },
    shielded: (c) => ShieldedWallet(c).startWithSeed(keys[Roles.Zswap]),
    unshielded: (c) =>
      UnshieldedWallet(c).startWithPublicKey(PublicKey.fromKeyStore(unshieldedKeystore)),
    dust: (c) => DustWallet(c).startWithSeed(keys[Roles.Dust]),
  });
  try {
    await facade.start({
      shielded: keys[Roles.Zswap],
      unshielded: keys[Roles.NightExternal],
      dust: keys[Roles.Dust],
    });
  } catch (e) {
    // Release the indexer connections the half-started wallets opened, then report the failure.
    await facade.stop().catch(() => undefined);
    throw e;
  }

  // Addresses need only the first state. Balance readiness is per wallet: a stalled
  // DUST stream must not hold a ready NIGHT observation or the page's controls.
  const current = (): Promise<FacadeState> => Rx.firstValueFrom(facade.state());
  const synced = (part: 'unshielded' | 'dust'): Promise<FacadeState> =>
    Rx.firstValueFrom(
      facade.state().pipe(
        Rx.filter((s) => walletSyncReady(s, part)),
        // Each asset waits for its own strictly complete snapshot, with a bounded read.
        Rx.timeout({
          first: SYNC_TIMEOUT_MS,
          with: () =>
            Rx.throwError(() =>
              apiError(
                'InternalError',
                `the wallet did not sync within ${SYNC_TIMEOUT_MS / 1000} s`,
              ),
            ),
        }),
      ),
    );
  const connected = walletConnectedApi(config, current, synced);

  const rawBridge = unshieldedKeystore.getAddress();
  const encodedBridge = unshieldedKeystore.getBech32Address().asString();
  const deposit = deviceNightDeposit(
    facade,
    (bytes) => unshieldedKeystore.signDataAsync(bytes),
    async () => (await synced('unshielded')).unshielded.availableCoins,
    rawBridge,
    config.networkId,
    true,
    (scope, target, output, prior, repairReviewId, repairKind) =>
      journaledNightBridgeOutput(
        scope,
        target,
        output,
        config.indexerUri,
        config.nodeUri,
        undefined,
        undefined,
        undefined,
        prior,
        repairReviewId,
        repairKind,
        (throughHeight) => inspectSavedNightDeposit(scope, nightSealKey, config, throughHeight),
      ),
    (scope, original, output, target, sealed) =>
      sealed
        ? exactFencedNightDeposit(scope, original, output, target, undefined, sealed)
        : Promise.resolve(false),
    undefined,
    undefined,
    encodedBridge,
    supersededUnfencedNightDeposit,
    (raw, context) => sealNightOriginal(nightSealKey, raw, context),
  );
  const withdrawalFee = deviceNightWithdrawalFee(
    facade,
    (bytes) => unshieldedKeystore.signDataAsync(bytes),
    rawBridge,
    config.networkId,
    async () => {
      const dust = (await synced('dust')).dust;
      if (dust.balance(new Date()) <= 0n)
        throw apiError(
          'InvalidRequest',
          'The device wallet needs DUST before paying NIGHT withdrawal fees.',
        );
    },
  );
  const dustRegistration = deviceDustRegistration(
    facade,
    unshieldedKeystore.getPublicKey(),
    (bytes) => unshieldedKeystore.signDataAsync(bytes),
    () => synced('unshielded'),
  );
  return devWalletSession(config.networkId, connected, () => facade.stop(), {
    async getAddress() {
      if (config.networkId !== 'undeployed')
        throw apiError('InvalidRequest', 'Named NIGHT bridge is unavailable on this network.');
      return rawBridge;
    },
    async hasOutput(input) {
      const expected = checkedNightBridgeOutput(input);
      if (config.networkId !== 'undeployed' || expected.owner !== rawBridge)
        throw apiError('InvalidRequest', 'The NIGHT output does not belong to this wallet.');
      const coins = (await synced('unshielded')).unshielded.availableCoins;
      return hasExactNightBridgeCoin(coins, expected, encodedBridge);
    },
    prepareDeposit: (request) => deposit.prepare(request),
    submitDeposit: (original) => deposit.submit(original),
    releaseUnfencedDeposit: (original, reviewId) => deposit.releaseUnfenced(original, reviewId),
    inspectSavedDeposit: (scope, throughHeight) =>
      inspectSavedNightDeposit(scope, nightSealKey, config, throughHeight),
    balanceWithdrawalFee: (request) => withdrawalFee(request),
    prepareDustRegistration: () => dustRegistration.prepare(),
    submitDustRegistration: (original) => dustRegistration.submit(original),
  });
}

import { timingSafeEqual } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { remoteV1Prover } from '@input-output-hk/mn-passport-adapter-service';
import { pinnedVerifierRoster } from '@input-output-hk/mn-passport-contract';
import {
  createFileFundingStore,
  createServer,
  createWalletFundingBackend,
  fundingRoute,
  json,
  verifyArtefacts,
  type FundingAccount,
  type FundingProgress,
} from '@input-output-hk/mn-passport-service';
import { loadFundingConfig } from './config.ts';
import { loadFundingBinding } from './binding.ts';
import { candidateFundingAccount } from './candidate-account.ts';
import { deployedAddresses } from './deployments.ts';
import { prepareLocalnetNight, type NightWallet } from './night-preparation.ts';
import { submitMeasuredNightDeposit } from './measured-night-deposit.ts';
import { valueCallRoute } from './value-call.ts';
import {
  inventoryRoute,
  walletInventory,
  type InventoryReadOutcome,
  type InventoryProgressDiagnostic,
  type InventoryWallet,
} from './inventory.ts';
import type { createMidnightWalletPorts } from '@input-output-hk/mn-passport-adapter-midnight-js';

const config = loadFundingConfig(process.env);
verifyArtefacts(config.artefactDir, config.manifestSha256);
const binding = await loadFundingBinding(config);
const candidateRead = config.provisionalLocal
  ? await candidateFundingAccount(config, binding)
  : undefined;

const root = (relative: string): string => join(config.contractDir, relative);
const setup = (await import(pathToFileURL(root('src/node/setup.ts')).href)) as {
  setupWallet(seed: string): Promise<unknown>;
  connectAccount(
    context: unknown,
    address: string,
  ): Promise<{
    ledgerState(): Promise<{
      spec_version: bigint;
      unshielded_balances: {
        member(color: Uint8Array): boolean;
        lookup(color: Uint8Array): bigint;
      };
    }>;
    depositUnshielded(color: Uint8Array, amount: bigint): Promise<{ txId: string }>;
  }>;
};
if (typeof setup.setupWallet !== 'function' || typeof setup.connectAccount !== 'function')
  throw new Error('pinned reference client does not expose the wallet and ACC connection');
const referenceNetwork = (await import(pathToFileURL(root('src/node/wallet.ts')).href)) as {
  CONFIG: {
    networkId: string;
    node: string;
    indexer: string;
    indexerWS: string;
    proofServer: string;
  };
  userAddressBytes(context: unknown): Uint8Array;
};
const expected = {
  networkId: config.networkId,
  node: config.nodeUri,
  indexer: config.indexerUri,
  indexerWS: config.indexerWsUri,
  proofServer: config.proofServerUri,
};
for (const [key, value] of Object.entries(expected)) {
  if (referenceNetwork.CONFIG?.[key as keyof typeof expected] !== value)
    throw new Error(`reference wallet ${key} differs from the funding service network`);
}
const wallet = (await setup.setupWallet(config.walletSeed)) as {
  providers: {
    walletProvider: Parameters<typeof createMidnightWalletPorts>[0];
    midnightProvider: Parameters<typeof createMidnightWalletPorts>[1];
  };
  walletCtx: {
    wallet: NightWallet & InventoryWallet;
    unshieldedKeystore: { signDataAsync(payload: Uint8Array): Promise<unknown> };
  };
};
const observeInventory = (
  outcome: InventoryReadOutcome,
  progress?: InventoryProgressDiagnostic,
) => {
  if (outcome !== 'synced')
    console.warn(
      JSON.stringify({
        kind: 'funding-inventory-observation',
        outcome,
        ...(progress && { progress }),
      }),
    );
};
const backend = createWalletFundingBackend({
  inventory: () => walletInventory(wallet.walletCtx.wallet, observeInventory),
  deployed: (address) => deployedAddresses(config.deploymentsFile, config.networkId).has(address),
  connect: (address): Promise<FundingAccount> =>
    candidateRead
      ? Promise.resolve({
          ledgerState: () => candidateRead(address),
          depositUnshielded: async () => {
            throw new Error('Candidate funding accepts only the pinned NIGHT deposit route.');
          },
        })
      : setup.connectAccount(wallet, address),
  ...(config.networkId === 'undeployed'
    ? {
        async depositNight(
          address: string,
          amount: bigint,
          recordProgress: (progress: FundingProgress) => Promise<void>,
        ) {
          const service = config.serviceUrl;
          const coin = await wallet.providers.walletProvider.getCoinPublicKey();
          const encryption = await wallet.providers.walletProvider.getEncryptionPublicKey();
          const asHex = (value: string | Uint8Array) =>
            typeof value === 'string' ? value : Buffer.from(value).toString('hex');
          return submitMeasuredNightDeposit(
            {
              network: {
                networkId: config.networkId,
                bindingId: config.bindingId,
                manifestSha256: config.manifestSha256,
                indexerUrl: config.indexerUri,
                indexerWsUrl: config.indexerWsUri,
                nodeUrl: config.nodeUri,
                artefactUrl: `${service}/v1/zk/${config.bindingId}`,
              },
              binding,
              target: address,
              amount,
              walletKeys: {
                coinPublicKey: asHex(coin),
                encryptionPublicKey: asHex(encryption),
              },
              prover: remoteV1Prover(service),
              recipientVerifierRoster: pinnedVerifierRoster(config.bindingId),
              provisionalLocal: config.provisionalLocal,
            },
            wallet.providers.walletProvider,
            wallet.providers.midnightProvider,
            recordProgress,
          );
        },
      }
    : {}),
  ...(config.networkId === 'undeployed'
    ? {
        prepareDeposit: (color: Uint8Array, amount: bigint): Promise<string | undefined> =>
          prepareLocalnetNight(
            wallet.walletCtx.wallet,
            referenceNetwork.userAddressBytes(wallet.walletCtx),
            (payload) => wallet.walletCtx.unshieldedKeystore.signDataAsync(payload),
            color,
            amount,
          ),
      }
    : {}),
});
const token = Buffer.from(config.token, 'utf8');
const authorized = (header: string | undefined): boolean => {
  if (!header?.startsWith('Bearer ')) return false;
  const candidate = Buffer.from(header.slice(7), 'utf8');
  return candidate.length === token.length && timingSafeEqual(candidate, token);
};
const server = createServer(config, [
  inventoryRoute(
    config,
    () => walletInventory(wallet.walletCtx.wallet, observeInventory),
    authorized,
  ),
  async (request, response, url) => {
    if (request.method !== 'GET' || url.pathname !== '/healthz') return false;
    json(response, 200, {
      status: 'ready',
      networkId: config.networkId,
      bindingId: config.bindingId,
      manifestSha256: config.manifestSha256,
    });
    return true;
  },
  async (request, response, url) => {
    if (request.method !== 'GET' || url.pathname !== '/v1/faucet/balances') return false;
    if (!authorized(request.headers.authorization)) {
      json(response, 403, { error: 'funding caller refused' });
      return true;
    }
    const address = url.searchParams.get('accountAddress');
    if (!address || !/^[0-9a-f]{64}$/.test(address)) {
      json(response, 400, { error: 'invalid account address' });
      return true;
    }
    if (!deployedAddresses(config.deploymentsFile, config.networkId).has(address)) {
      json(response, 403, { error: 'funding account is not eligible' });
      return true;
    }
    const ledger = candidateRead
      ? await candidateRead(address)
      : await (await setup.connectAccount(wallet, address)).ledgerState();
    if (ledger.spec_version !== 3n) {
      json(response, 409, { error: 'ACC binding changed' });
      return true;
    }
    const balance = (color: string): string => {
      const bytes = Uint8Array.from(Buffer.from(color, 'hex'));
      return ledger.unshielded_balances.member(bytes)
        ? ledger.unshielded_balances.lookup(bytes).toString()
        : '0';
    };
    const color =
      config.assets.find((asset) => asset.color !== '00'.repeat(32))?.color ?? '00'.repeat(32);
    json(response, 200, {
      accountAddress: address,
      color,
      night: balance('00'.repeat(32)),
      fundedAsset: balance(color),
    });
    return true;
  },
  fundingRoute({
    networkId: config.networkId,
    bindingId: config.bindingId,
    manifestSha256: config.manifestSha256,
    assets: config.assets,
    authorize: async (request) => authorized(request.headers.authorization),
    eligible: backend.eligible,
    backend,
    store: createFileFundingStore(config.reservationsFile),
  }),
  valueCallRoute(config, wallet, authorized),
]);
server.listen(config.port, config.host, () => {
  const { address, port } = server.address() as AddressInfo;
  console.log(`passport-funding-service: http://${address}:${port} (network ${config.networkId})`);
});

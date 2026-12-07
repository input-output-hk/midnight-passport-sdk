import '../polyfills.js';
import { serveBackgroundTasks } from '@input-output-hk/mn-passport-account/background';
import { browserBackgroundPort } from '@input-output-hk/mn-passport-adapter-browser/background';
import { checkedNightBridgeOutput } from '../midnames/night-bridge-output.js';
import type { DevWallet, DevWalletConfig, DevWalletConnectedApi } from './contracts.js';

let wallet: DevWallet | undefined;
let api: DevWalletConnectedApi | undefined;
let initializing = false;
const methods: Record<string, (input: unknown) => Promise<unknown>> = {
  async initialize(input) {
    if (initializing || wallet || !input || typeof input !== 'object')
      throw new Error('Invalid initialization.');
    initializing = true;
    let seed: Uint8Array | undefined;
    try {
      if (!('seed' in input) || !(input.seed instanceof Uint8Array))
        throw new Error('Invalid seed.');
      seed = input.seed;
      if (
        seed.length !== 64 ||
        !('config' in input) ||
        !input.config ||
        typeof input.config !== 'object'
      )
        throw new Error('Invalid wallet configuration.');
      const value = input.config as Record<string, unknown>;
      if (
        ['networkId', 'indexerUri', 'indexerWsUri', 'nodeUri', 'proofServerUri'].some(
          (key) =>
            typeof value[key] !== 'string' ||
            !(value[key] as string).length ||
            (value[key] as string).length > 4096,
        )
      )
        throw new Error('Invalid wallet configuration.');
      const config: DevWalletConfig = {
        networkId: value.networkId as string,
        indexerUri: value.indexerUri as string,
        indexerWsUri: value.indexerWsUri as string,
        nodeUri: value.nodeUri as string,
        proofServerUri: value.proofServerUri as string,
      };
      const { createWalletRuntime } = await import('./runtime.js');
      wallet = await createWalletRuntime(seed, config);
      api = await wallet.descriptor.connect(config.networkId);
      return { ready: true };
    } catch (error) {
      await wallet?.stop().catch(() => undefined);
      wallet = undefined;
      api = undefined;
      throw error;
    } finally {
      seed?.fill(0);
      initializing = false;
    }
  },
  async nightBridgeAddress() {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    return wallet.nightBridge.getAddress();
  },
  async hasNightBridgeOutput(input) {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    return wallet.nightBridge.hasOutput(checkedNightBridgeOutput(input));
  },
  async prepareNightDeposit(input) {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    const { checkedDeviceNightDepositRequest } = await import('./night-deposit.js');
    return wallet.nightBridge.prepareDeposit(checkedDeviceNightDepositRequest(input));
  },
  async submitNightDeposit(input) {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    const { checkedDeviceNightLeg } = await import('./night-deposit.js');
    return wallet.nightBridge.submitDeposit(checkedDeviceNightLeg(input));
  },
  async releaseUnfencedNightDeposit(input) {
    if (!wallet?.nightBridge || !input || typeof input !== 'object' || Array.isArray(input))
      throw new Error('Invalid NIGHT deposit release request.');
    const row = input as Record<string, unknown>;
    if (typeof row.reviewId !== 'string') throw new Error('Invalid NIGHT deposit release request.');
    const { checkedDeviceNightLeg } = await import('./night-deposit.js');
    const released = await wallet.nightBridge.releaseUnfencedDeposit(
      checkedDeviceNightLeg(row.original),
      row.reviewId,
    );
    return { released };
  },
  async inspectSavedNightDeposit(input) {
    if (!wallet?.nightBridge || !input || typeof input !== 'object' || Array.isArray(input))
      throw new Error('Invalid NIGHT terminal inspection request.');
    const row = input as Record<string, unknown>;
    if (
      !row.scope ||
      typeof row.scope !== 'object' ||
      Array.isArray(row.scope) ||
      (row.throughHeight !== undefined &&
        (!Number.isSafeInteger(row.throughHeight) || (row.throughHeight as number) < 0))
    )
      throw new Error('Invalid NIGHT terminal inspection request.');
    return wallet.nightBridge.inspectSavedDeposit(
      row.scope as Parameters<NonNullable<DevWallet['nightBridge']>['inspectSavedDeposit']>[0],
      row.throughHeight as number | undefined,
    );
  },
  async balanceNightWithdrawalFee(input) {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    const { checkedNightWithdrawalFeeRequest, NightWithdrawalFeeFailure } =
      await import('./night-withdrawal-fee.js');
    try {
      const bytes = await wallet.nightBridge.balanceWithdrawalFee(
        checkedNightWithdrawalFeeRequest(input),
      );
      return { status: 'prepared', bytes };
    } catch (error) {
      if (!(error instanceof NightWithdrawalFeeFailure)) throw error;
      // The background channel ordinarily reports only Rejected. These two
      // fixed enums reveal the safe fee stage without leaking wallet errors.
      return { status: 'failed', stage: error.stage, cleanup: error.cleanup };
    }
  },
  async prepareDustRegistration() {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    return wallet.nightBridge.prepareDustRegistration();
  },
  async submitDustRegistration(input) {
    if (!wallet?.nightBridge) throw new Error('Wallet unavailable.');
    const { checkedDeviceNightLeg } = await import('./night-deposit.js');
    return wallet.nightBridge.submitDustRegistration(checkedDeviceNightLeg(input));
  },
};
const reads = [
  'getConfiguration',
  'getConnectionStatus',
  'getShieldedAddresses',
  'getUnshieldedAddress',
  'getDustAddress',
  'getUnshieldedBalances',
  'getDustBalance',
] as const;
for (const name of reads)
  methods[name] = async () => {
    if (!api) throw new Error('Wallet unavailable.');
    return api[name]();
  };
// Each page owns one dedicated worker. Worker termination is its cleanup boundary.
serveBackgroundTasks(
  browserBackgroundPort(self, () => {}),
  { channel: 'passport-wallet', methods },
);

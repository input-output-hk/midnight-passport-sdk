// Browser wallet SDK work lives in a dedicated worker. Node qualification uses the
// same runtime directly; UI and credential APIs are never imported into that runtime.
import {
  BackgroundError,
  createBackgroundClient,
} from '@input-output-hk/mn-passport-account/background';
import { browserBackgroundPort } from '@input-output-hk/mn-passport-adapter-browser/background';
import { devWalletSession, walletApiError } from './lifecycle.js';
import type {
  DevWallet,
  DevWalletApiError,
  DevWalletConfig,
  DevWalletConnectedApi,
} from './contracts.js';
import { checkedSealedNightOriginal } from './night-original-seal.js';
import { checkedNightTerminalReply } from './night-terminal-reply.js';
export type * from './contracts.js';

export async function createDevWallet(
  seed: Uint8Array,
  config: DevWalletConfig,
): Promise<DevWallet> {
  if (typeof window === 'undefined') {
    const { createWalletRuntime } = await import('./runtime.js');
    return createWalletRuntime(seed, config);
  }
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
    name: 'passport-wallet',
  });
  const client = createBackgroundClient(
    browserBackgroundPort(worker, () => worker.terminate()),
    {
      channel: 'passport-wallet',
      timeoutMs: 150_000,
    },
  );
  const owned = Uint8Array.from(seed);
  try {
    const ready = await client.request('initialize', { seed: owned, config: { ...config } });
    if (!ready || typeof ready !== 'object' || !('ready' in ready) || ready.ready !== true)
      throw new Error('Invalid worker initialization.');
  } catch (error) {
    client.close();
    throw error;
  } finally {
    owned.fill(0);
  }
  // Only these read methods cross the boundary. The worker owns the wallet SDK,
  // indexer subscriptions, DUST sync and address derivation, never a passkey ceremony.
  const call = async <K extends keyof DevWalletConnectedApi>(
    method: K,
  ): Promise<Awaited<ReturnType<DevWalletConnectedApi[K]>>> => {
    try {
      const result = await client.request(method, undefined);
      return validateWalletReply(method, result) as Awaited<ReturnType<DevWalletConnectedApi[K]>>;
    } catch (error) {
      throw walletBackgroundError(error);
    }
  };
  const nightBridge: NonNullable<DevWallet['nightBridge']> = {
    async getAddress() {
      try {
        const result = await client.request('nightBridgeAddress', undefined);
        if (typeof result !== 'string' || !/^[a-f0-9]{64}$/.test(result))
          throw new Error('Invalid bridge address reply.');
        return result;
      } catch (error) {
        throw walletBackgroundError(error);
      }
    },
    async hasOutput(expected) {
      try {
        const result = await client.request('hasNightBridgeOutput', expected);
        if (typeof result !== 'boolean') throw new Error('Invalid bridge output reply.');
        return result;
      } catch (error) {
        throw walletBackgroundError(error);
      }
    },
    async prepareDeposit(request) {
      try {
        const result = await client.request('prepareNightDeposit', request);
        return checkedNightLegReply(result);
      } catch (error) {
        throw walletBackgroundError(error, 'deposit');
      }
    },
    async submitDeposit(original) {
      try {
        const result = await client.request('submitNightDeposit', original);
        if (typeof result !== 'string' || !/^[a-f0-9]{66}$/.test(result))
          throw new Error('Invalid deposit submission reply.');
        return result;
      } catch (error) {
        throw walletBackgroundError(error, 'deposit');
      }
    },
    async releaseUnfencedDeposit(original, reviewId) {
      try {
        const result = await client.request('releaseUnfencedNightDeposit', { original, reviewId });
        if (
          !result ||
          typeof result !== 'object' ||
          !('released' in result) ||
          typeof result.released !== 'boolean'
        )
          throw new Error('Invalid NIGHT deposit release reply.');
        return result.released;
      } catch (error) {
        throw walletBackgroundError(error, 'deposit-release');
      }
    },
    async inspectSavedDeposit(scope, throughHeight) {
      try {
        const result = await client.request('inspectSavedNightDeposit', { scope, throughHeight });
        return checkedNightTerminalReply(result);
      } catch (error) {
        throw walletBackgroundError(error);
      }
    },
    async balanceWithdrawalFee(request) {
      try {
        const result = await client.request('balanceNightWithdrawalFee', request);
        return checkedNightWithdrawalFeeReply(result);
      } catch (error) {
        if (error instanceof NightWithdrawalFeeWorkerError) throw error;
        throw walletBackgroundError(error);
      }
    },
    async prepareDustRegistration() {
      try {
        const result = await client.request('prepareDustRegistration', undefined);
        const { checkedDeviceNightLeg } = await import('./night-deposit.js');
        return checkedDeviceNightLeg(result);
      } catch (error) {
        throw walletBackgroundError(error, 'registration-prepare');
      }
    },
    async submitDustRegistration(original) {
      try {
        const result = await client.request('submitDustRegistration', original);
        if (typeof result !== 'string' || !/^[a-f0-9]{64}(?:[a-f0-9]{2})?$/.test(result))
          throw new Error('Invalid DUST registration submission reply.');
        return result;
      } catch (error) {
        throw walletBackgroundError(error, 'registration-submit');
      }
    },
  };
  return devWalletSession(
    config.networkId,
    {
      getConfiguration: () => call('getConfiguration'),
      getConnectionStatus: () => call('getConnectionStatus'),
      getShieldedAddresses: () => call('getShieldedAddresses'),
      getUnshieldedAddress: () => call('getUnshieldedAddress'),
      getDustAddress: () => call('getDustAddress'),
      getUnshieldedBalances: () => call('getUnshieldedBalances'),
      getDustBalance: () => call('getDustBalance'),
    },
    async () => {
      // Termination releases owned sockets and any stalled sync without waiting two minutes.
      client.close();
    },
    nightBridge,
  );
}

const FEE_STAGES = new Set([
  'request',
  'wallet-ready',
  'balance',
  'sign',
  'finalize',
  'output-check',
]);
const FEE_CLEANUP = new Set(['not-needed', 'reverted', 'unknown']);

/** Fixed worker diagnostics; never project an arbitrary provider exception. */
export class NightWithdrawalFeeWorkerError extends Error implements DevWalletApiError {
  readonly type = 'DAppConnectorAPIError' as const;
  readonly code = 'InternalError' as const;
  readonly reason: string;
  constructor(
    readonly stage: string,
    readonly cleanup: string,
  ) {
    super(
      cleanup === 'unknown'
        ? `NIGHT fee preparation stopped at ${stage}; wallet reservation cleanup is unconfirmed. Reconnect and inspect the wallet before another payment.`
        : `NIGHT fee preparation stopped at ${stage} before submission.`,
    );
    this.name = 'NightWithdrawalFeeWorkerError';
    this.reason = this.message;
  }
}

export function checkedNightWithdrawalFeeReply(value: unknown): Uint8Array {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid balanced NIGHT withdrawal reply.');
  const row = value as Record<string, unknown>;
  if (row.status === 'failed') {
    if (!FEE_STAGES.has(row.stage as string) || !FEE_CLEANUP.has(row.cleanup as string))
      throw new Error('Invalid balanced NIGHT withdrawal reply.');
    throw new NightWithdrawalFeeWorkerError(row.stage as string, row.cleanup as string);
  }
  if (
    row.status !== 'prepared' ||
    !(row.bytes instanceof Uint8Array) ||
    row.bytes.length === 0 ||
    row.bytes.length > 4 * 1024 * 1024
  )
    throw new Error('Invalid balanced NIGHT withdrawal reply.');
  return Uint8Array.from(row.bytes);
}

function checkedNightLegReply(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid deposit original reply.');
  const row = value as Record<string, unknown>;
  if (
    typeof row.hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(row.hash) ||
    !Array.isArray(row.identifiers) ||
    row.identifiers.length === 0 ||
    row.identifiers.length > 32 ||
    row.identifiers.some((id) => typeof id !== 'string' || !/^[a-f0-9]{66}$/.test(id)) ||
    new Set(row.identifiers).size !== row.identifiers.length
  )
    throw new Error('Invalid deposit original reply.');
  return {
    hash: row.hash,
    identifiers: [...row.identifiers] as string[],
    ...(row.sealedOriginal !== undefined && {
      sealedOriginal: checkedSealedNightOriginal(row.sealedOriginal),
    }),
  };
}

/** Preserve the connector error contract without exposing worker/provider exception text. */
export function walletBackgroundError(
  error: unknown,
  operation:
    | 'read'
    | 'deposit'
    | 'deposit-release'
    | 'registration-prepare'
    | 'registration-submit' = 'read',
) {
  const disconnected =
    error instanceof BackgroundError && ['Closed', 'Unavailable'].includes(error.code);
  return walletApiError(
    disconnected ? 'Disconnected' : 'InternalError',
    operation === 'deposit'
      ? 'The NIGHT deposit outcome is unknown. Reconcile the fenced original before another payment.'
      : operation === 'deposit-release'
        ? 'The unused NIGHT deposit reservation could not be released. Reopen the account and wallet session, then reconcile saved original IDs before preparing again.'
        : operation === 'registration-prepare'
          ? 'DUST registration was not submitted. The wallet may need more NIGHT to generate its registration fee, or more time to sync.'
          : operation === 'registration-submit'
            ? 'The DUST registration outcome is unknown. Reconcile its saved original ID before another attempt.'
            : disconnected
              ? 'The wallet worker disconnected. Reconnect the built-in wallet.'
              : 'The wallet background read failed. Refresh to retry.',
  );
}

export function validateWalletReply(method: keyof DevWalletConnectedApi, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid worker wallet reply.');
  const record = value as Record<string, unknown>;
  const strings: Partial<Record<keyof DevWalletConnectedApi, readonly string[]>> = {
    getConfiguration: ['indexerUri', 'indexerWsUri', 'substrateNodeUri', 'networkId'],
    getConnectionStatus: ['status', 'networkId'],
    getShieldedAddresses: [
      'shieldedAddress',
      'shieldedCoinPublicKey',
      'shieldedEncryptionPublicKey',
    ],
    getUnshieldedAddress: ['unshieldedAddress'],
    getDustAddress: ['dustAddress'],
  };
  const fields = strings[method];
  if (fields) {
    if (
      fields.some(
        (field) =>
          typeof record[field] !== 'string' ||
          (record[field] as string).length === 0 ||
          (record[field] as string).length > 4096,
      ) ||
      (method === 'getConnectionStatus' && record.status !== 'connected')
    )
      throw new Error('Invalid worker wallet reply.');
    return Object.fromEntries(fields.map((field) => [field, record[field]]));
  }
  const entries = Object.entries(record);
  if (
    entries.length > 1024 ||
    entries.some(
      ([key, amount]) =>
        typeof amount !== 'bigint' ||
        amount < 0n ||
        (method === 'getUnshieldedBalances' && !/^[0-9a-f]{64}$/.test(key)),
    ) ||
    (method === 'getDustBalance' &&
      (entries.length !== 2 || !('balance' in record) || !('cap' in record)))
  )
    throw new Error('Invalid worker wallet reply.');
  return Object.fromEntries(entries);
}

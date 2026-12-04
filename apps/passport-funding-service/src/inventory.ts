import {
  fundingInventory,
  FundingPreflightError,
  json,
  HttpError,
  type FundingInventory,
  type Route,
} from '@input-output-hk/mn-passport-service';
import type { FundingConfig } from './config.ts';

interface InventoryState {
  readonly unshielded: {
    readonly progress: {
      isStrictlyComplete(): boolean;
      readonly isConnected?: boolean;
      readonly appliedId?: bigint;
      readonly highestTransactionId?: bigint;
    };
    readonly balances: Readonly<Record<string, bigint>>;
  };
}

/** Observe the existing wallet without starting another wallet or waiting on DUST. */
export interface InventoryWallet {
  state(): {
    subscribe(observer: { next(state: InventoryState): void; error(error: unknown): void }): {
      unsubscribe(): void;
    };
  };
}

export type InventoryReadOutcome =
  | 'synced'
  | 'sync-timeout'
  | 'silent-timeout'
  | 'stream-error'
  | 'subscribe-error'
  | 'progress-error'
  | 'snapshot-regressed'
  | 'teardown-error';

/** Host-only categories. Never log wallet indices, balances, or provider errors. */
export interface InventoryProgressDiagnostic {
  readonly reason: 'disconnected' | 'behind' | 'ahead' | 'not-complete' | 'unknown';
  readonly lag: 'one' | 'two-to-ten' | 'more-than-ten' | undefined;
  readonly advanced: boolean;
}

function progressDiagnostic(
  progress: InventoryState['unshielded']['progress'],
  advanced: boolean,
): InventoryProgressDiagnostic {
  const { isConnected, appliedId, highestTransactionId } = progress;
  if (isConnected === false) return { reason: 'disconnected', lag: undefined, advanced };
  if (
    isConnected !== true ||
    typeof appliedId !== 'bigint' ||
    typeof highestTransactionId !== 'bigint'
  )
    return { reason: 'unknown', lag: undefined, advanced };
  const gap = highestTransactionId - appliedId;
  if (gap < 0n) return { reason: 'ahead', lag: undefined, advanced };
  if (gap === 0n) return { reason: 'not-complete', lag: undefined, advanced };
  return {
    reason: 'behind',
    lag: gap === 1n ? 'one' : gap <= 10n ? 'two-to-ten' : 'more-than-ten',
    advanced,
  };
}

/** Fixed, secret-free outcomes for host diagnostics; the public refusal stays generic. */
export function walletInventory(
  wallet: InventoryWallet,
  observe?: (outcome: InventoryReadOutcome, progress?: InventoryProgressDiagnostic) => void,
): Promise<FundingInventory> {
  return new Promise((resolve, reject) => {
    let subscription: { unsubscribe(): void } | undefined;
    let settled = false;
    let subscriptionFailed = false;
    let sawUnsynced = false;
    let lastProgress: InventoryState['unshielded']['progress'] | undefined;
    let lastAppliedId: bigint | undefined;
    let advanced = false;
    const report = (outcome: InventoryReadOutcome) => {
      try {
        observe?.(
          outcome,
          outcome === 'sync-timeout' && lastProgress
            ? progressDiagnostic(lastProgress, advanced)
            : undefined,
        );
      } catch {
        // Diagnostics cannot change the wallet admission decision.
      }
    };
    const finish = (state?: InventoryState, failure?: InventoryReadOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      // Defer synchronous emissions until subscribe has returned the owned teardown handle.
      queueMicrotask(() => {
        try {
          subscription?.unsubscribe();
        } catch {
          report('teardown-error');
          reject(new FundingPreflightError('FundingWalletUnavailable'));
          return;
        }
        if (!state || subscriptionFailed) {
          report(subscriptionFailed ? 'subscribe-error' : (failure ?? 'silent-timeout'));
          reject(new FundingPreflightError('FundingWalletUnavailable'));
          return;
        }
        try {
          const result = {
            synced: state.unshielded.progress.isStrictlyComplete(),
            balances: { ...state.unshielded.balances },
          };
          if (!result.synced) {
            report('snapshot-regressed');
            reject(new FundingPreflightError('FundingWalletUnavailable'));
            return;
          }
          report('synced');
          resolve(result);
        } catch {
          report('progress-error');
          reject(new FundingPreflightError('FundingWalletUnavailable'));
        }
      });
    };
    const deadline = setTimeout(
      () => finish(undefined, sawUnsynced ? 'sync-timeout' : 'silent-timeout'),
      5000,
    );
    try {
      subscription = wallet.state().subscribe({
        next(state) {
          try {
            // A confirmed deposit can precede the wallet's next indexed state. Allow
            // bounded catch-up, without admitting stale balances or retrying a send.
            const progress = state.unshielded.progress;
            if (progress.isStrictlyComplete()) finish(state);
            else {
              sawUnsynced = true;
              lastProgress = progress;
              if (typeof progress.appliedId === 'bigint') {
                if (lastAppliedId !== undefined && progress.appliedId > lastAppliedId)
                  advanced = true;
                lastAppliedId = progress.appliedId;
              }
            }
          } catch {
            finish(undefined, 'progress-error');
          }
        },
        error: () => finish(undefined, 'stream-error'),
      });
    } catch {
      subscriptionFailed = true;
      finish(undefined, 'subscribe-error');
    }
  });
}

/** Advisory inventory never replaces the queued preflight immediately before a deposit. */
export function inventoryRoute(
  config: Pick<FundingConfig, 'networkId' | 'bindingId' | 'manifestSha256' | 'assets'>,
  read: () => Promise<FundingInventory>,
  authorized: (header: string | undefined) => boolean,
): Route {
  return async (request, response, url) => {
    if (url.pathname !== '/v1/faucet/assets') return false;
    if (request.method !== 'GET') throw new HttpError(405, 'method not allowed');
    if (!authorized(request.headers.authorization))
      throw new HttpError(403, 'funding caller refused');
    const snapshot = await fundingInventory(read).catch(() => undefined);
    json(response, 200, {
      networkId: config.networkId,
      bindingId: config.bindingId,
      manifestSha256: config.manifestSha256,
      assets: config.assets.map((asset) => {
        const amount = asset.maxPerRequest < 10n ? asset.maxPerRequest : 10n;
        return {
          color: asset.color,
          amount: amount.toString(),
          availability: snapshot
            ? (snapshot.balances[asset.color] ?? 0n) >= amount
              ? 'available'
              : 'insufficient'
            : 'unavailable',
        };
      }),
    });
    return true;
  };
}

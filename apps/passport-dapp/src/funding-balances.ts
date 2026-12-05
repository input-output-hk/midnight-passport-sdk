import { parseFundingDiscovery, type DemoFundingAsset } from './funding.js';
import { fundingReadGuard } from './funding-read-guard.js';
import { fundingObservation, fundingPause } from './funding-observation.js';

export type FundingReadState = 'checking' | 'waiting' | 'ready' | 'unavailable';

export function fundingReadMessage(state: FundingReadState): string {
  return state === 'checking'
    ? 'Checking deposit availability…'
    : state === 'waiting'
      ? 'Waiting for the funding wallet to catch up; this may take a few minutes…'
      : state === 'unavailable'
        ? 'Availability could not be confirmed. Refresh to check again.'
        : '';
}

interface FundingBalanceView {
  readonly address: string;
  readonly color: string;
  readonly night: string;
  readonly fundedAsset: string;
  readonly assets: readonly DemoFundingAsset[];
}

function inventoryBudgetRemaining(background: boolean, now: () => number, startedAt: number) {
  return background ? 300_000 - (now() - startedAt) : Number.POSITIVE_INFINITY;
}

/** Reference-app read orchestration. All UI projections, including errors, share one fence. */
export function createFundingBalanceReader(options: {
  readonly current: () => { readonly address: string } | undefined;
  readonly color: () => string | undefined;
  readonly url: URL;
  readonly fetch: (
    url: string,
    init?: { signal?: AbortSignal },
  ) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;
  readonly show: (view: FundingBalanceView) => void;
  readonly unavailable: (address: string) => void;
  readonly state?: (state: FundingReadState) => void;
  readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly timeoutMs?: number;
  readonly now?: () => number;
}) {
  const begin = fundingReadGuard(options.current);
  const endpoint = options.url.toString();
  let active: AbortController | undefined;
  const read = async (
    address: string,
    optionsForRead: { readonly waitForInventory?: boolean } = {},
  ): Promise<{ night: string; fundedAsset: string } | undefined> => {
    active?.abort();
    const color = options.color();
    if (!color) return;
    const controller = new AbortController();
    active = controller;
    const current = begin(address);
    const isCurrent = () => !controller.signal.aborted && current();
    try {
      if (!isCurrent()) return;
      const url = new URL(endpoint);
      url.searchParams.set('accountAddress', address);
      // The funding wallet may need several minutes to catch up after a confirmed
      // deposit. Only repeat this GET observation, never the transfer or its ID.
      const background = optionsForRead.waitForInventory === true;
      const now = options.now ?? (() => performance.now());
      const startedAt = now();
      const attempts = background ? 60 : 3;
      let lastBalances: { night: string; fundedAsset: string } | undefined;
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (attempt > 0 && inventoryBudgetRemaining(background, now, startedAt) <= 0) {
          options.state?.('unavailable');
          return lastBalances;
        }
        options.state?.('checking');
        const body = (await fundingObservation(
          options.fetch,
          url.toString(),
          controller.signal,
          // Proxy budget: inventory (7s), health and ACC balance (30s), plus transport.
          options.timeoutMs ?? 45_000,
        )) as Record<string, unknown>;
        const balances = body?.balances as Record<string, unknown> | undefined;
        if (
          body?.accountAddress !== address ||
          typeof balances?.night !== 'string' ||
          !/^\d+$/.test(balances.night) ||
          typeof balances.fundedAsset !== 'string' ||
          !/^\d+$/.test(balances.fundedAsset)
        )
          throw new Error('ACC balance response is invalid');
        const discovery = parseFundingDiscovery(body, { requireAvailability: true });
        if (!isCurrent()) return;
        options.show({
          address,
          color,
          assets: discovery.assets,
          night: balances.night,
          fundedAsset: balances.fundedAsset,
        });
        lastBalances = { night: balances.night, fundedAsset: balances.fundedAsset };
        const waiting = discovery.assets.some((asset) => asset.availability === 'unavailable');
        if (!waiting || attempt === attempts - 1) {
          options.state?.(waiting ? 'unavailable' : 'ready');
          return lastBalances;
        }
        options.state?.('waiting');
        const remaining = inventoryBudgetRemaining(background, now, startedAt);
        if (remaining <= 0) {
          options.state?.('unavailable');
          return lastBalances;
        }
        await (options.pause ?? fundingPause)(
          Math.min((attempt + 1) * 1000, 10_000, remaining),
          controller.signal,
        );
        if (!isCurrent()) return;
      }
    } catch (error) {
      if (isCurrent()) {
        options.unavailable(address);
        options.state?.('unavailable');
        throw error;
      }
      return;
    } finally {
      if (active === controller) active = undefined;
    }
  };
  return Object.assign(read, { stop: () => active?.abort() });
}

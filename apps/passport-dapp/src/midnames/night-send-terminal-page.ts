import type { PassportAccount } from '@input-output-hk/mn-passport-protocol';
import type { DemoActionHost } from '../app-model.js';
import type { BrowserNightSendScope } from './night-send-journal.js';
import type { createConnectedNightSend } from './night-send-host.js';

export type ConnectedNightResult = Awaited<
  ReturnType<Awaited<ReturnType<typeof createConnectedNightSend>>['send']>
>;
export type FailedOriginal = { readonly leg: 'withdrawal' | 'deposit'; readonly hash: string };

export function failedNamedNightStatus({ leg, hash }: FailedOriginal): string {
  return `The original NIGHT ${leg} ${hash} is indexed as FAILURE in a node-canonical finalized block. Keep the original IDs and inspect the saved payment. Do not retry or start another payment automatically.`;
}

export function settledNamedNightStatus(
  result: ConnectedNightResult,
  repaired: boolean | 'terminal' = false,
): string {
  if (result.phase === 'completed')
    return repaired === 'terminal'
      ? 'The saved withdrawal and reviewed replacement NIGHT deposit finalized. The expired absent deposit ID remains in the audit history. Refresh the originally reviewed recipient ACC to check its balance.'
      : repaired
        ? 'The saved withdrawal and replacement NIGHT deposit finalized. The failed deposit ID remains in the audit history. Refresh the originally reviewed recipient ACC to check its balance.'
        : 'Both original NIGHT payment legs finalized. Refresh the originally reviewed recipient ACC to check its balance.';
  if (result.phase === 'withdrawal-failed' || result.phase === 'deposit-failed') {
    const leg = result.phase === 'withdrawal-failed' ? result.withdrawal : result.deposit;
    if (!leg) throw new Error('The failed original NIGHT leg is missing its transaction ID.');
    return failedNamedNightStatus({
      leg: result.phase === 'withdrawal-failed' ? 'withdrawal' : 'deposit',
      hash: leg.hash,
    });
  }
  return 'The original NIGHT payment remains pending. Keep its IDs and resume only those legs.';
}

/** Read-only operator inspection; it never submits a payment or releases the saved output. */
export function bindSavedNightInspection(
  host: DemoActionHost,
  button: HTMLButtonElement,
  status: HTMLElement,
  selectedScope: (account: PassportAccount | undefined) => BrowserNightSendScope | undefined,
) {
  button.addEventListener('click', async () => {
    const account = host.state.account;
    const wallet = host.state.devWallet;
    const scope = selectedScope(account);
    if (!scope || !wallet?.nightBridge || button.disabled) return;
    button.disabled = true;
    status.textContent = 'Checking the saved NIGHT deposit on the finalized chain.';
    try {
      const result = await wallet.nightBridge.inspectSavedDeposit(scope);
      if (host.state.account !== account || host.state.devWallet !== wallet) return;
      status.textContent =
        result.status === 'INCLUDED'
          ? `The saved deposit was included in finalized block ${result.includedHeight}. Check its original result before another payment.`
          : `The saved deposit was absent through finalized block ${result.finalized.height} after its validity window. It remains held; do not retry or start another payment.`;
    } catch {
      if (host.state.account === account && host.state.devWallet === wallet)
        status.textContent =
          'The saved deposit could not be checked. Keep its original IDs and do not retry.';
    } finally {
      if (host.state.account === account && host.state.devWallet === wallet)
        button.disabled = false;
    }
  });
}

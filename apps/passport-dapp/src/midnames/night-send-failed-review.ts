import type { DemoActionHost } from '../app-model.js';
import type { PassportAccount } from '@input-output-hk/mn-passport-protocol';
import { BINDING_ID } from '../connector.js';
import { traceOperation } from '../operation-trace.js';
import type { DevWallet } from '../wallet/contracts.js';
import type {
  NightSendIntent,
  NightSendLeg,
  NightSendRequest,
  NightUnresolvedObservation,
} from './night-send.js';
import type { BrowserNightSendRecord } from './night-send-journal.js';
import type { GuaranteedNightDepositScan } from './night-terminal-scan.js';
import { namedNightStatus, newNamedNightRequest } from './night-send-page-state.js';

export function checkedActiveNightRecord(active: BrowserNightSendRecord | undefined) {
  if (active && !active.withdrawal)
    throw new Error(
      'The original owner attempt has no transaction ID. Inspect it before another payment.',
    );
}

export function selectedNamedNightRequest(
  active: BrowserNightSendRecord | undefined,
  account: PassportAccount,
  bridge: string,
  name: string,
  amount: string,
) {
  return (
    active?.intent ??
    newNamedNightRequest({
      requestId: crypto.randomUUID(),
      name,
      amount,
      networkId: account.networkId,
      source: account.address,
      bridge,
    })
  );
}
import type { createConnectedNightSend } from './night-send-host.js';

export function submitNamedNight(
  connected: Awaited<ReturnType<typeof createConnectedNightSend>>,
  request: NightSendRequest,
  repairDeposit: boolean,
  repairTerminal = false,
) {
  if (repairTerminal) return connected.repairTerminalDeposit();
  return repairDeposit ? connected.repairFailedDeposit() : connected.send(request);
}

export function confirmPriorNightPayment(
  active: BrowserNightSendRecord | undefined,
  failedDeposit: boolean,
) {
  return (
    !active ||
    failedDeposit ||
    window.confirm(`${namedNightStatus(active)}\n\nCheck only these original legs now?`)
  );
}

export async function reviewFailedDepositPage(
  host: DemoActionHost,
  checkScope: () => void,
  original: NightSendIntent,
  withdrawal: NightSendLeg,
  failed: NightSendLeg,
  current: NightSendIntent | NightUnresolvedObservation,
) {
  const observation =
    'reason' in current
      ? `Current name status: ${current.reason}${current.currentTarget ? ` (${current.currentTarget})` : ''}`
      : `Current named ACC: ${current.target}`;
  const message = `Repair the failed NIGHT deposit?\n\nName: ${original.name}\n${observation}\nOriginally reviewed recipient ACC: ${original.target}\nOriginal binding: ${original.recipientBindingId ?? BINDING_ID}\nAmount: ${original.amount} NIGHT smallest units\nFinalized withdrawal: ${withdrawal.hash}\nFailed deposit: ${failed.hash}\n\nThis prepares a new deposit from the exact saved withdrawal output. It does not withdraw NIGHT again or send to a changed name target. The original transaction IDs remain in the journal. A new deposit may require a wallet fee. Continue?`;
  host.stage('review');
  const approved = window.confirm(message);
  checkScope();
  traceOperation(
    approved ? 'namedNight.failedDepositRepairApproved' : 'namedNight.failedDepositRepairDeclined',
    { requestId: original.requestId, withdrawal: withdrawal.hash, failedDeposit: failed.hash },
  );
  return approved;
}

export async function reviewTerminalDepositPage(
  host: DemoActionHost,
  checkScope: () => void,
  original: NightSendIntent,
  withdrawal: NightSendLeg,
  deposit: NightSendLeg,
  current: NightSendIntent | NightUnresolvedObservation,
  scan: GuaranteedNightDepositScan,
) {
  const observation =
    'reason' in current
      ? `Current name status: ${current.reason}`
      : `Current named ACC: ${current.target}`;
  const message = `Replace the expired, absent NIGHT deposit?\n\nName: ${original.name}\n${observation}\nOriginally reviewed recipient ACC: ${original.target}\nOriginal binding: ${original.recipientBindingId ?? BINDING_ID}\nAmount: ${original.amount} NIGHT smallest units\nFinalized withdrawal: ${withdrawal.hash}\nSaved deposit: ${deposit.hash}\nAbsent through finalized block: ${scan.finalized.height} (${scan.finalized.hash})\n\nThe saved signed deposit has passed its validity window and was absent through this finalized block. This prepares one new deposit from the exact saved withdrawal output, never a new withdrawal or a redirected payment. The original IDs and encrypted evidence remain in the journal. A new wallet fee may apply. Continue?`;
  host.stage('review');
  const approved = window.confirm(message);
  checkScope();
  traceOperation(
    approved
      ? 'namedNight.terminalDepositRepairApproved'
      : 'namedNight.terminalDepositRepairDeclined',
    { requestId: original.requestId, withdrawal: withdrawal.hash, deposit: deposit.hash },
  );
  return approved;
}

export async function ensureNamedNightFee(
  wallet: DevWallet,
  networkId: string,
  checkScope: () => void,
) {
  const feeWallet = await wallet.descriptor.connect(networkId);
  const dust = await feeWallet.getDustBalance();
  checkScope();
  if (dust.balance <= 0n)
    throw new Error('Fund the built-in wallet and wait for its DUST balance before sending NIGHT.');
}

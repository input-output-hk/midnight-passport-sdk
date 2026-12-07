import type { DemoActionHost } from '../app-model.js';
import { traceOperation } from '../operation-trace.js';
import type { DevWallet } from '../wallet/contracts.js';
import type { BrowserNightSendRecord, BrowserNightSendScope } from './night-send-journal.js';
import type { NightSendRequest } from './night-send.js';
import type { ConnectedNightResult, FailedOriginal } from './night-send-terminal-page.js';

export function recordNamedNightResult(
  host: DemoActionHost,
  request: NightSendRequest,
  result: ConnectedNightResult,
  repairedFrom?: string,
) {
  const receipt = {
    requestId: request.requestId,
    phase: result.phase,
    withdrawal: result.withdrawal.hash,
    ...(result.deposit && { deposit: result.deposit.hash }),
    ...(repairedFrom && { repairedFrom }),
  };
  host.record('namedNightPayment', receipt);
  traceOperation('namedNight.phase', receipt);
  if (result.phase.endsWith('-pending'))
    traceOperation('namedNight.pending', { requestId: request.requestId });
}

export async function terminalRepairAvailable(
  active: BrowserNightSendRecord | undefined,
  failed: FailedOriginal | undefined,
  wallet: DevWallet,
  scope: BrowserNightSendScope,
) {
  if (!active?.depositEvidence || failed || !wallet.nightBridge) return false;
  const scan = await wallet.nightBridge.inspectSavedDeposit(scope).catch(() => undefined);
  return scan?.status === 'ABSENT_AFTER_TTL';
}

export function repairedFrom(
  failed: FailedOriginal | undefined,
  terminal: boolean,
  active: BrowserNightSendRecord | undefined,
) {
  if (failed?.leg === 'deposit') return failed.hash;
  return terminal ? active?.deposit?.hash : undefined;
}

export function repairStatusKind(failed: FailedOriginal | undefined, terminal: boolean) {
  if (terminal) return 'terminal' as const;
  return failed?.leg === 'deposit';
}

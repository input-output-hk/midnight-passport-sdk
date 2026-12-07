import type { NightSendIntent, NightSendLeg } from './night-send.js';
import type { BrowserNightSendRecord, BrowserNightSendScope } from './night-send-journal.js';
import { validNightCredentialHex } from './night-send-credential.js';
import { checkedPaymentLegs } from './night-send-evidence-journal.js';
import { checkedRecoveryReviews } from './night-send-review-record.js';
import { checkedFailedDepositRecords } from './night-send-failed-deposit-record.js';
import {
  checkedDepositRepairChain,
  checkedTerminalDepositRecords,
} from './night-send-terminal-record.js';

/** Validate the entire active record before a read or a write uses any retained original. */
export function checkedRow(
  value: unknown,
  scope: BrowserNightSendScope,
  checkedIntent: (value: unknown) => NightSendIntent,
  checkedLeg: (value: unknown) => NightSendLeg,
): BrowserNightSendRecord | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Stored NIGHT payment is invalid.');
  const row = value as Record<string, unknown>;
  if (row.version !== 1 || !validNightCredentialHex(row.credentialId))
    throw new Error('Stored NIGHT payment is invalid.');
  if (
    row.ownerStartedAt !== undefined &&
    (typeof row.ownerStartedAt !== 'string' || !Number.isFinite(Date.parse(row.ownerStartedAt)))
  )
    throw new Error('Stored NIGHT owner attempt is invalid.');
  if (row.credentialId !== scope.credentialId)
    throw new Error('The original NIGHT payment belongs to another credential.');
  if (row.bindingId !== scope.bindingId || row.manifestSha256 !== scope.manifestSha256)
    throw new Error('The original NIGHT payment belongs to another binding.');
  const intent = checkedIntent(row.intent);
  const { withdrawal, deposit, depositEvidence } = checkedPaymentLegs(row, checkedLeg);
  const recoveryReviews = checkedRecoveryReviews(row.recoveryReviews, intent, withdrawal);
  const failed = checkedFailedDepositRecords(
    row.pendingFailedDepositRepair,
    row.failedDepositRepairs,
    intent,
    withdrawal,
    deposit,
    row.terminalDepositRepairs !== undefined,
  );
  const terminal = checkedTerminalDepositRecords(
    row.pendingTerminalDepositRepair,
    row.terminalDepositRepairs,
    intent,
    deposit,
    depositEvidence,
    checkedLeg,
  );
  if (failed.pending && terminal.review)
    throw new Error('Stored NIGHT deposit has competing repair reviews.');
  checkedDepositRepairChain(withdrawal, deposit, failed.history, terminal.repairs);
  return {
    version: 1,
    credentialId: scope.credentialId,
    ...(scope.bindingId && { bindingId: scope.bindingId, manifestSha256: scope.manifestSha256 }),
    intent,
    ...(row.ownerStartedAt && { ownerStartedAt: row.ownerStartedAt }),
    ...(withdrawal && { withdrawal }),
    ...(deposit && { deposit }),
    ...(depositEvidence && { depositEvidence }),
    ...(recoveryReviews && { recoveryReviews }),
    ...(failed.pending && { pendingFailedDepositRepair: failed.pending }),
    ...(failed.history && { failedDepositRepairs: failed.history }),
    ...(terminal.review && { pendingTerminalDepositRepair: terminal.review }),
    ...(terminal.repairs && { terminalDepositRepairs: terminal.repairs }),
  };
}

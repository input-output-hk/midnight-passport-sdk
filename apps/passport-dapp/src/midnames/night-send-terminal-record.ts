import type { NightSendIntent, NightSendLeg, NightUnresolvedObservation } from './night-send.js';
import type { BrowserNightSendRecord } from './night-send-journal.js';
import {
  checkedDepositEvidence,
  type BrowserNightDepositEvidence,
} from './night-send-evidence-journal.js';
import {
  checkedFailedDepositObservation,
  sameFailedDepositLeg,
  type FailedDepositObservation,
  type FailedDepositRepair,
} from './night-send-failed-deposit-record.js';
import { checkedNightTerminalReply } from '../wallet/night-terminal-reply.js';
import type { GuaranteedNightDepositScan } from './night-terminal-scan.js';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export interface TerminalDepositReview extends FailedDepositObservation {
  readonly originalDeposit: NightSendLeg;
  readonly reviewId: string;
  readonly scan: GuaranteedNightDepositScan;
  readonly approvedAt: string;
}

export interface TerminalDepositRepair extends TerminalDepositReview {
  readonly replacementDeposit: NightSendLeg;
  readonly originalEvidence: BrowserNightDepositEvidence;
}

function exactAnchor(scan: GuaranteedNightDepositScan, evidence: BrowserNightDepositEvidence) {
  return (
    scan.beforeSubmit.height === evidence.beforeSubmit.height &&
    scan.beforeSubmit.hash === evidence.beforeSubmit.hash
  );
}

function checkedAbsentScan(value: unknown, evidence: BrowserNightDepositEvidence) {
  const scan = checkedNightTerminalReply(value);
  if (scan.status !== 'ABSENT_AFTER_TTL' || !exactAnchor(scan, evidence))
    throw new Error('The saved NIGHT original has no exact terminal non-inclusion evidence.');
  return scan;
}

function checkedReview(
  value: unknown,
  intent: NightSendIntent,
  expected: NightSendLeg,
  evidence: BrowserNightDepositEvidence,
  checkedLeg: (value: unknown) => NightSendLeg,
): TerminalDepositReview {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Stored NIGHT terminal review is invalid.');
  const row = value as Record<string, unknown>;
  const originalDeposit = checkedLeg(row.originalDeposit);
  if (
    !sameFailedDepositLeg(originalDeposit, expected) ||
    typeof row.reviewId !== 'string' ||
    !UUID.test(row.reviewId) ||
    typeof row.approvedAt !== 'string' ||
    !Number.isFinite(Date.parse(row.approvedAt))
  )
    throw new Error('Stored NIGHT terminal review is invalid.');
  return {
    originalDeposit,
    reviewId: row.reviewId,
    scan: checkedAbsentScan(row.scan, evidence),
    ...checkedFailedDepositObservation(row as FailedDepositObservation, intent),
    approvedAt: row.approvedAt,
  };
}

function checkedHistory(
  history: unknown,
  intent: NightSendIntent,
  checkedLeg: (value: unknown) => NightSendLeg,
): readonly TerminalDepositRepair[] | undefined {
  if (history === undefined) return undefined;
  if (!Array.isArray(history) || history.length === 0 || history.length > 8)
    throw new Error('Stored NIGHT terminal repair history is invalid.');
  return history.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('Stored NIGHT terminal repair is invalid.');
    const row = value as Record<string, unknown>;
    const originalEvidence = checkedDepositEvidence(row.originalEvidence);
    const originalDeposit = checkedLeg(row.originalDeposit);
    const approved = checkedReview(row, intent, originalDeposit, originalEvidence, checkedLeg);
    return {
      ...approved,
      replacementDeposit: checkedLeg(row.replacementDeposit),
      originalEvidence,
    };
  });
}

/** Both repair kinds must form one unbroken, fork-free chain ending at the active deposit. */
export function checkedDepositRepairChain(
  withdrawal: NightSendLeg | undefined,
  deposit: NightSendLeg | undefined,
  failed: readonly FailedDepositRepair[] | undefined,
  terminal: readonly TerminalDepositRepair[] | undefined,
) {
  const links = [
    ...(failed ?? []).map((row) => ({ from: row.failedDeposit, to: row.replacementDeposit })),
    ...(terminal ?? []).map((row) => ({ from: row.originalDeposit, to: row.replacementDeposit })),
  ];
  if (!links.length) return;
  if (!withdrawal || !deposit || links.length > 8)
    throw new Error('Stored NIGHT deposit repair chain is invalid.');
  const byFrom = new Map(links.map((link) => [link.from.hash, link]));
  const to = new Set(links.map((link) => link.to.hash));
  const roots = links.filter((link) => !to.has(link.from.hash));
  if (byFrom.size !== links.length || to.size !== links.length || roots.length !== 1)
    throw new Error('Stored NIGHT deposit repair chain forks or repeats.');
  const root = roots[0];
  if (!root) throw new Error('Stored NIGHT deposit repair chain has no root.');
  let current = root.from;
  const seen = new Set<string>();
  for (let index = 0; index < links.length; index++) {
    const next = byFrom.get(current.hash);
    if (
      !next ||
      !sameFailedDepositLeg(next.from, current) ||
      next.to.hash === withdrawal.hash ||
      seen.has(current.hash)
    )
      throw new Error('Stored NIGHT deposit repair chain is inconsistent.');
    seen.add(current.hash);
    current = next.to;
  }
  if (byFrom.has(current.hash) || !sameFailedDepositLeg(current, deposit))
    throw new Error('Stored NIGHT deposit repair chain misses the active original.');
}

export function checkedTerminalDepositRecords(
  pending: unknown,
  history: unknown,
  intent: NightSendIntent,
  deposit: NightSendLeg | undefined,
  evidence: BrowserNightDepositEvidence | undefined,
  checkedLeg: (value: unknown) => NightSendLeg,
) {
  const repairs = checkedHistory(history, intent, checkedLeg);
  const review =
    pending === undefined
      ? undefined
      : deposit && evidence
        ? checkedReview(pending, intent, deposit, evidence, checkedLeg)
        : (() => {
            throw new Error('Stored NIGHT terminal review has no encrypted original.');
          })();
  return { review, repairs };
}

type Access = <T>(
  update: (row: BrowserNightSendRecord | undefined, tx: IDBTransaction) => T,
  write?: boolean,
) => Promise<T>;

/** One durable review and one atomic replacement fence for an exact post-TTL absent original. */
export function terminalDepositRepairMethods(
  access: Access,
  key: string,
  checkedIntent: (value: unknown) => NightSendIntent,
  checkedLeg: (value: unknown) => NightSendLeg,
  same: (left: unknown, right: unknown) => boolean,
) {
  return {
    async approveTerminalDepositRepair(
      intent: NightSendIntent,
      withdrawal: NightSendLeg,
      original: NightSendLeg,
      current: NightSendIntent | NightUnresolvedObservation,
      verifyTerminal: () => Promise<GuaranteedNightDepositScan>,
    ) {
      const expected = checkedIntent(intent);
      const first = checkedLeg(withdrawal);
      const deposit = checkedLeg(original);
      const observed = checkedFailedDepositObservation(current, expected);
      const terminal = await verifyTerminal();
      const reviewId = crypto.randomUUID();
      await access((row, tx) => {
        if (
          !row?.withdrawal ||
          !row.deposit ||
          !row.depositEvidence ||
          !same(row.intent, expected) ||
          !same(row.withdrawal, first) ||
          !sameFailedDepositLeg(row.deposit, deposit) ||
          row.pendingFailedDepositRepair ||
          (row.failedDepositRepairs?.length ?? 0) + (row.terminalDepositRepairs?.length ?? 0) >= 8
        )
          throw new Error('The original NIGHT deposit changed before terminal review.');
        const scan = checkedAbsentScan(terminal, row.depositEvidence);
        tx.objectStore('active').put(
          {
            ...row,
            pendingTerminalDepositRepair: {
              originalDeposit: deposit,
              reviewId,
              scan,
              ...observed,
              approvedAt: new Date().toISOString(),
            } satisfies TerminalDepositReview,
          },
          key,
        );
      }, true);
      return reviewId;
    },
    async fenceTerminalDepositRepair(
      intent: NightSendIntent,
      withdrawal: NightSendLeg,
      original: NightSendLeg,
      replacement: NightSendLeg,
      reviewId: string,
      verifyTerminal: () => Promise<GuaranteedNightDepositScan>,
      evidence: BrowserNightDepositEvidence,
    ) {
      const expected = checkedIntent(intent);
      const first = checkedLeg(withdrawal);
      const old = checkedLeg(original);
      const next = checkedLeg(replacement);
      const newEvidence = checkedDepositEvidence(evidence);
      const terminal = await verifyTerminal();
      await access((row, tx) => {
        const approved = row?.pendingTerminalDepositRepair;
        if (
          !row?.withdrawal ||
          !row.deposit ||
          !row.depositEvidence ||
          !approved ||
          !same(row.intent, expected) ||
          !same(row.withdrawal, first) ||
          !sameFailedDepositLeg(row.deposit, old) ||
          !sameFailedDepositLeg(approved.originalDeposit, old) ||
          approved.reviewId !== reviewId ||
          next.hash === first.hash ||
          next.hash === old.hash ||
          row.failedDepositRepairs?.some(
            (repair) =>
              repair.failedDeposit.hash === next.hash ||
              repair.replacementDeposit.hash === next.hash,
          ) ||
          row.terminalDepositRepairs?.some(
            (repair) =>
              repair.originalDeposit.hash === next.hash ||
              repair.replacementDeposit.hash === next.hash,
          ) ||
          (row.failedDepositRepairs?.length ?? 0) + (row.terminalDepositRepairs?.length ?? 0) >= 8
        )
          throw new Error('The terminal NIGHT deposit repair fence changed or was already used.');
        const scan = checkedAbsentScan(terminal, row.depositEvidence);
        if (
          scan.finalized.height !== approved.scan.finalized.height ||
          scan.finalized.hash !== approved.scan.finalized.hash
        )
          throw new Error('The reviewed finalized terminal block changed.');
        const {
          pendingTerminalDepositRepair: _pending,
          depositEvidence: oldEvidence,
          ...retained
        } = row;
        tx.objectStore('active').put(
          {
            ...retained,
            deposit: next,
            depositEvidence: newEvidence,
            terminalDepositRepairs: [
              ...(row.terminalDepositRepairs ?? []),
              {
                ...approved,
                replacementDeposit: next,
                originalEvidence: oldEvidence,
              } satisfies TerminalDepositRepair,
            ],
          },
          key,
        );
      }, true);
    },
  };
}

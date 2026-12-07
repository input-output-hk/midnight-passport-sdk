import type { NightSendIntent, NightSendLeg, NightUnresolvedObservation } from './night-send.js';
import type { BrowserNightSendRecord } from './night-send-journal.js';
import {
  checkedDepositEvidence,
  type BrowserNightDepositEvidence,
} from './night-send-evidence-journal.js';

const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{66}$/;
const BINDING = new Set(['acc-s3r1.1', 'acc-s3r1.1-zkir036']);
const REASON = new Set(['Absent', 'InvalidRecord', 'Expired', 'Unavailable', 'UnsupportedTarget']);

export interface FailedDepositObservation {
  readonly currentTarget?: string;
  readonly currentBindingId?: string;
  readonly unresolvedReason?: NightUnresolvedObservation['reason'];
}

export interface FailedDepositReview extends FailedDepositObservation {
  readonly failedDeposit: NightSendLeg;
  readonly reviewId: string;
  readonly approvedAt: string;
}

export interface FailedDepositRepair extends FailedDepositReview {
  readonly replacementDeposit: NightSendLeg;
  readonly failedDepositEvidence?: BrowserNightDepositEvidence;
}

function leg(value: unknown): NightSendLeg {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Stored NIGHT failed-deposit leg is invalid.');
  const row = value as Record<string, unknown>;
  if (
    typeof row.hash !== 'string' ||
    !HEX.test(row.hash) ||
    !Array.isArray(row.identifiers) ||
    row.identifiers.length === 0 ||
    row.identifiers.length > 32 ||
    row.identifiers.some((id) => typeof id !== 'string' || !ID.test(id)) ||
    new Set(row.identifiers).size !== row.identifiers.length
  )
    throw new Error('Stored NIGHT failed-deposit leg is invalid.');
  return { hash: row.hash, identifiers: [...row.identifiers] };
}

export function sameFailedDepositLeg(left: NightSendLeg, right: NightSendLeg): boolean {
  return (
    left.hash === right.hash &&
    left.identifiers.length === right.identifiers.length &&
    left.identifiers.every((id, index) => id === right.identifiers[index])
  );
}

export function checkedFailedDepositObservation(
  value: NightSendIntent | NightUnresolvedObservation | FailedDepositObservation,
  intent: NightSendIntent,
): FailedDepositObservation {
  const row = value as Record<string, unknown>;
  const reason = row.reason ?? row.unresolvedReason;
  const target = row.target ?? row.currentTarget;
  const binding = row.recipientBindingId ?? row.currentBindingId;
  if (reason === undefined) {
    if (typeof target !== 'string' || !HEX.test(target) || !BINDING.has(String(binding)))
      throw new Error('The failed-deposit name observation is invalid.');
    if (target === intent.target && binding !== intent.recipientBindingId)
      throw new Error('The originally reviewed ACC binding changed.');
    return { currentTarget: target, currentBindingId: String(binding) };
  }
  if (
    typeof reason !== 'string' ||
    !REASON.has(reason) ||
    (target !== undefined && (typeof target !== 'string' || !HEX.test(target))) ||
    (reason === 'UnsupportedTarget' && target === undefined) ||
    (!['Unavailable', 'UnsupportedTarget'].includes(reason) && target !== undefined) ||
    binding !== undefined
  )
    throw new Error('The failed-deposit name observation is invalid.');
  return {
    unresolvedReason: reason as NightUnresolvedObservation['reason'],
    ...(typeof target === 'string' && { currentTarget: target }),
  };
}

function review(
  value: unknown,
  intent: NightSendIntent,
  expected: NightSendLeg,
): FailedDepositReview {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Stored NIGHT failed-deposit review is invalid.');
  const row = value as Record<string, unknown>;
  const failedDeposit = leg(row.failedDeposit);
  if (
    !sameFailedDepositLeg(failedDeposit, expected) ||
    typeof row.reviewId !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.reviewId) ||
    typeof row.approvedAt !== 'string' ||
    !Number.isFinite(Date.parse(row.approvedAt))
  )
    throw new Error('Stored NIGHT failed-deposit review is invalid.');
  return {
    failedDeposit,
    reviewId: row.reviewId,
    ...checkedFailedDepositObservation(row as FailedDepositObservation, intent),
    approvedAt: row.approvedAt,
  };
}

function uniqueReplacement(
  failed: NightSendLeg,
  next: NightSendLeg,
  previous: NightSendLeg | undefined,
  seen: ReadonlySet<string | undefined>,
  mixed: boolean,
) {
  return (
    !seen.has(failed.hash) &&
    !seen.has(next.hash) &&
    failed.hash !== next.hash &&
    (mixed || !previous || sameFailedDepositLeg(previous, failed))
  );
}

/** Validate an unbroken history: every replacement becomes the next failed original. */
export function checkedFailedDepositRecords(
  pending: unknown,
  history: unknown,
  intent: NightSendIntent,
  withdrawal: NightSendLeg | undefined,
  deposit: NightSendLeg | undefined,
  mixed = false,
): { pending?: FailedDepositReview; history?: readonly FailedDepositRepair[] } {
  if ((pending !== undefined || history !== undefined) && (!withdrawal || !deposit))
    throw new Error('Stored NIGHT failed-deposit repair lacks its original legs.');
  if (
    history !== undefined &&
    (!Array.isArray(history) || history.length === 0 || history.length > 8)
  )
    throw new Error('Stored NIGHT failed-deposit history is invalid.');
  const seen = new Set([withdrawal?.hash]);
  const repairs: FailedDepositRepair[] = [];
  for (const item of (history ?? []) as unknown[]) {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new Error('Stored NIGHT failed-deposit history is invalid.');
    const row = item as Record<string, unknown>;
    const failed = leg(row.failedDeposit);
    const next = leg(row.replacementDeposit);
    if (!uniqueReplacement(failed, next, repairs.at(-1)?.replacementDeposit, seen, mixed))
      throw new Error('Stored NIGHT failed-deposit history is inconsistent.');
    const approved = review(row, intent, failed);
    repairs.push({
      ...approved,
      replacementDeposit: next,
      ...(row.failedDepositEvidence !== undefined && {
        failedDepositEvidence: checkedDepositEvidence(row.failedDepositEvidence),
      }),
    });
    seen.add(failed.hash);
  }
  const last = repairs.at(-1);
  if (!mixed && last && (!deposit || !sameFailedDepositLeg(last.replacementDeposit, deposit)))
    throw new Error('Stored NIGHT failed-deposit history is inconsistent.');
  const latest = pending === undefined || !deposit ? undefined : review(pending, intent, deposit);
  return {
    ...(latest && { pending: latest }),
    ...(repairs.length && { history: repairs }),
  };
}

type Access = <T>(
  update: (row: BrowserNightSendRecord | undefined, tx: IDBTransaction) => T,
  write?: boolean,
) => Promise<T>;

/** Approval and replacement are separate durable steps; neither is a withdrawal. */
export function failedDepositRepairMethods(
  access: Access,
  key: string,
  checkedIntent: (value: unknown) => NightSendIntent,
  checkedLeg: (value: unknown) => NightSendLeg,
  same: (left: unknown, right: unknown) => boolean,
) {
  return {
    async approveFailedDepositRepair(
      intent: NightSendIntent,
      withdrawal: NightSendLeg,
      failedDeposit: NightSendLeg,
      current: NightSendIntent | NightUnresolvedObservation,
      verifyFinality: () => Promise<boolean>,
    ) {
      const expected = checkedIntent(intent);
      const first = checkedLeg(withdrawal);
      const failed = checkedLeg(failedDeposit);
      const observed = checkedFailedDepositObservation(current, expected);
      if (!(await verifyFinality()))
        throw new Error('The saved NIGHT deposit failure is not canonically finalized.');
      const reviewId = crypto.randomUUID();
      await access((row, tx) => {
        if (
          !row?.withdrawal ||
          !row.deposit ||
          !same(row.intent, expected) ||
          !same(row.withdrawal, first) ||
          !same(row.deposit, failed) ||
          row.pendingTerminalDepositRepair ||
          (row.failedDepositRepairs?.length ?? 0) + (row.terminalDepositRepairs?.length ?? 0) >= 8
        )
          throw new Error('Only the exact failed NIGHT deposit can be reviewed for repair.');
        tx.objectStore('active').put(
          {
            ...row,
            pendingFailedDepositRepair: {
              failedDeposit: failed,
              reviewId,
              ...observed,
              approvedAt: new Date().toISOString(),
            } satisfies FailedDepositReview,
          },
          key,
        );
      }, true);
      return reviewId;
    },
    async fenceFailedDepositRepair(
      intent: NightSendIntent,
      withdrawal: NightSendLeg,
      failedDeposit: NightSendLeg,
      replacement: NightSendLeg,
      reviewId: string,
      verifyFinality: () => Promise<boolean>,
      evidence?: BrowserNightDepositEvidence,
    ) {
      const expected = checkedIntent(intent);
      const first = checkedLeg(withdrawal);
      const failed = checkedLeg(failedDeposit);
      const next = checkedLeg(replacement);
      const checkedEvidence = evidence && checkedDepositEvidence(evidence);
      if (!(await verifyFinality()))
        throw new Error('The saved NIGHT deposit failure is not canonically finalized.');
      await access((row, tx) => {
        const approved = row?.pendingFailedDepositRepair;
        if (
          !row?.withdrawal ||
          !row.deposit ||
          !approved ||
          !same(row.intent, expected) ||
          !same(row.withdrawal, first) ||
          !same(row.deposit, failed) ||
          !sameFailedDepositLeg(approved.failedDeposit, failed) ||
          approved.reviewId !== reviewId ||
          next.hash === first.hash ||
          next.hash === failed.hash ||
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
          throw new Error('The failed NIGHT deposit repair fence changed or was already used.');
        const {
          pendingFailedDepositRepair: _pending,
          depositEvidence: oldEvidence,
          ...retained
        } = row;
        tx.objectStore('active').put(
          {
            ...retained,
            deposit: next,
            ...(checkedEvidence && { depositEvidence: checkedEvidence }),
            failedDepositRepairs: [
              ...(row.failedDepositRepairs ?? []),
              {
                ...approved,
                replacementDeposit: next,
                ...(oldEvidence && { failedDepositEvidence: oldEvidence }),
              } satisfies FailedDepositRepair,
            ],
          },
          key,
        );
      }, true);
    },
  };
}

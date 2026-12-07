import {
  openBrowserNightSendJournal,
  type BrowserNightSendScope,
} from '../midnames/night-send-journal.js';
import {
  checkedNightBridgeOutput,
  exactNightBridgeOutput,
  type NightBridgeOutput,
} from '../midnames/night-bridge-output.js';
import { readFinalizedNightFailure, readFinalizedNightLeg } from '../midnames/night-finality.js';
import type { NightSendLeg } from '../midnames/night-send.js';
import type { SealedNightOriginal } from './night-original-seal.js';
import type { GuaranteedNightDepositScan } from '../midnames/night-terminal-scan.js';
import type { BrowserNightSendRecord } from '../midnames/night-send-journal.js';

function sameLeg(left: NightSendLeg | undefined, right: NightSendLeg): boolean {
  return (
    left?.hash === right.hash &&
    JSON.stringify(left.identifiers) === JSON.stringify(right.identifiers)
  );
}

function exactPriorForRepair(
  deposit: NightSendLeg,
  prior: NightSendLeg | undefined,
  kind: 'terminal' | undefined,
): boolean {
  return kind === 'terminal'
    ? prior === undefined || sameLeg(deposit, prior)
    : prior !== undefined && sameLeg(deposit, prior);
}

function sameOutput(left: NightBridgeOutput, right: NightBridgeOutput): boolean {
  return (
    left.transactionHash === right.transactionHash &&
    left.intentHash === right.intentHash &&
    left.outputNo === right.outputNo &&
    left.owner === right.owner &&
    left.type === right.type &&
    left.value === right.value
  );
}

function sameSeal(left: SealedNightOriginal | undefined, right: SealedNightOriginal): boolean {
  return !!(
    left &&
    left.version === 1 &&
    left.nonce.length === right.nonce.length &&
    left.ciphertext.length === right.ciphertext.length &&
    left.nonce.every((byte, index) => byte === right.nonce[index]) &&
    left.ciphertext.every((byte, index) => byte === right.ciphertext[index])
  );
}

async function verifiedPriorRepair(
  row: BrowserNightSendRecord,
  prior: NightSendLeg | undefined,
  reviewId: string | undefined,
  kind: 'terminal' | undefined,
  indexerUrl: string,
  nodeUrl: string,
  finalized: typeof readFinalizedNightLeg,
  failed: typeof readFinalizedNightFailure,
  scanTerminal?: (throughHeight: number) => Promise<GuaranteedNightDepositScan>,
) {
  const deposit = row.deposit;
  if (
    !deposit ||
    !reviewId ||
    !exactPriorForRepair(deposit, prior, kind) ||
    (await finalized(indexerUrl, nodeUrl, deposit))
  )
    throw new Error(
      kind === 'terminal'
        ? 'The previous NIGHT deposit has no exact terminal repair review.'
        : 'The previous NIGHT deposit has no verified failed-leg repair review.',
    );
  if (kind !== 'terminal') {
    const approved = row.pendingFailedDepositRepair;
    if (
      !approved ||
      approved.reviewId !== reviewId ||
      !sameLeg(approved.failedDeposit, deposit) ||
      !(await failed(indexerUrl, nodeUrl, deposit))
    )
      throw new Error('The previous NIGHT deposit has no verified failed-leg repair review.');
    return;
  }
  const approved = row.pendingTerminalDepositRepair;
  if (
    !row.depositEvidence ||
    !approved ||
    !scanTerminal ||
    approved.reviewId !== reviewId ||
    !sameLeg(approved.originalDeposit, deposit) ||
    (await failed(indexerUrl, nodeUrl, deposit))
  )
    throw new Error('The previous NIGHT deposit has no verified terminal repair review.');
  const scan = await scanTerminal(approved.scan.finalized.height);
  if (
    scan.status !== 'ABSENT_AFTER_TTL' ||
    scan.releaseAuthorized !== false ||
    scan.beforeSubmit.height !== row.depositEvidence.beforeSubmit.height ||
    scan.beforeSubmit.hash !== row.depositEvidence.beforeSubmit.hash ||
    scan.finalized.height !== approved.scan.finalized.height ||
    scan.finalized.hash !== approved.scan.finalized.hash
  )
    throw new Error('The previous NIGHT original has no exact terminal non-inclusion proof.');
}

/** Derive the spendable coin from the journaled, finalized withdrawal in the worker. */
export async function journaledNightBridgeOutput(
  scope: BrowserNightSendScope,
  target: string,
  supplied: NightBridgeOutput,
  indexerUrl: string,
  nodeUrl: string,
  factory: IDBFactory = indexedDB,
  finalized: typeof readFinalizedNightLeg = readFinalizedNightLeg,
  failed: typeof readFinalizedNightFailure = readFinalizedNightFailure,
  prior?: NightSendLeg,
  repairReviewId?: string,
  repairKind?: 'terminal',
  scanTerminal?: (throughHeight: number) => Promise<GuaranteedNightDepositScan>,
): Promise<NightBridgeOutput> {
  const proposed = checkedNightBridgeOutput(supplied);
  const journal = await openBrowserNightSendJournal(factory, scope);
  try {
    const row = await journal.readActive();
    if (
      !row?.withdrawal ||
      row.intent.target !== target ||
      row.intent.bridge !== proposed.owner ||
      row.intent.amount !== proposed.value.toString() ||
      row.withdrawal.hash !== proposed.transactionHash
    )
      throw new Error('The NIGHT deposit does not match the active withdrawal journal.');
    if (row.deposit) {
      await verifiedPriorRepair(
        row,
        prior,
        repairReviewId,
        repairKind,
        indexerUrl,
        nodeUrl,
        finalized,
        failed,
        scanTerminal,
      );
    } else if (prior || repairReviewId)
      throw new Error('The previous NIGHT deposit differs from the active journal.');
    const observed = await finalized(indexerUrl, nodeUrl, row.withdrawal);
    if (!observed) throw new Error('The original NIGHT withdrawal is not finalized.');
    const derived = exactNightBridgeOutput(row.intent, row.withdrawal, observed.transaction);
    if (!sameOutput(derived, proposed))
      throw new Error('The selected NIGHT coin does not come from the journaled withdrawal.');
    return derived;
  } finally {
    journal.close();
  }
}

/** The worker independently reads the strict IndexedDB fence before its only dispatch. */
export async function exactFencedNightDeposit(
  scope: BrowserNightSendScope,
  original: NightSendLeg,
  output: NightBridgeOutput,
  target: string,
  factory: IDBFactory = indexedDB,
  expectedSeal?: SealedNightOriginal,
): Promise<boolean> {
  const journal = await openBrowserNightSendJournal(factory, scope);
  try {
    const row = await journal.readActive();
    return (
      !!row &&
      row.intent.networkId === scope.networkId &&
      row.intent.source === scope.source &&
      row.credentialId === scope.credentialId &&
      row.intent.bridge === output.owner &&
      row.intent.target === target &&
      row.intent.amount === output.value.toString() &&
      row.withdrawal?.hash === output.transactionHash &&
      sameLeg(row.deposit, original) &&
      (!expectedSeal || sameSeal(row.depositEvidence?.sealedOriginal, expectedSeal))
    );
  } finally {
    journal.close();
  }
}

/** A replaced review or a competing replacement fence makes this exact prepared ID impossible to fence. */
export async function supersededUnfencedNightDeposit(
  scope: BrowserNightSendScope,
  original: NightSendLeg,
  output: NightBridgeOutput,
  target: string,
  reviewId: string,
  factory: IDBFactory = indexedDB,
): Promise<boolean> {
  const journal = await openBrowserNightSendJournal(factory, scope);
  try {
    const row = await journal.readActive();
    if (
      !row?.withdrawal ||
      !row.deposit ||
      row.intent.networkId !== scope.networkId ||
      row.intent.source !== scope.source ||
      row.credentialId !== scope.credentialId ||
      row.intent.bridge !== output.owner ||
      row.intent.target !== target ||
      row.intent.amount !== output.value.toString() ||
      row.withdrawal.hash !== output.transactionHash ||
      sameLeg(row.deposit, original) ||
      row.failedDepositRepairs?.some(
        (repair) => repair.reviewId === reviewId || sameLeg(repair.replacementDeposit, original),
      ) ||
      row.terminalDepositRepairs?.some(
        (repair) => repair.reviewId === reviewId || sameLeg(repair.replacementDeposit, original),
      )
    )
      return false;
    const competingReview = row.pendingFailedDepositRepair;
    if (
      competingReview &&
      competingReview.reviewId !== reviewId &&
      sameLeg(competingReview.failedDeposit, row.deposit)
    )
      return true;
    const competingTerminal = row.pendingTerminalDepositRepair;
    if (
      competingTerminal &&
      competingTerminal.reviewId !== reviewId &&
      sameLeg(competingTerminal.originalDeposit, row.deposit)
    )
      return true;
    const winningFence = row.failedDepositRepairs?.at(-1);
    const terminalFence = row.terminalDepositRepairs?.at(-1);
    return (
      !!(
        winningFence &&
        winningFence.reviewId !== reviewId &&
        sameLeg(winningFence.replacementDeposit, row.deposit)
      ) ||
      !!(
        terminalFence &&
        terminalFence.reviewId !== reviewId &&
        sameLeg(terminalFence.replacementDeposit, row.deposit)
      )
    );
  } finally {
    journal.close();
  }
}

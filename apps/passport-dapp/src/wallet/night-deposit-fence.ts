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

function sameLeg(left: NightSendLeg | undefined, right: NightSendLeg): boolean {
  return (
    left?.hash === right.hash &&
    JSON.stringify(left.identifiers) === JSON.stringify(right.identifiers)
  );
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
      if (
        !row.pendingFailedDepositRepair ||
        !repairReviewId ||
        row.pendingFailedDepositRepair.reviewId !== repairReviewId ||
        !sameLeg(row.pendingFailedDepositRepair.failedDeposit, row.deposit) ||
        (prior && !sameLeg(row.deposit, prior)) ||
        (await finalized(indexerUrl, nodeUrl, row.deposit)) ||
        !(await failed(indexerUrl, nodeUrl, row.deposit))
      )
        throw new Error('The previous NIGHT deposit has no verified failed-leg repair review.');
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
    const winningFence = row.failedDepositRepairs?.at(-1);
    return !!(
      winningFence &&
      winningFence.reviewId !== reviewId &&
      sameLeg(winningFence.replacementDeposit, row.deposit)
    );
  } finally {
    journal.close();
  }
}

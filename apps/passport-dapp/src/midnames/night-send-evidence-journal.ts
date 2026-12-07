import type { NightSendLeg } from './night-send.js';
import type { BrowserNightSendRecord } from './night-send-journal.js';
import {
  checkedSealedNightOriginal,
  type SealedNightOriginal,
} from '../wallet/night-original-seal.js';

const HEX = /^[a-f0-9]{64}$/;

export interface BrowserNightDepositEvidence {
  /** Node-canonical finalized block captured before this original could be sent. */
  readonly beforeSubmit: { readonly height: number; readonly hash: string };
  readonly sealedOriginal: SealedNightOriginal;
}

export function checkedDepositEvidence(value: unknown): BrowserNightDepositEvidence {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Stored NIGHT deposit evidence is invalid.');
  const row = value as Record<string, unknown>;
  const anchor = row.beforeSubmit as Record<string, unknown> | undefined;
  if (
    !anchor ||
    !Number.isSafeInteger(anchor.height) ||
    (anchor.height as number) < 0 ||
    typeof anchor.hash !== 'string' ||
    !HEX.test(anchor.hash)
  )
    throw new Error('Stored NIGHT deposit anchor is invalid.');
  return {
    beforeSubmit: { height: anchor.height as number, hash: anchor.hash },
    sealedOriginal: checkedSealedNightOriginal(row.sealedOriginal),
  };
}

export function checkedPaymentLegs(
  row: Record<string, unknown>,
  checkedLeg: (value: unknown) => NightSendLeg,
) {
  const withdrawal = row.withdrawal === undefined ? undefined : checkedLeg(row.withdrawal);
  const deposit = row.deposit === undefined ? undefined : checkedLeg(row.deposit);
  const depositEvidence =
    row.depositEvidence === undefined ? undefined : checkedDepositEvidence(row.depositEvidence);
  if (
    (deposit && !withdrawal) ||
    (deposit && deposit.hash === withdrawal?.hash) ||
    (depositEvidence && !deposit)
  )
    throw new Error('Stored NIGHT payment legs are inconsistent.');
  return { withdrawal, deposit, depositEvidence };
}

type Access = <T>(
  update: (
    row: BrowserNightSendRecord | undefined,
    tx: IDBTransaction,
    fail: (error: Error) => void,
  ) => T,
  write?: boolean,
  withHistory?: boolean,
) => Promise<T>;

export function fenceDepositEvidenceMethod(
  access: Access,
  key: string,
  checkedLeg: (value: unknown) => NightSendLeg,
) {
  return async (value: NightSendLeg, evidence: BrowserNightDepositEvidence): Promise<void> => {
    const original = checkedLeg(value);
    const checked = checkedDepositEvidence(evidence);
    await access((row, tx) => {
      if (!row?.withdrawal || row.deposit || row.withdrawal.hash === original.hash)
        throw new Error('The original deposit cannot be fenced.');
      tx.objectStore('active').put({ ...row, deposit: original, depositEvidence: checked }, key);
    }, true);
  };
}

import type { PassportNameService } from '@input-output-hk/mn-passport-account/names';
import {
  assertSameIntent,
  checkedLeg,
  observeRecovery,
  originalRecipientStillSupported,
  sameObservation,
  type NightSendIntent,
  type NightSendLeg,
  type NightUnresolvedObservation,
} from './night-send.js';
import type { openBrowserNightSendJournal } from './night-send-journal.js';
import type { BrowserNightDepositEvidence } from './night-send-evidence-journal.js';

type Journal = Awaited<ReturnType<typeof openBrowserNightSendJournal>>;
type Observation = NightSendIntent | NightUnresolvedObservation;

interface RepairPorts {
  readonly names: PassportNameService;
  readonly journal: Journal;
  readonly isSupportedRecipient: (address: string, networkId: string) => Promise<boolean | string>;
  readonly finalized: (leg: NightSendLeg) => Promise<boolean>;
  readonly failed: (leg: NightSendLeg) => Promise<boolean>;
  readonly review: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    failedDeposit: NightSendLeg,
    current: Observation,
  ) => Promise<boolean>;
  readonly prepareDeposit: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    reviewId: string,
  ) => Promise<{
    original: NightSendLeg;
    evidence?: BrowserNightDepositEvidence;
    dispatch(): Promise<void>;
    releaseIfSuperseded(): Promise<boolean>;
  }>;
  readonly checkScope: () => void;
}

/** Repair exactly one canonically failed deposit. The owner withdrawal is never entered. */
export async function repairFailedNightDeposit(ports: RepairPorts) {
  const { journal } = ports;
  ports.checkScope();
  const retained = await journal.readActive();
  if (!retained?.withdrawal || !retained.deposit)
    throw new Error('A saved NIGHT withdrawal and failed deposit are required for repair.');
  const { intent } = retained;
  const withdrawal = checkedLeg(retained.withdrawal);
  const failedDeposit = checkedLeg(retained.deposit);
  const canonicalFailure = async () =>
    (await ports.finalized(withdrawal)) &&
    !(await ports.finalized(failedDeposit)) &&
    (await ports.failed(failedDeposit));
  if (!(await canonicalFailure()))
    throw new Error('The saved NIGHT deposit has no canonical finalized FAILURE.');
  const current = await observeRecovery(intent, ports);
  if (!(await originalRecipientStillSupported(intent, ports)))
    throw new Error('The originally reviewed recipient ACC binding is no longer supported.');
  ports.checkScope();
  if (!(await ports.review(intent, withdrawal, failedDeposit, current)))
    throw new Error('The failed NIGHT deposit repair was declined. Its original IDs remain saved.');
  ports.checkScope();
  const reviewId = await journal.approveFailedDepositRepair(
    intent,
    withdrawal,
    failedDeposit,
    current,
    canonicalFailure,
  );
  const prepared = await ports.prepareDeposit(intent, withdrawal, reviewId);
  const replacement = checkedLeg(prepared.original);
  if (replacement.hash === withdrawal.hash || replacement.hash === failedDeposit.hash)
    throw new Error('The replacement NIGHT deposit must have a distinct transaction ID.');
  try {
    const rechecked = await observeRecovery(intent, ports);
    if (!sameObservation(current, rechecked))
      throw new Error('The named recipient changed during failed-deposit repair. Review again.');
    if (!(await originalRecipientStillSupported(intent, ports)))
      throw new Error('The originally reviewed recipient ACC binding changed during repair.');
    ports.checkScope();
    await journal.fenceFailedDepositRepair(
      intent,
      withdrawal,
      failedDeposit,
      replacement,
      reviewId,
      canonicalFailure,
      prepared.evidence,
    );
  } catch (error) {
    // The worker alone proves a competing review or fence before reverting its
    // unattempted reservation. A failed proof leaves the original retained.
    let released: boolean;
    try {
      released = await prepared.releaseIfSuperseded();
    } catch {
      throw new Error(
        'The NIGHT repair stopped before dispatch, and wallet reservation cleanup is unconfirmed. Reopen the account and wallet session, then reconcile saved original IDs before preparing again.',
        { cause: error },
      );
    }
    if (released)
      throw new Error(
        'Another tab superseded this NIGHT repair. The unused deposit preparation was released. Check the saved original before reviewing again.',
      );
    throw error;
  }
  try {
    await prepared.dispatch();
  } catch {
    // Admission may have succeeded. Preserve and reconcile only this replacement ID.
  }
  ports.checkScope();
  const completed = await ports.finalized(replacement).catch(() => false);
  const failed = completed ? false : await ports.failed(replacement).catch(() => false);
  const reread = await journal.readActive();
  if (!reread?.withdrawal || !reread.deposit) throw new Error('The NIGHT repair journal was lost.');
  assertSameIntent(intent, reread.intent);
  if (reread.withdrawal.hash !== withdrawal.hash || reread.deposit.hash !== replacement.hash)
    throw new Error('The NIGHT repair journal changed after dispatch.');
  return {
    phase: completed
      ? ('completed' as const)
      : failed
        ? ('deposit-failed' as const)
        : ('deposit-pending' as const),
    withdrawal,
    deposit: replacement,
    failedDeposit,
  };
}

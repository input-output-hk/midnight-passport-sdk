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
import type { GuaranteedNightDepositScan } from './night-terminal-scan.js';

type Journal = Awaited<ReturnType<typeof openBrowserNightSendJournal>>;
type Observation = NightSendIntent | NightUnresolvedObservation;

export interface TerminalRepairPorts {
  readonly names: PassportNameService;
  readonly journal: Journal;
  readonly isSupportedRecipient: (address: string, networkId: string) => Promise<boolean | string>;
  readonly finalized: (leg: NightSendLeg) => Promise<boolean>;
  readonly failed: (leg: NightSendLeg) => Promise<boolean>;
  readonly terminal: (throughHeight?: number) => Promise<GuaranteedNightDepositScan>;
  readonly review: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    original: NightSendLeg,
    current: Observation,
    scan: GuaranteedNightDepositScan,
  ) => Promise<boolean>;
  readonly prepareDeposit: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    reviewId: string,
    kind: 'terminal',
  ) => Promise<{
    original: NightSendLeg;
    evidence?: BrowserNightDepositEvidence;
    dispatch(): Promise<void>;
    releaseIfSuperseded(): Promise<boolean>;
  }>;
  readonly checkScope: () => void;
}

async function terminalOriginal(ports: TerminalRepairPorts) {
  const retained = await ports.journal.readActive();
  if (!retained?.withdrawal || !retained.deposit || !retained.depositEvidence)
    throw new Error('The saved NIGHT original has no complete encrypted terminal evidence.');
  const withdrawal = checkedLeg(retained.withdrawal);
  const old = checkedLeg(retained.deposit);
  if (
    !(await ports.finalized(withdrawal)) ||
    (await ports.finalized(old)) ||
    (await ports.failed(old))
  )
    throw new Error('The saved NIGHT deposit has an exact finalized result or no withdrawal.');
  return { intent: retained.intent, withdrawal, old };
}

/** Review a single terminally absent guaranteed original; never repeat its owner withdrawal. */
export async function repairTerminalNightDeposit(ports: TerminalRepairPorts) {
  const { journal } = ports;
  ports.checkScope();
  const { intent, withdrawal, old } = await terminalOriginal(ports);
  const scan = await ports.terminal();
  if (scan.status !== 'ABSENT_AFTER_TTL' || scan.releaseAuthorized !== false)
    throw new Error('The saved NIGHT deposit has no terminal non-inclusion proof.');
  const current = await observeRecovery(intent, ports);
  if (!(await originalRecipientStillSupported(intent, ports)))
    throw new Error('The originally reviewed recipient ACC binding is no longer supported.');
  ports.checkScope();
  if (!(await ports.review(intent, withdrawal, old, current, scan)))
    throw new Error('The terminal NIGHT deposit repair was declined. Its original remains held.');
  ports.checkScope();
  const reviewId = await journal.approveTerminalDepositRepair(
    intent,
    withdrawal,
    old,
    current,
    async () => scan,
  );
  const prepared = await ports.prepareDeposit(intent, withdrawal, reviewId, 'terminal');
  const replacement = checkedLeg(prepared.original);
  if (!prepared.evidence || replacement.hash === withdrawal.hash || replacement.hash === old.hash)
    throw new Error('The terminal replacement has no distinct encrypted original.');
  try {
    const rechecked = await observeRecovery(intent, ports);
    if (!sameObservation(current, rechecked))
      throw new Error('The named recipient changed during terminal repair. Review again.');
    if (!(await originalRecipientStillSupported(intent, ports)))
      throw new Error('The originally reviewed recipient ACC binding changed during repair.');
    ports.checkScope();
    await journal.fenceTerminalDepositRepair(
      intent,
      withdrawal,
      old,
      replacement,
      reviewId,
      () => ports.terminal(scan.finalized.height),
      prepared.evidence,
    );
  } catch (error) {
    let released: boolean;
    try {
      released = await prepared.releaseIfSuperseded();
    } catch {
      throw new Error(
        'The NIGHT terminal repair stopped before dispatch, and wallet reservation cleanup is unconfirmed. Reopen the account and reconcile original IDs.',
        { cause: error },
      );
    }
    if (released)
      throw new Error(
        'Another tab superseded this terminal repair. The unused preparation was released.',
      );
    throw error;
  }
  try {
    await prepared.dispatch();
  } catch {
    /* The submission answer may be lost after admission. Keep the replacement fenced. */
  }
  ports.checkScope();
  const completed = await ports.finalized(replacement).catch(() => false);
  const failed = completed ? false : await ports.failed(replacement).catch(() => false);
  const reread = await journal.readActive();
  if (!reread?.withdrawal || !reread.deposit)
    throw new Error('The NIGHT terminal repair journal was lost.');
  assertSameIntent(intent, reread.intent);
  if (reread.withdrawal.hash !== withdrawal.hash || reread.deposit.hash !== replacement.hash)
    throw new Error('The NIGHT terminal repair journal changed after dispatch.');
  return {
    phase: completed
      ? ('completed' as const)
      : failed
        ? ('deposit-failed' as const)
        : ('deposit-pending' as const),
    withdrawal,
    deposit: replacement,
    terminalOriginal: old,
  };
}

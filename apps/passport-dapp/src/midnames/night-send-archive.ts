import type { NightSendIntent, NightSendLeg } from './night-send.js';
import type { BrowserNightSendRecord } from './night-send-journal.js';

type Access = <T>(
  update: (row: BrowserNightSendRecord | undefined, tx: IDBTransaction) => T,
  write?: boolean,
  withHistory?: boolean,
) => Promise<T>;

/** Archive only the exact current deposit; failed predecessors remain in the row. */
export function archiveCompletedNightSend(
  access: Access,
  key: string,
  historyKey: (requestId: string) => string,
  checkedIntent: (value: unknown) => NightSendIntent,
  checkedLeg: (value: unknown) => NightSendLeg,
  same: (left: unknown, right: unknown) => boolean,
) {
  return async (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    deposit: NightSendLeg,
    finalized: (original: NightSendLeg) => Promise<boolean>,
  ) => {
    const expected = checkedIntent(intent);
    const first = checkedLeg(withdrawal);
    const second = checkedLeg(deposit);
    if (!(await finalized(first)) || !(await finalized(second)))
      throw new Error('Both original NIGHT payment legs must be final before archiving.');
    await access(
      (row, tx) => {
        if (
          !row?.withdrawal ||
          !row.deposit ||
          !same(row.intent, expected) ||
          !same(row.withdrawal, first) ||
          !same(row.deposit, second) ||
          row.pendingFailedDepositRepair
        )
          throw new Error('The original NIGHT payment is not ready to archive.');
        tx.objectStore('history').add(
          { ...row, archivedAt: new Date().toISOString() },
          historyKey(row.intent.requestId),
        );
        tx.objectStore('active').delete(key);
      },
      true,
      true,
    );
  };
}

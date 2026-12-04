/** A proof POST may be interrupted only for a saved, canonically finalized
 * withdrawal whose deposit has not been fenced. An unreadable journal or
 * unfinalized withdrawal must leave the request alone.
 * @param {() => Promise<{withdrawal?: string | null, deposit?: string | null} | undefined>} readActive
 * @param {(hash: string) => Promise<unknown>} canonicalTransaction
 */
export async function finalizedUnfencedWithdrawal(readActive, canonicalTransaction) {
  let active;
  try {
    active = await readActive();
  } catch {
    return false;
  }
  if (!active?.withdrawal || active.deposit) return false;
  try {
    await canonicalTransaction(active.withdrawal);
    return true;
  } catch {
    return false;
  }
}

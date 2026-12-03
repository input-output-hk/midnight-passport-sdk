// Only an explicitly reconciled, pre-submit setup refusal may reuse a wallet.
const outcomes = new Set(['proving-failed-before-submit', 'setup-failed-before-submit']);

/** @param {unknown} receipt
 * @returns {receipt is {status:string,submissions:string[],transactions:Record<string,string>,reconciliation?:{outcome:string}}} */
function noRecordedSubmit(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return false;
  const row = /** @type {Record<string, unknown>} */ (receipt);
  return (
    Array.isArray(row.submissions) &&
    row.submissions.length === 0 &&
    row.transactions !== null &&
    typeof row.transactions === 'object' &&
    !Array.isArray(row.transactions) &&
    Object.keys(row.transactions).length === 0
  );
}

/** @param {unknown} receipt */
export function retryableBeforeSubmit(receipt) {
  return (
    noRecordedSubmit(receipt) &&
    receipt.status === 'pre-submit-refused' &&
    typeof receipt.reconciliation?.outcome === 'string' &&
    outcomes.has(receipt.reconciliation.outcome)
  );
}

/** @param {unknown} receipt */
export function setupRefusalBeforeSubmit(receipt) {
  return noRecordedSubmit(receipt) && receipt.status === 'intent';
}

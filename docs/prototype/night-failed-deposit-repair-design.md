# Failed named NIGHT deposit repair: implementation contract

Status: local source implementation for #318. Journal, core and worker-fence
unit checks pass. Browser and native Ledger 9 failure-to-success qualification
remain open; do not present this as a proven live repair.

## Starting state

A named NIGHT payment has one saved, node-canonically finalized `SUCCESS`
withdrawal into the device wallet bridge and one saved, node-canonically
finalized indexer `FAILURE` deposit. The active browser journal still owns the
request, credential, source binding, reviewed name, recipient ACC, withdrawal
ID, and failed deposit ID. A pending, unavailable, or `PARTIAL_SUCCESS` deposit
is **not** eligible.

## Required transition

1. Reopen the exact journal. Verify the withdrawal `SUCCESS` and deposit
   `FAILURE` against ordered identifiers, decoded transactions, and the same
   node-canonical finalized chain. Verify the originally reviewed recipient
   ACC binding and that the device wallet still observes the exact unspent
   withdrawal output. Failure or unavailable evidence leaves the row intact.
2. Resolve the name again. A changed, absent, or unavailable name cannot
   redirect the saved withdrawal; the review names the current observation and
   the **original** recipient ACC. Require fresh explicit approval even if the
   name still points to that ACC. Record this repair approval durably against
   the failed deposit ID before preparing another transaction. Give each
   approval a unique ID; a later tab's approval invalidates the first tab's
   worker preparation and final fence.
3. Prepare one new `deposit_unshielded` transaction using only the original
   bridge output and the originally reviewed recipient. The worker must check
   the durable repair approval and canonical failed leg before releasing its
   prior in-memory prepared transaction. Do not call the ACC withdrawal or
   request an owner passkey for this repair.
4. Immediately before dispatch, recheck name observation, recipient binding,
   output, and selected wallet/account scope. In one strict IndexedDB
   transaction, append the failed deposit and its approval to retained history
   and fence the **new** deposit ID. A stale tab must lose the compare-and-swap.
   Dispatch only that fenced new ID once. A lost submit answer preserves it for
   exact-original reconciliation; never prepare a replacement on a timeout.
5. A new `FAILURE` may enter the same reviewed transition again with a bounded
   attempt count. A `SUCCESS` archives the payment with withdrawal, all failed
   deposits and the successful deposit. No failure observation is itself
   permission to retry.

## Implemented boundaries

- Normal `sendNightByName` remains read-only for a failed leg. The separate
  `repairFailedNightDeposit` operation requires fresh review and canonical
  failure before proof, before fencing and in the worker.
- The v1 journal validates optional approval and bounded failed-attempt
  history, then atomically replaces the current deposit ID. Prior IDs remain
  available in the archived record after success.
- The worker derives the same output from the saved finalized withdrawal and
  verifies the exact failed deposit plus durable review before clearing an
  attempted in-memory deposit. Its submission check still requires the new
  fenced ID.
- The page checks DUST for the new leg and presents a separate repair review
  naming the failed ID, original ACC, current name observation and no second
  withdrawal.

## Qualification

Unit checks include canonical failure, exact output, durable review, decline,
name change before dispatch, lost response, reload and two-tab compare-and-swap.
Remaining tests should cover unsupported recipient, missing DUST, stale scope,
storage failure, proof refusal, repeated failure and successful archive.
If another tab replaces the review or wins the fence after this wallet worker
prepared its unsigned replacement, the losing tab must not dispatch. The
unattempted wallet reservation may block further preparation in that worker
until the account and wallet session are reopened. Reconcile the active journal
and any winning deposit ID first; never resend the withdrawal or infer that a
missing submission reply is safe to retry. An exact unfenced-reservation
release operation is tracked in
[follow-up #398](https://github.com/input-output-hk/midnight-passport-sdk/issues/398),
not part of this source-qualified flow.
Browser tests: two contexts sharing IndexedDB must produce at most one new
deposit ID, never a second withdrawal or credential ceremony; reload must
reconcile the current ID and retain prior failures. Native Ledger 9 acceptance
needs one deliberately failed deposit whose original bridge output is proven
still available, a fresh reviewed repair, one successful new deposit, and
node-pinned source/recipient balance and transaction receipts. Until that paid
run passes, describe any source-only implementation as unqualified.

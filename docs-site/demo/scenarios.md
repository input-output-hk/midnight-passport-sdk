# Try the demo in learning order

The [application setup](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/apps/README.md) is the source for exact commands and service configuration. These scenarios explain what to observe once the local stack is healthy.

For the local `.night` walkthrough, run the [Midnames launcher](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/README.md#open-the-local-passport-and-midnames-demo)
first. It attaches to a compatible running Ledger 9 stack or starts its own
fallback project, verifies the claimed name and ACC, then opens the opt-in
JubJub page. A fresh chain begins in account setup mode and needs a separate
registry bootstrap and name claim.

For the experimental Compact 0.36.1 key-generation ACC, use the
[explicit local candidate profile](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/README.md#provisional-acc-local-demo-profile)
with verified assets and a dedicated browser profile. Its build, reader and
named NIGHT guards admit only the exact local candidate pin. The combined
account creation, paid claim and named payment passed in a
[one-head local synthetic-passkey run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-onehead-create-claim-pay-20261122.json).
Physical passkey, online naming and released binding remain separate gates.
The candidate page explains that generic wallet-address withdrawal is unavailable;
use its opt-in named NIGHT route for an ACC-to-ACC payment. A fresh device wallet
needs its own NIGHT output and DUST registration before paying that route's fee.
The [synthetic local funding command](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/README.md#prepare-a-synthetic-browser-wallet-for-named-sends)
is a one-time operator step while the demo's shared sponsor lease is free.
For a candidate sender and an activated old-binding recipient on the same local
chain, the launcher offers `--mixed-recipient` with `--night-send`. It starts a
separate pinned proof service on port 8788; the payment review displays both
ACC bindings and the saved original retains the recipient binding through
recovery. A [connected shared-chain browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-to-old-connected-browser-night-20261123.json)
finalized a mixed payment and recovered a second payment's saved withdrawal
after the recipient proof was interrupted. Its sender was funded earlier and
used a synthetic credential. A later [fresh local candidate run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-fresh-funding-named-night-20261123.json)
deployed another mock-passkey ACC, confirmed one 10 NIGHT credit, registered
DUST for its separately funded device wallet, and finalized a reviewed 1 NIGHT
payment to that old-binding recipient. The balances moved 10/6 → 9/7. An
earlier ambiguous funding original remains pending; long-proof recovery,
physical passkey and online qualification remain open.

1. **Create an ACC:** choose a supported P-256 or JubJub route, review maintenance-authority retirement and the actual passkey request, then wait for a confirmed address. Note the binding and network.
   On the opt-in standalone Midnames profile, **Register a .night name** on Balances is optional after activation; you can return later. Enter a local name or select **Suggest a local .night name** for a random `demo-<24 hex characters>.night` candidate, then select **Continue registration** to check availability and see the four-minute quote. A suggestion alone does not register or reserve a name. **Approve with passkey** prepares the claim and displays the payment terms; **Confirm payment and register** sends it. Continuing after an expired unsent or unprepared attempt runs the sponsor's safety checks and archives that original when safe. A later account's quote can also archive an exact confirmed success. The single local sponsor serves one prepared claim at a time; an uncertain original blocks new quotes. A two-lane candidate source preview can route distinct browser profiles to separate funded sponsors; a [shared-chain native run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-browser-local-owner-proof-lostack-20261204.json) registered both after one browser lost its dispatch response, with one dispatch each. This qualifies the local mock-passkey route, not independent online writers or physical passkeys. Receipts and manual recovery controls remain under **Receipt and recovery details**. Registration is complete only when the original transaction and registry binding match the ACC.
2. **Reopen it:** use the enrolled credential and stored record, or a known address where the route is supported. Observe that login does not automatically connect a wallet or enroll a full owner.
   For a local `.night` claim, reopening the same ACC with another credential does not inherit the first credential's retained receipt. The panel reports that local claim conflict and asks for the original credential and receipt.
3. **Compare balances:** view ACC holdings and separately connect or refresh the person's HD wallet. They have different addresses and balances.
4. **Deposit:** use the separately enabled local funding path or an asset-holding wallet. Observe the funding transaction and later ACC balance. The sponsor pays fees only. An uncertain local funding request remains reserved until operator reconciliation; the legacy NIGHT gas-rejection recovery is described in the [funding operations guide](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/apps/passport-funding-service/README.md).
   For the local `.night` receive use case, the separate [sender example](https://github.com/input-output-hk/midnight-passport-sdk/tree/passport-acc-prototype/examples/midnames-local#review-the-named-deposit-in-the-sender-browser) shows the resolved ACC and shielded deposit on a localhost review page before dispatch. Its automated isolated `undeployed` run at signed `b87ed6c` finalized one deposit and verified the owner's held coin. A later [shared-chain run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-paidfix-deposit-20261118.json) on signed `8165c73` sent to an existing claimed name and ACC; the saved mock-passkey owner opened that same account and read the exact chain-verified 10-unit holding. A human-run sender journey, real authenticator and online `passport.night` remain unqualified.
5. **Withdraw with an owner:** review exact asset, amount, destination, route and credential purpose. A value-capable call path is required. For shielded value, select an exact-value coin; partial shielded withdrawal is refused.
   The local [named NIGHT owner example](https://github.com/input-output-hk/midnight-passport-sdk/tree/passport-acc-prototype/examples/midnames-local#review-the-two-leg-night-payment-in-the-owner-browser) reviews both ACC operations in a separate browser page before a synthetic owner signature. Its automated `undeployed` run at signed `ec83ce9` completed withdrawal, original-intent recovery and deposit with 10/0 → 6/0 → 6/4 ACC balances. The opt-in Passport demo [connected browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-connected-browser-night-send-20261122.json) later created a fresh mock-passkey ACC and completed a named 4 NIGHT payment to an earlier claimed ACC. The browser reconciled both original IDs after a deposit interruption; source/recipient balances became 6/28. A later one-head local run combined a new claim and named payments in one synthetic-passkey profile. A separate [Compact 0.36.1 connected browser receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-connected-browser-night-send-20261123.json) finalized both legs of one reviewed 1 NIGHT payment with release prover `9.0.2`. A read-only continuation reopened and refreshed the same ACC and checked sender/recipient balances of 9/5 at one finalized block. Physical passkey consent and online naming remain unqualified.
6. **Issue and use a bounded grant:** approve scope, await publication, then make a matching withdrawal. Compare the grantee route with a full-owner route. Revoke on-chain rather than merely clearing a local key.
7. **Inspect Activity and Audit:** retain a public operation reference even after cancellation or uncertainty. A new click is not safe until the prior result is reconciled.

A [combined local two-browser receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-two-browser-complete-journey-20261204.json)
links account activation, paid name registration, separate ACC funding,
sender-wallet DUST and a named payment of 1 smallest unit of NIGHT in the same
two mock-passkey profiles. Both payment legs and name bindings were rechecked
at node-finalized blocks. The browser approvals were automated; this does not
qualify human consent, physical passkeys, or online naming.

The [saved-credential owner continuity check](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-saved-name-owner-continuity-20261204.json)
later reopened both named ACCs in fresh Chrome processes. Each retained mock
passkey rederived its original public name-owner commitment, and a separate
node-finalized read confirmed both names still targeted their ACCs. It sent no
new claim, funding or payment. This is a safe reopening demonstration while
the same saved credential exists; it does not demonstrate recovery after losing
all passkeys or a real Chrome/Safari provider.

An [exact-head follow-up on those two accounts](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-sequential-funding-named-night-20261204.json)
credited each ACC once on the same continuously running funding service and
then finalized one reviewed named NIGHT payment. The first funding action was
a fenced direct service request to Chrome 1's ACC; the second came from Chrome
2's funding UI. After temporary inventory unavailability, both credits were
confirmed without a service restart. Both ACC state bytes matched the node at
one finalized block, and read-only browser reopen displayed 17/23 smallest
NIGHT units. The measured recovery times are first observed samples, not a
provider root-cause diagnosis or an online or physical-passkey qualification.

A [further exact-head local run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-two-browser-ui-funding-named-night-20261204.json)
used one funding UI click from each retained mock-passkey Chrome profile on
the same running sponsor. Their ACC balances moved 17/23 to 27/33 smallest
NIGHT units; all four funding transactions finalized and inventory recovered
without a restart.
One reviewed named NIGHT payment finalized both legs. A node-checked same-block
read and read-only browser reopen agreed on 26/34 smallest NIGHT units, with no
observed mutation request. The provider cause and online or physical-provider behavior remain
open.

A later [exact-review-guard local payment receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/0472245e13e49129e0d4a48dcf2138530bd82773/examples/midnames-local/evidence/shared-ledger9-exact-review-guard-payment-20261205.json)
records one
headless mock-passkey sender click after fresh node-pinned name and ACC reads.
The browser accepted one full-route review and one matching credential
ceremony, then saved distinct successful withdrawal and deposit IDs. A
separate same-block node/indexer check found 31/49 smallest NIGHT units in
the two ACCs. This is a local synthetic payment; it does not demonstrate
physical passkey approval or online name authority.

Some scenarios require real provider capability, complete rosters, sufficient funding, and a compatible localnet. A synthetic browser test or source check does not establish all of these. [Testing and qualification](/operations/quality) identifies the evidence tier and remaining limits.

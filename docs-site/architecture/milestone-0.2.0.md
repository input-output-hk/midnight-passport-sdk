---
pageClass: comparison-page
---

# What remains for 0.2.0?

**Milestone issue snapshot: 5 December 2026.** The [0.2.0 milestone](https://github.com/input-output-hk/midnight-passport-sdk/milestone/2) has **21 open issues and four closed issues** (#244, #317, #334, and #372). Of the five connected Midnames issues, [#315](https://github.com/input-output-hk/midnight-passport-sdk/issues/315), [#247](https://github.com/input-output-hk/midnight-passport-sdk/issues/247), [#316](https://github.com/input-output-hk/midnight-passport-sdk/issues/316), and [#318](https://github.com/input-output-hk/midnight-passport-sdk/issues/318) remain open because their full acceptance extends beyond the demonstrated local subset. The published package release remains [0.1.0-rc9](https://github.com/input-output-hk/midnight-passport-sdk/releases/tag/sdk-v0.1.0-rc9). Merged source and local receipts do not qualify an online network, real passkey provider, or a new release.

At signed source `5c568e4`, the consolidated
[PR #396](https://github.com/input-output-hk/midnight-passport-sdk/pull/396)
had 20 passing hosted jobs. Its local synthetic
two-browser journey includes separately registered names, separate funding
UI clicks, a finalized named NIGHT payment, and read-only recovery checks.
A later [saved-credential continuity check](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-saved-name-owner-continuity-20261204.json)
reopened both ACCs and rederived their owner commitments after fresh browser
processes, then checked their current registry targets at a node-finalized
block. That is local retained-credential evidence. Positive online authority,
physical passkeys, and same-name recovery after total credential loss remain
open; #317's independent shielded receive is the closed issue in this chain.

A later [guarded local payment receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-guarded-two-browser-payment-20261204.json)
at signed source `2509226a` requalified the two retained mock-passkey
accounts with an exact automated review. One ordinary named NIGHT payment
finalized both legs; a second resumed the original deposit after a controlled
proof interruption. Node-checked balances moved 35/45 → 34/46 → 33/47
smallest NIGHT units. This advances #318's local recovery gate, while its
online/provider/name-policy gates and #315/#247/#316 remain open.

A [5 December Chromium/WebKit local journey](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-chromium-webkit-named-night-20261205.json)
activated two ACCs with independent persistent Playwright profiles and mock
passkeys, registered different names through overlapping claim lanes, funded
both accounts through their UIs, and finalized one reviewed named NIGHT send.
Read-only reopened profiles confirmed 10/10 → 9/11 smallest NIGHT units. This qualifies the local
cross-engine synthetic path, while physical Safari passkeys, online name
authority and release acceptance remain open.

A [same-chain read-only node/indexer check](https://github.com/input-output-hk/midnight-passport-sdk/blob/1818b386bf0b29fcf0eaff54a1330ddb925366a7/examples/midnames-local/evidence/shared-ledger9-independent-node-mapping-20261205.json)
then decoded both registered names to their activated ACC contract targets
from each source's matching registry and ACC bytes at finalized block 213678.
It refused swapped expected targets without writing a success receipt. This
strengthens local #315/#247 reader substitution; it leaves online provider
independence and the missing known public name→ACC mapping open.

A later [node-pinned local named payment](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-node-pinned-value-payment-20261205.json)
at signed source `0d9f8320` finalized one automated synthetic NIGHT withdrawal
and ACC deposit on the shared Ledger 9 chain. The pre-send browser/service
read showed 33/47 smallest NIGHT units. A separate finalized-block comparison
matched registry and both ACC states to the node and decoded 32/48 smallest
NIGHT units after the send. This advances #318's local proof after the page's
new node-pinned pre-review reads. The runner did not validate the full review
message; physical consent, online authority and wider
recovery still require separate qualification.

A later [exact-review-guard native payment](https://github.com/input-output-hk/midnight-passport-sdk/blob/0472245e13e49129e0d4a48dcf2138530bd82773/examples/midnames-local/evidence/shared-ledger9-exact-review-guard-payment-20261205.json)
at signed source `1acf00a6` used a fresh finalized name/ACC/balance read and a
verified local wallet bridge. One browser click accepted one byte-matched
review and one matching credential ceremony, each fsynced before approval.
The saved withdrawal and deposit finalized at blocks 215146 and 215158; a
separate same-block node/indexer check at block 215165 matched the registry
and both ACC states at 31/49 smallest NIGHT units. Two pre-submit diagnostics
were archived without leg IDs and left balances unchanged. This advances
[#318](https://github.com/input-output-hk/midnight-passport-sdk/issues/318)
and the local qualification follow-up
[#397](https://github.com/input-output-hk/midnight-passport-sdk/issues/397).
#318 remains open for its broader acceptance gates; #397 remains open until
the consolidated PR merges.
Human consent, physical passkeys and online authority remain unqualified.

The milestone groups candidate work; it does not commit every Passport v1.0 promise to one SDK release. [Architecture conformance](/architecture/conformance) maps the implemented subset to the broader target. [The host guide](/guides/hosts#midnames-source-preview) links the local operator and demo recipes.

**Later isolated evidence, 23 November 2026:** The
[Compact 0.36.1 name-control receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-name-control-20261123.json)
records a paid, synthetic owner-proved `create_domain` and a separate
owner-authorized `transfer_domain` against the same activated ACC. Both exact
originals indexed `SUCCESS` at node-checked canonical blocks, and the
registry retained the ACC target while the owner commitment changed. The
newer compiler reproduced all 13 existing registry verifier keys. This
closes #363's isolated write/control evidence gate locally; its operator and
conformance documentation is part of this source change. The ordinary demo
continues to use its separately pinned 0.35 registry profile, and the broader
#316 browser/provider and online gates remain open.

A subsequent [isolated Chromium proof check](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-browser-owner-proof-20261123.json) used the pinned 0.36.1 browser
client, a virtual PRF credential and the release prover. It displayed a
fixture-supplied quote before automated approval, proved an unsent claim, and recovered the same
owner commitment after reload. A later [connected Passport page receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-page-claim-20261123.json)
records one reviewed quote, owner proof, sponsor preparation, and dispatch on
the isolated Ledger 9 chain. After the sponsor response was lost, the same
browser profile recovered the indexed `SUCCESS`; the canonical node block and
finalized registry owner and ACC target matched. The ACC was previously
activated and opened through a fixture connector, and the credential was
virtual. This qualifies that bounded local page-to-chain path, not combined
ACC creation, physical passkeys, or online providers.

A [later isolated real-connector receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/codex/373-archived-quote-recovery/examples/midnames-local/evidence/compact0361-real-connector-onboarding-20261123.json)
records fresh candidate ACC creation and activation, one reviewed paid `.night`
claim, and same-profile ACC reopen with the name still registered. The one
original indexed `SUCCESS` in a node-checked canonical block, and the
finalized registry target matched the newly created ACC. The first browser
attempt's reopen driver timed out after its claim succeeded; its exact
original was audited without redispatch. The corrected run used a virtual
credential and a self-hosted isolated node/indexer. Lost-response recovery is
qualified by the separate fixture-connector run above; physical passkeys and
independent online providers remain open.

A later [connected Compact 0.36.1 browser payment](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-connected-browser-night-send-20261123.json)
used a fresh JubJub ACC, development mock passkey, separately funded device
wallet and DUST registration on that retained isolated chain. The Passport page
reviewed 1 NIGHT to an earlier paid `.night` name; both original legs finalized
in canonical blocks and its journal archived one payment with no active entry.
The first verification driver clicked a hidden Open button after reload and
timed out. A read-only continuation in a fresh Chrome process reopened the
same ACC with the same mock passkey, refreshed its chain state and checked
sender/recipient balances of 9/5 at one node-finalized block. The original
was not resent. Physical passkey, online provider and release acceptance are
separate gates.

A [later connected refusal run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-connected-browser-night-refusals-20261123.json)
on that retained isolated chain rejected an amount above the sender's 9 NIGHT
balance and an absent `.night` name before owner review. It left the prior
archived payment alone, created no active intent, and read sender/recipient
balances of 9/5 before and after. The first probe timed out matching obsolete
UI copy after a safe refusal; its failed receipt and lease reconciliation are
preserved. At that point, native repoint, non-contract target and fresh-process
between-leg browser recovery were separate #318 gates.

The subsequent [connected fresh-process recovery run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-connected-browser-night-recovery-20261123.json)
covered one of those between-leg cases on the retained isolated 0.36.1 chain.
After the page reviewed a new 1 NIGHT payment and its withdrawal finalized,
the test interrupted deposit proving before a deposit original was prepared.
A new Chrome process reopened the same mock-passkey ACC and saved journal,
confirmed recovery, reused the original withdrawal and finalized one deposit.
Canonical transaction checks and node-finalized snapshots measured balances
9/5 → 8/6, with one archived intent and no active one. The later receipts below
cover post-review repoint and non-contract target refusal. Unsupported-asset
native refusal, physical passkey custody, online resolution and release
acceptance still need separate qualification.

An [explicit mixed-recipient browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-to-old-connected-browser-night-20261123.json)
at signed `a7d2d8c0` used the shared Ledger 9 stack, candidate sender and old
`acc-s3r1.1` `paidfix.night` recipient. One reviewed payment finalized at
5/4 → 4/5 NIGHT. A second payment interrupted only the recipient proof after
withdrawal, then recovered its saved output in a fresh browser process to
3/6. Both journals archived the pinned old recipient binding and both legs
matched canonical blocks. The retained sender had been funded on an earlier
head; a separate fresh funding attempt at this head remains an unresolved
original and is not part of this pass. The candidate remains provisional.

The later [fresh candidate funding and named-send run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-fresh-funding-named-night-20261123.json)
on signed `fcaa85b5` deployed a new synthetic JubJub ACC, credited one
distinct 10 NIGHT funding original, separately funded and registered its
device wallet for DUST, and finalized one reviewed 1 NIGHT payment to the
same old-binding `paidfix.night` recipient. Canonical node/Indexer API v4
checks found both legs; balances moved 10/6 → 9/7 and the browser journal
held one completed intent with no active duplicate. The earlier ambiguous
funding original belongs to another ACC and remains pending. This local pass
does not close long-proof recovery, physical passkey, online or release gates.

An [exact-head isolated virtual-PRF browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-virtual-prf-funded-named-night-20261124.json)
on signed `1a54b95a` combined fresh JubJub-first ACC creation, one durable
10 NIGHT credit, separate device-wallet funding and reviewed DUST registration,
then one reviewed 1 NIGHT payment to the candidate-binding
`v36claim23.night` ACC. Both saved legs reached canonical finality at API v4;
balances moved 10/6 → 9/7. The browser archived one intent, the owned stack
stopped, and the native lease released. This closes #380's fresh funded
candidate-to-named-send local lane. Its separate older ambiguous funding
original remains pending; physical passkeys, online providers, and a release
still require their own evidence.

A later [isolated native held-proof check](https://github.com/input-output-hk/midnight-passport-sdk/blob/d060089175522e2d4bb01538b5080d996f1ba4cc/examples/midnames-local/evidence/candidate-held-proof-guard-release-20261124.json)
at signed `15c7a12f` completed one candidate NIGHT deposit proof but held its
response before the worker's final-hash fence. The operator released the exact
guarded original, then delivered the response. The reservation remained
released with no deposit transaction ID, and the ACC action count and NIGHT
balance remained 15 and 9. The wallet preparation ID was retained; this only
qualifies the new guarded worker's ACC pre-submit boundary, not the older
unguarded original or all of #380's fault cases. The isolated stack stopped
and the shared stack was untouched.

An [isolated owner target proof](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-target-proof-20261123.json)
then used the transferred `v36claim23.night` witness to prove one
`update_target` call with pinned 0.36.1 artifacts. The fixture removed
overclaimed deletion credit, and the registry target remained unchanged because
the call was not submitted. This prepares the live repoint lane; it does not
qualify a changed on-chain mapping or a connected browser refusal.

A later [isolated repoint and connected refusal](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-name-repoint-refusal-20261123.json)
submitted one saved owner-authorized original and confirmed the synthetic name
now points to the test sender ACC at a node-canonical block. A fresh-process
Passport browser read that finalized mapping and refused the named NIGHT send
as `NightSelfRecipient` before owner review. Its payment journal and 8/6 ACC
balances were unchanged. A subsequent [after-review repoint](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-after-review-repoint-refusal-20261123.json)
held that browser review open while the existing owner changed the name back
to the sender ACC. The update reached API v4 indexed `SUCCESS` and node-canonical
finality before review approval. The page then refused `NightSelfRecipient`,
archived a `name-recheck` intent before owner proof, and left both ACC balances
at 8/6. A later [local routing-refusal run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-routing-refusals-20261123.json)
changed the registry target to `UnshieldedAddr` while retaining the bytes of a
supported ACC; the connected page refused the non-contract class before review.
It also changed the name to a different supported ACC during browser review.
The first run safely archived `name-recheck` but showed a generic error; the
corrected exact-head run showed `NightNameChanged` and required a fresh review
before any owner proof or payment leg. Unsupported-asset native behavior,
online resolution, and real-provider consent remain open.

The source now distinguishes a repoint **after** a finalized withdrawal: the
saved output can be deposited into the originally reviewed ACC only after a
fresh review of the old and current targets and the withdrawal ID. The old ACC
binding is checked again before the deposit fence, and a changed registry is
refused. The name is re-resolved at the deposit fence, so another repoint
requires another review. Connected-host tests exercise no second withdrawal
and the exact original deposit.

An absent, invalid/non-contract, expired,
unsupported or unavailable current name can use a distinct direct-ACC repair
review for only the saved output and originally reviewed ACC. The host rechecks
the original binding and observed name status before deposit. This path has
source and connected-host tests. An [isolated non-contract name repair](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-unresolved-name-original-repair-20261123.json)
at signed source `9a8fb50` finalized one withdrawal, changed the name target
class to `UnshieldedAddr`, then reviewed and finalized only the saved deposit
to the original ACC. Canonical balances moved 7/0/7 → 6/1/7; a fresh browser
found the archived repair review.
A second [isolated self-target repair](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-selftarget-original-repair-20261123.json)
at signed source `f788c47` restored the contract target, withdrew 1 NIGHT,
then owner-repointed the name to the sender ACC. The reopened browser reviewed
`UnsupportedTarget` and deposited the saved output at the original ACC. The
node-canonical sequence was restore/withdraw/repoint/deposit at blocks
1658/1676/1686/1695; balances moved 6/1/7 → 5/2/7 without a second
withdrawal. A fresh browser found the archived review and no active intent;
exact resources stopped and the lease was released. A third
[isolated browser registry-outage repair](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-unavailable-original-repair-20261123.json)
at signed source `bdc40164` intercepted only browser registry reads after
withdrawal finality. The page reviewed `Unavailable` and deposited the same
saved output into the original ACC. Blocks 1725/1738 held withdrawal/deposit;
same-block balances moved 5/2/7 → 4/3/7. The native lease was released after
stopping exact isolated resources. The provider itself remained healthy;
absent and expired native cases remain open.

The [isolated default-field routing receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-default-field-contract-target-20261123.json)
at signed source `35e63baf` finalized owner field updates, giving the name a
default `profile` address different from its ACC contract target. The
connected synthetic browser reviewed and paid 1 NIGHT to the contract target;
source/target/default-field balances moved 4/3/7 → 3/4/7. The browser harness
failed on an obsolete single-history assertion after both payment legs
finalized; read-only exact-ID reconciliation verified the original hashes,
canonical blocks and balances without replay. This is a local MIP-0007
address-selection subset, not delegated operation-context resolution.
The current-source account helper and both named-value hosts now require an
explicit contract-call class acknowledgment from the resolver. A default or
wallet address hint lacking that class cannot start owner authorization. The
local Midnames adapter reads the contract target and checks its ACC binding;
public provider provenance and delegated MIP-0007 routing remain separate gates.
The [connected exact-head receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-contract-call-context-20261123.json)
retested the local payment through that helper: canonical sender/contract-target/
default-field balances moved 3/4/7 → 2/5/7 after one reviewed 1 NIGHT send.

An [isolated native browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact0361-native-postwithdraw-repoint-recovery-20261123.json)
at signed source `a215ba3` finalized one withdrawal, repointed the name to a
second supported ACC, and deposited the saved output into the originally
reviewed ACC after a separate recovery review. A fresh browser verified the
archived review. The first run stopped at a read-only preflight error; the
payment run's supervisor failed on an obsolete balance assertion. Exact
reconciliation verified both and did not replay the original. Each
approved mapping observation is durably saved in the credential-scoped intent
and later archived, but the ACC still signs only its bridge withdrawal.

## Current Midnames delivery

| Journey | Current evidence and implementation | Remaining acceptance |
| --- | --- | --- |
| Name → ACC resolution · #315, #247 | A host-injected Midnames 2.1.0 reader checks canonical `.night` names, the configured registry, a contract target, and the pinned activated ACC binding. The local demo checks each supported-target lookup against a separately pinned finalized node block and compares registry and ACC state bytes with that node at the selected block. A second self-hosted local indexer returned identical bytes and the same known name-to-ACC result through the two-provider resolver; the indexers share one node. The host-only online admission checker now requires both indexers' registry and ACC bytes to match a configured finalized node before accepting an independently supplied contract-call mapping; this source guard has synthetic tests only. | An independently known online name-to-contract mapping, qualified online provider and node, cryptographic chain-state proof, and the proposed MIP-0007 delegated resolver. The transitional single-contract registry does not supply public `passport.night` ownership. |
| Post-ACC claim · #316 | [PRs #361](https://github.com/input-output-hk/midnight-passport-sdk/pull/361), [#364](https://github.com/input-output-hk/midnight-passport-sdk/pull/364), [#368](https://github.com/input-output-hk/midnight-passport-sdk/pull/368), and [#370](https://github.com/input-output-hk/midnight-passport-sdk/pull/370) deployed the pinned local registry, corrected overclaimed storage-deletion gas credit, finalized root-assisted and paid user-owned names, and added an optional post-activation claim UI with sponsor-issued pre-proof quote and saved-claim reconciliation. A quote-bound isolated Chromium fixture recovered one original after a lost response. A signed local run at `46add31e` qualified one actual Passport page claim with sponsor-issued pre-proof quote, proof, reviewed send and same-profile lost-response recovery. A later isolated run at signed `e3ec3608` [passed same-profile release-to-retry](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/release-ledger9-page-same-profile-20261120.json). Signed `4a6c7642` then [passed both page-owned originals](https://github.com/input-output-hk/midnight-passport-sdk/blob/7c9acc2bf9b6a9a996ff7a95b0b40954376689c8/examples/midnames-local/evidence/release-ledger9-page-two-originals-20261120.json): two quotes, proofs, preparations and one dispatch each in one persistent profile; canonical fee-only claim failure, exact sponsor archive and browser release; then indexed success to the same ACC after a lost response. | A prepared claim is not registered until its exact original finalizes and the registry binding is verified. The earlier two-original retry run supplied an already activated ACC through a fixture login. A later one-head local run created an ACC and claimed a new name in one persistent synthetic-passkey browser profile. Real-provider consent and same-name continuity after total credential loss remain unqualified. |
| Independent named receive · #317 | [PR #365](https://github.com/input-output-hk/midnight-passport-sdk/pull/365) qualified a separate sender resolving an existing `paidfix.night` claim on shared Ledger 9, approving the exact destination in its own browser, and finalizing a shielded 10-unit synthetic-token ACC deposit. The saved development mock-passkey owner reopened the same ACC and read the matching chain-verified holding ([redacted receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-paidfix-deposit-20261118.json)). | Human-run review, real passkey/provider consent, online name resolution, and broader negative native/provider cases. This one local deposit does not qualify public `passport.night`. |
| Owner NIGHT send by name · #318 | [PR #366](https://github.com/input-output-hk/midnight-passport-sdk/pull/366) qualified one connected shared Ledger 9 two-leg payment. A [fresh isolated comparison](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/ledger9-night-by-name-prover-comparison-20261122.json) finalized the browser-reviewed synthetic payment on the release node/indexer with the pinned RC compatibility prover: 10/0 → 6/0 → 6/4. A later [isolated hybrid diagnostic](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/stable-hybrid-night-send-20261122.json) completed the same two legs with release prover `9.0.2` after deploying a source with the alternate withdrawal verifier. The opt-in local demo control is in the reference app; a later one-head local browser run claimed a new name and finalized two named payments with original-only recovery. | Stable `9.0.2` still refuses the ordinary Compact 0.35 withdrawal. The diagnostic source retains the old runtime and 51 old verifier keys; it is not a supported binding. The [complete inventory](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/compact036-acc-key-inventory-20261122.json) found 48 of 52 key pairs change with the 0.36 tool. Full artifact/version support, human review, real passkey custody, additional failure/recovery cases, and authenticated online resolution remain open. The ACC signs withdrawal to the bridge; the host checks the name and recipient ACC. |

A [fresh combined local two-browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-two-browser-complete-journey-20261204.json)
continued the same mock-passkey profiles from two new ACC activations and paid
name claims through independent deposits of 10 smallest units of NIGHT,
sender-wallet DUST registration, and one payment of 1 smallest unit of NIGHT
by the recipient's name. It reconciled a lost claim response without resending;
fresh browser reads and node-finalized
checks found balances 10/10 → 9/11 smallest units of NIGHT and unchanged
name-to-ACC bindings. This links the local #316–#318 journey but does not
qualify online names or physical
passkeys.

At signed `11ee0360`, a [between-leg continuation in those same two browser profiles](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-two-browser-deposit-interruption-20261204.json)
finalized one reviewed withdrawal of 1 smallest unit of NIGHT, then blocked
deposit proving before a deposit original was fenced. A fresh sender browser
process reopened the saved original and finalized only its deposit, without a
second withdrawal. Canonical finalized checks and fresh ACC reads found 9/11
→ 8/12 smallest units; a separate read-only reopen did not replay the payment.
This qualifies one local #318 between-leg failure and recovery point. Other
interruption points, physical passkeys, and online name/provider routing remain
separate gates.

For #379, an [isolated candidate-to-old native payment](https://github.com/input-output-hk/midnight-passport-sdk/blob/codex/373-archived-quote-recovery/examples/midnames-local/evidence/candidate-to-old-night-send-20261123.json)
at signed `e54fbff0` checked both complete on-chain rosters independently and
finalized a 4 NIGHT source withdrawal and old-recipient deposit on release
prover 9.0.2. Balances moved 10/0 → 6/0 → 6/4 without replay. This is one
synthetic-owner local diagnostic. The old recipient leg used the reference
compiled contract and proof provider; the browser and durable intent do not
yet pin a recipient binding independently of the source. Mixed-version sends
remain unavailable in the product pending that route and its recovery tests.

The [independent local indexer receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/independent-indexer-local-provenance-20261122.json) at signed `aa0d436d` compares serialized registry and ACC state from two separately stored Indexer API v4 instances at one canonical finalized block, then resolves the same known local name through both. The later source also requires the browser's two configured readers to select a matching finalized tip before each comparison and checks their state bytes against the configured node. Both indexers attach to that node; this does not qualify an online mapping, an independent node, or a cryptographic state proof.
The [matched-tip configured resolver receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/independent-indexer-matched-tip-20261122.json) at signed source `3a860393` demonstrates the newer read path from Node against those two local indexers; no browser credential or online provider was involved.
The subsequent source keeps a configured known mapping pin and a different requested name within that same block for each lookup; its focused test refuses a divergent reader before either name is read.

A [22 November mainnet observation](https://github.com/input-output-hk/midnight-passport-sdk/blob/codex/midnames-ledger9-value-native/examples/midnames-online/evidence/mainnet-passport-name-v4-observation-20261122.json) reached the published Midnames registry through one explicitly configured Indexer API v4 reader. At its selected block, `passport.night` had a shielded primary target. That single-provider observation does not establish Passport ownership of the parent name, delegated resolution, an ACC contract target, or independent node finality. It cannot enable the online profile or close #315/#247.

A [23 November registry scan receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-online/evidence/mainnet-registry-contract-target-scan-20261123.json)
reports 151 zone records: an all-zero root tagged `ContractAddr` and 150
shielded targets, with **no non-root contract-call target**. It also reports
matching bytes from a v4 indexer and the old Midnight-hosted Mainnet node.
The [official network guide](https://docs.midnight.network/relnotes/network)
says that node RPC shut down on 18 November, before the receipt timestamp.
Its node-read provenance is unresolved; the historical count cannot qualify
an independent mapping or show that later state has no contract targets.
Repeating the scan through the new Blockfrost RPC requires a host-held Mainnet
project ID and a new receipt. #315/#247 online admission remains open.

A [3 December Blockfrost-backed receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-online/evidence/mainnet-registry-contract-target-scan-blockfrost-20261203.json)
now supplies that new read: the v4 indexer bytes matched the node at finalized
block 3,717,563, and none of the 150 non-root records had a contract target.
It is a dated observation from one hosted indexer and one node. It cannot
qualify a known Passport ACC mapping, independent indexer operators, or later
registry state. #315/#247 online admission remains open.

A [same-block two-indexer comparison](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-online/evidence/mainnet-registry-two-indexer-comparison-20261203.json)
matched Midnames' and Blockfrost's registry state hashes to the canonical
node. This strengthens the read-path evidence but does not prove distinct
backend ownership, supply an ACC contract target, or satisfy #315/#247 online
admission.

The [one-head local receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-onehead-create-claim-pay-20261122.json) combines a fresh ACC, paid user-owned name claim and named two-leg NIGHT payments under a synthetic passkey. The browser now also offers a random local `demo-<24 hex characters>.night` suggestion when the user has not chosen a label; it restores an earlier credential-scoped selection instead of replacing it. The suggestion does not reserve or claim a name, and no physical-provider or online qualification follows from it.

A newer [candidate binding native run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-acc-named-night-send-20261122.json)
completed the same named withdrawal and recipient deposit using complete pinned
Compact 0.36 ACC assets for **both** accounts and stable prover `9.0.2`.
The root-owned local name resolved to the candidate recipient, both 52-key
rosters matched on chain, and the retained two-leg intent completed with
10/0 → 6/0 → 6/4 balances. This is isolated qualification, not ordinary SDK
or demo admission. The full #316 user-owned claim, #318 browser/provider and
recovery gates, and #315/#247 online mapping remain open.

A shared Ledger 9 proof-only diagnostic at signed `2e53287d` then checked
the previously created candidate ACC's deposit verifier, fetched pinned
`deposit_unshielded` artifacts from an owned loopback key server, and obtained
one unbalanced 4 NIGHT proof from release prover `9.0.2`. The redacted receipt
is in `examples/midnames-local/evidence/candidate-acc-shared-deposit-proof-20261122.json`.
The diagnostic submitted no transaction. At signed `a0617f03`, a later
exported-adapter proof-only run called `proveUnboundNightDeposit` itself: the
adapter fetched the candidate verifier and manifest, compared the deployed and
fetched verifier hashes with the pin, and returned one unbound proof with one
prover call and zero dispatches. Its redacted receipt is
`examples/midnames-local/evidence/candidate-acc-shared-adapter-deposit-proof-20261122.json`.
At signed `0d47432b`, a separate funded synthetic wallet later
balanced and submitted the exported adapter's 4 NIGHT deposit proof after
consuming one exact, previously split NIGHT output. An observer query error
after the split was reconciled against the original transaction before the
deposit. The recipient candidate ACC balance moved from 0 to 4 at an indexed
finalized block. The redacted receipt is
`examples/midnames-local/evidence/candidate-acc-shared-adapter-settled-deposit-20261122.json`.
This was one native deposit to an existing ACC, before the connected browser
source withdrawal and combined two-leg run below.

A later [connected candidate browser run](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-connected-browser-night-send-20261122.json)
created and funded a fresh synthetic-passkey ACC on the shared Ledger 9 chain,
funded its separate device wallet, and finalized DUST registration. It reviewed
`codexacc22.night` against the pinned registry and recipient ACC, then withdrew
4 NIGHT and deposited that exact output into the recipient. The original
withdrawal and deposit finalized at separate blocks; after browser restart,
the same journal archived both IDs and the ACC balances were 6 and 28. The
diagnostic fixes and recovery span signed source heads, and the name was
registered before this run. A later
[one-head local browser receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-onehead-create-claim-pay-20261122.json)
records a new ACC, post-activation `.night` claim, separate device-wallet DUST,
and a 4 NIGHT payment to a named ACC in one synthetic-passkey profile. Both
original legs finalized; one explicit check archived them. A 1 NIGHT payment
on the next signed head completed automatically after the page waited for
finality. Physical passkey and online provider qualification remain open.

A later isolated candidate
[paid-claim retry](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-acc-page-paid-claim-retry-20261122.json)
used one persistent Passport page profile to prepare two originals for a newly
activated candidate ACC. The first indexed as failed and was archived; a fresh
reviewed original recovered its success after a lost sponsor response. The
page login connector was a fixture and the naming credential was virtual. A
source-only local profile now pins the candidate in the browser and service,
but the combined real account create/open → claim → named payment journey
remains unqualified.

The later isolated [generated-name paid-claim receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/candidate-generated-name-claim-20261124.json)
starts the page with no name. The first Continue action suggests a local
`demo-<24 hex>.night` name without a quote, proof or send; the second begins a
reviewed paid claim. A failed original was archived after reload, and one fresh
retry recovered indexed success and the same-ACC binding at a finalized block.
The browser fixture fixed only the suggestion bytes. This is local virtual
credential evidence; physical-provider and online admission remain open.
The optional claim panel now labels an opened ACC **Passport setup pending**
until an exact original check and current registry binding agree; a suggestion
or uncertain claim does not present as a completed named Passport. This local
status label does not satisfy public `passport.night` issuance or same-name
recovery after total credential loss.

The shared [local demo launcher](https://github.com/input-output-hk/midnight-passport-sdk/tree/passport-acc-prototype/examples/midnames-local) attaches to a compatible Ledger 9 stack and does not start it again. [PR #367](https://github.com/input-output-hk/midnight-passport-sdk/pull/367) packaged that setup; [PR #368](https://github.com/input-output-hk/midnight-passport-sdk/pull/368) enabled optional registration and NIGHT funding with distinct sponsor and funding wallets. The browser must explicitly confirm the saved claim before sending. A prepared receipt is not an issued name.

A [fresh isolated diagnostic](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/stable-withdrawal-036-key-probe-20261122.json)
received nonempty withdrawal proof bytes from the stable `9.0.2` prover with
the 0.36-generated key pair and the exact synthetic browser-reviewed witness.
The existing ACC retained its old verifier key; the diagnostic stopped before
transaction completion or payment dispatch. A second run held the exact
withdrawal preimage fixed: the old pair returned HTTP 400 and the new pair
returned nonempty proof bytes. A later hybrid deployment with a matching
withdrawal verifier completed a full indexed two-leg run on `9.0.2`, but
#318 still needs a complete versioned binding and supported-profile gates.

A [subsequent isolated full-roster diagnostic](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/stable-full-roster-night-send-20261122.json)
deployed all 52 alternate verifier keys on a fresh source ACC and repeated
the indexed 10/0 → 6/0 → 6/4 payment with stable `9.0.2`. This confirms the
complete on-chain verifier roster for that route, but the current SDK cannot
restore or select it as a supported binding. The old module/runtime and ZKIR
were retained, and other ACC circuits are unqualified. The
[version-axis decision](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/docs/adr/0020-ledger9-acc-key-generation-binding.md)
keeps the old binding intact while the candidate receives its own artifacts,
restoration path and host checks. #318 remains open.

The later isolated `acc-s3r1.1-zkir036` source preview now creates and opens
candidate accounts and admits an unshielded NIGHT withdrawal for the local
named-payment route. It refuses other asset colors, device enrollment,
viewing-key rotation, device removal and shielded holdings before opening a
new owner key session. Shielded spending and grant mutations remain
unsupported. The complete 52-key roster is an artifact inventory, not an
application operation list; normal SDK binding admission remains provisional.

## Merged recovery slice and remaining gates

[PR #370](https://github.com/input-output-hk/midnight-passport-sdk/pull/370) merged the source preview. At signed `3de4da8`, the full local Nix gate, independent exact-head review, [20 hosted core jobs](https://github.com/input-output-hk/midnight-passport-sdk/actions/runs/44465556996), and both image checks passed. It adds exact-original local funding recovery, finalized and same-block local name-to-ACC checks, a [Compact 0.36 read-only registry probe](https://github.com/input-output-hk/midnight-passport-sdk/blob/fd8919e961a34ca0fbfae2387be78039a208040d/examples/midnames-local/evidence/compact036-readonly-20261119.json), browser-to-sponsor pre-proof quote and saved-claim reconciliation, busy-before-proof refusal, and release of an older quote only after exact sponsor proof that it never reached wallet balancing. A [Preprod indexer proxy](https://github.com/input-output-hk/midnight-passport-sdk/blob/3de4da88852ff885e3d597a6b1337aa84242f5ed/examples/midnames-online/README.md) keeps a Blockfrost project ID on the host for an optional read-only profile. A separate host check anchors two tokenless v4 indexer reads and one operator-supplied known mapping to the same node-finalized block. The proxy and checker have synthetic/local-browser evidence only; neither qualifies a live public provider, independent backend, or online name.

At PR #370's head, all 13 Compact 0.36 ZKIR/prover/verifier key hashes matched the pinned Compact 0.35 registry and the generated reader decoded an existing local name. Proof and write were still open at that point; the later isolated 0.36.1 receipt above now qualifies one paid claim and owner transfer. A second independent online indexer and known online name-to-ACC mapping remain unqualified. The deployed 0.35 guard remains. Pending claim and funding operations require reconciliation of their original IDs; [#369](https://github.com/input-output-hk/midnight-passport-sdk/issues/369) tracks the legacy funding cases.

[#363](https://github.com/input-output-hk/midnight-passport-sdk/issues/363) now has the isolated 0.36.1 exact-write, owner-control, and connected page evidence above; it remains open until that evidence and documentation are reviewed and merged. Closed [#334](https://github.com/input-output-hk/midnight-passport-sdk/issues/334) records the bounded failed-claim and browser-owned retry path; the broader real-provider and combined account-creation gates remain. Legacy funding reservations remain pending under [#369](https://github.com/input-output-hk/midnight-passport-sdk/issues/369); missing ACC transaction IDs alone cannot prove non-submission. PR #370 added a pre-submit marker and exact-request release, but its older funding records remain separate work. None of these open gates justifies replaying an uncertain original, clearing browser data, or resetting the shared chain.

A local source preview adds bounded sponsor archive lookup for the exact
quote, owner-bound refusal of a sibling quote, and indexed-failure archival
before browser-owned retry release. Its unit tests and a headless Chromium
outage/retry path pass. A later isolated release-stack run using a pinned
Ledger 9 `1.0.2` reference client finalized the original fee-only claim
failure, archived the exact sponsor journal, released the browser record after
reload, and finalized a fresh paid claim to the same ACC. The fresh proof and
dispatch were host-driven in that run. A later signed `b58668e8` isolated run
sent the fresh prepared claim once from the reference browser through the
sponsor HTTP fence, recovered after a lost response and browser restart, and
confirmed indexed success to the same ACC. Quote issuance, owner proof, and
balancing remained host-driven, with separate browser profiles for release and
retry. Signed `e3ec3608` later qualified page release and successful retry in one profile after importing the fixture-prepared failed original. Signed `4a6c7642` then [qualified both preparations in one page profile](https://github.com/input-output-hk/midnight-passport-sdk/blob/7c9acc2bf9b6a9a996ff7a95b0b40954376689c8/examples/midnames-local/evidence/release-ledger9-page-two-originals-20261120.json), including exact indexed failure archival, retained browser history, fresh reviewed retry and canonical success to the same ACC. Closed #334 records that bounded retry path; combined ACC create/open,
real-provider consent, and the negative native matrix beyond the closed issue's
bounded acceptance. The separate 0.36.1
proof/write evaluation is recorded above for #363.

## Other open 0.2.0 work

| Workstream | Issues | Current boundary |
| --- | --- | --- |
| Credential discovery | [#20](https://github.com/input-output-hk/midnight-passport-sdk/issues/20) | Integrate the source-preview private locator with actual create/open, then qualify ledger mapping, anti-squatting, privacy, and cache-loss recovery. |
| Faster creation | [#23](https://github.com/input-output-hk/midnight-passport-sdk/issues/23) | Decide whether a pre-deployed ACC can safely bind constructor and encryption commitments; measure the reviewed flow. |
| ACC circuits and value | [#82](https://github.com/input-output-hk/midnight-passport-sdk/issues/82), [#201](https://github.com/input-output-hk/midnight-passport-sdk/issues/201) | Qualify remaining typed circuits and safe shielded change/coin reconciliation before partial withdrawals. |
| Recovery and delegation | [#240](https://github.com/input-output-hk/midnight-passport-sdk/issues/240), [#281](https://github.com/input-output-hk/midnight-passport-sdk/issues/281) | Total-loss successor and viewing-key continuity, corrected retirement, and complete bounded-session security/provider gates remain. |
| Proving and connections | [#241](https://github.com/input-output-hk/midnight-passport-sdk/issues/241), [#242](https://github.com/input-output-hk/midnight-passport-sdk/issues/242) | Measure current-ledger browser proving and specify origin-attested dApp/agent connection and consent. |
| Network and asset scope | [#243](https://github.com/input-output-hk/midnight-passport-sdk/issues/243) | Qualify each additional network and asset separately. Completed [#244](https://github.com/input-output-hk/midnight-passport-sdk/issues/244) records the [P1–P10/C1–C26 adoption gates](/architecture/adoption-gates). |

<span id="next-seven-issue-delivery-goal"></span>

## Next qualification sequence

1. Review and merge the isolated Compact 0.36.1 paid-claim, owner-control, and connected page evidence, preserving the older 0.35 failure originals and separately pinned ordinary demo.
2. Qualify combined ACC create/open followed by the page-owned claim. The current isolated 0.36.1 native page pass opens a previously activated ACC through a fixture connector; retain the exact original ID through each failure boundary.
3. Qualify a known live online contract mapping with authenticated, replaceable Indexer API v4 providers before enabling any online profile. Treat MIP-0007's delegated resolver and public `passport.night` namespace as separate upstream dependencies.
4. Recheck the five issue criteria at the exact merged source and close only the demonstrated subset or record the remaining acceptance explicitly. A local synthetic credential does not qualify a real provider or human approval.

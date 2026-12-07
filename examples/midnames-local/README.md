# Midnames local demo and registry preparation

## Compact 0.36.1 isolated registry proof profile

The released Compact 0.36.1 compiler can rebuild the pinned Ledger 9
standalone registry from the upstream `ledger-9-live` source. The preparer
changes only its language pragma, checks the exact upstream and adapted
source hashes, then checks the generated module, all 13 ZKIR files and all
prover/verifier keys against `registry-manifest-0361.json`. It prepares files;
it does not open a wallet, deploy a contract or register a name. The branch
source is mutable, so a hash mismatch stops preparation for review.

Use a fresh output directory and the installed 0.36.1 compiler directory:

```sh
COMPACT_0361_DIRECTORY=/absolute/path/to/compact-0.36.1 \
  nix develop -c node examples/midnames-local/prepare-0361.mjs \
  --upstream-ledger9 /absolute/path/to/fresh-private-prepared
nix develop -c npm ci --prefix examples/midnames-local/registry-0361-client \
  --ignore-scripts
```

The separate `registry-0361-client` lockfile pins the release Compact.js,
Compact runtime, Midnight.js and Ledger 9 dependencies for this registry.
The owner host accepts `standalone-0.36.1` only with this verified output and
an explicit loopback proof server. The ordinary shared demo still uses its
separately pinned Compact 0.35 registry and compatibility prover.

The separate local claim host also accepts this release profile when both
`PASSPORT_MIDNAMES_0361_ISOLATED=1` and `VITE_MIDNAMES_0361_ISOLATED=1`
are set, `MIDNIGHT_STACK=isolated-ledger9`, and
`VITE_MIDNAMES_REGISTRY_PROFILE=standalone-0.36.1`. It pins the retained
isolated node, Indexer API v4 and release prover on ports 19964, 18108 and
16320. The candidate ACC assets and manifest must match the package pin.
This setup is for isolated qualification; do not point it at the shared chain.

An [isolated Ledger 9 test](evidence/compact0361-browser-owner-proof-20261123.json)
proved a fresh claim in headless Chromium with a
virtual PRF credential and the released proof server. It displayed a
fixture-supplied quote based on live registry terms before proof, made no proof
request before automated approval, and recovered the
same owner commitment after reload. The proof bytes were kept private and
**not submitted**. The native paid claim and owner transfer in
[the 0.36.1 evidence](evidence/compact0361-native-name-control-20261123.json)
were separate synthetic operations. A later
[one-pass Passport page claim](evidence/compact0361-page-claim-20261123.json)
used the rebuilt registry and release prover on the retained isolated Ledger 9
chain. It obtained one quote and proof, sent one reviewed original, recovered
after a lost sponsor response in the same headless browser profile, then
verified its indexed SUCCESS block against the node and the live name-to-ACC
binding. The login connector and credential were synthetic. Physical passkeys,
combined ACC creation and registration, independent online providers and a
release remain separate. The ordinary shared demo stays on the 0.35 registry.

The [subsequent native named-payment receipt](evidence/compact0361-paid-name-night-send-20261123.json)
reused a previously paid, user-owned name on that retained isolated chain.
A fresh candidate sender ACC withdrew 4 NIGHT, paused between legs, reopened
the original intent, and deposited its exact bridge output to the named ACC.
Both originals reached indexed SUCCESS in canonical node blocks; balances
moved 10/0 → 6/0 → 6/4 with no replay. The sender was a Node JubJub fixture.
The [later connected browser payment](evidence/compact0361-connected-browser-night-send-20261123.json)
used the same isolated 0.36.1 profile with a fresh JubJub ACC and development
mock passkey. It funded the ACC and its separate device wallet, registered
DUST, reviewed 1 NIGHT to the paid name, and finalized both originals in
canonical blocks. Its browser journal held one completed payment and no active
payment after reload. The first verification driver timed out on a hidden Open
button. A later read-only run reopened the same ACC in a fresh Chrome process
with the same mock passkey, refreshed it from the chain, and checked both ACC
balances at one node-finalized block: sender 9, recipient 5. The original was
not resent. Physical passkey and online-provider acceptance remain open.

The [subsequent read-only refusal receipt](evidence/compact0361-connected-browser-night-refusals-20261123.json)
uses the same saved account and mock-passkey profile with the retained isolated
0.36.1 chain. The Passport page refused an over-balance 10 NIGHT payment and an
absent name before owner review; the old payment remained archived with no
active intent, and both balances remained 9/5. Its first probe matched stale
UI wording and timed out after a safe refusal; the failed receipt and exact
lease reconciliation were preserved before a corrected fresh run passed.

The [later after-review repoint receipt](evidence/compact0361-native-after-review-repoint-refusal-20261123.json)
held a connected mock-passkey browser's 1 NIGHT review open while the existing
name owner changed the reviewed contract target on the isolated Ledger 9 chain.
After API v4 indexed the owner's saved original at a node-canonical block,
the browser accepted the review, re-resolved the name, and retired the exact
unsubmitted intent as `name-recheck`. No owner proof or payment leg started;
both ACC balances stayed 8/6. This is a local synthetic refusal, not an
online or physical-passkey acceptance result.

The [post-withdrawal repoint recovery receipt](evidence/compact0361-native-postwithdraw-repoint-recovery-20261123.json)
at signed source `a215ba3` finalized one 1 NIGHT withdrawal, then the name
owner repointed to a second supported ACC. In a reopened connected mock-passkey
browser, a separate review approved depositing that exact saved output into the
originally reviewed ACC. A read-only fresh-browser audit found the archived
review. The first run stopped at a read-only preflight assertion; the payment
run's supervisor later failed on an obsolete balance assertion. Exact
reconciliation verified canonical originals, 8/6/0 → 7/7/0 ACC balances,
stopped resources and released lease. The original was not resubmitted.
This qualifies a bounded local synthetic recovery only; native repair for
absent or unsupported current names, real passkeys and online providers remain open.

The next source preview adds a direct original-output repair review when the
current name is absent, invalid/non-contract, expired, unsupported or
unavailable after withdrawal. It retains the original ACC and withdrawal,
records the unresolved status before proof, and checks the status and original
ACC binding again before fencing the deposit. Source and connected-host tests
pass. The [isolated non-contract name repair receipt](evidence/compact0361-native-unresolved-name-original-repair-20261123.json)
at signed source `9a8fb50` records one finalized withdrawal at block 1627,
an owner-authorized `UnshieldedAddr` target-class update at block 1637, and a
separate direct repair review followed by the exact original deposit at block
1646. Same-block ACC balances moved source/original/other 7/0/7 → 6/1/7.
A fresh read-only browser audit found one archived repair review, no active
intent; the native supervisor stopped exact resources and released its lease.
A second [isolated self-target repair receipt](evidence/compact0361-native-selftarget-original-repair-20261123.json)
at signed source `f788c47` restored the contract target, finalized one 1 NIGHT
withdrawal at block 1676, then owner-repointed the name to the sender ACC at
block 1686. The reopened browser reviewed `UnsupportedTarget` and deposited
only the saved output into the original ACC at block 1695. Same-block balances
moved source/original/other 6/1/7 → 5/2/7. A fresh browser found one archived
repair review and no active intent; exact owned resources stopped and the lease
was released. A third [isolated browser outage repair receipt](evidence/compact0361-native-unavailable-original-repair-20261123.json)
at signed source `bdc40164` intercepted only the browser's registry reads
after a finalized withdrawal. The reopened page reviewed `Unavailable` and
deposited the exact saved output into the original ACC at block 1738, with no
second withdrawal. Canonical source/original/other balances moved 5/2/7 →
4/3/7. Ten registry reads failed in the browser, while the isolated indexer
and node stayed healthy. Exact owned resources stopped and the lease was
released. This is a synthetic browser provider outage, not an absent name,
expired record, physical passkey or online-provider qualification.

The [default-field routing receipt](evidence/compact0361-native-default-field-contract-target-20261123.json)
at signed source `35e63baf` finalized owner-authorized `add_domain_field`
and `update_domain_default_field` calls. The name's `profile` default field
pointed to a second activated ACC, while its contract target stayed at the
original ACC. A connected mock-passkey browser reviewed and finalized a
1 NIGHT named payment to the contract target. At node-finalized snapshots,
source/contract-target/default-field balances moved 4/3/7 → 3/4/7.
The first owner proof attempt stopped before submission on a missing local
deletion-credit allowance; the corrected guard measures zero deletion for
field addition and rejects overclaim. The payment later passed, but the
persistent-profile harness expected only one historical payment for this name.
A read-only reconciliation identified the new archived intent, checked both
canonical originals and balances, then stopped exact resources and released
the lease without resending. This is one local contract-target routing subset;
the transitional registry does not provide delegated MIP-0007 resolution.

The [next exact-head browser run](evidence/compact0361-native-contract-call-context-20261123.json)
used the source helper that requires an explicit `contract-call` result class.
It reused the same on-chain name and three supported ACCs, reviewed one new
named 1 NIGHT intent, and finalized withdrawal/deposit at canonical blocks
1817/1829. Source/contract-target/default-field balances changed 3/4/7 →
2/5/7. The browser journal gained one archived request and no active request;
the owner field and target remained distinct at both finalized balance reads.
Exact resources stopped and the lease was released. This is a connected local
synthetic-passkey route, not public-provider or real-passkey qualification.

The [routing-refusal receipt](evidence/compact0361-native-routing-refusals-20261123.json)
then checked a live `UnshieldedAddr` target with the same bytes as a supported
ACC: the page refused it as `InvalidRecord` before review. In a separate
owner-authorized update during browser review, the name moved from one
supported ACC to another. The first run safely archived the unsubmitted intent
but showed a generic error; the corrected page reported `NightNameChanged`
and asked for a fresh review. No owner proof or payment leg started, and both
ACC balances remained 8/6. All updates used saved originals and node-canonical
API v4 confirmations; the shared stack was untouched.

## Open the local Passport and Midnames demo

The launcher attaches to the designated owner's running Ledger 9 node,
Indexer API v4 and proof server when they match the pinned profile. It uses
the existing `paidfix.night` receipt as a read-only chain and ACC pin, then
opens the opt-in JubJub Passport page with the real local Midnames resolver
and named NIGHT control. The development mock passkey is the default; use
`--real-passkey` for a PRF-capable authenticator. The script neither starts nor
stops the owner's `midnight-network` project. It installs pinned workspace
dependencies and builds the local SDK packages if needed before checking the
live claim; this changes only rebuildable checkout outputs, not chain state.

To inspect the shipped claim and ACC against **one node-finalized block** without
starting the demo or sending a transaction, attach to the existing stack and
run the read-only verifier from the dapp package directory:

```sh
cd apps/passport-dapp
MN_NODE_URL=http://127.0.0.1:9944 \
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
MN_INDEXER_WS_URL=ws://127.0.0.1:8088/api/v4/graphql/ws \
nix develop -c node --import tsx \
  ../../examples/midnames-local/check-live-profile.mjs \
  ../../examples/midnames-local/evidence/shared-ledger9-paidfix-deposit-20261118.json
```

The verifier checks the recorded claim block against the node, makes up to
20 indexer attempts one second apart for the exact node-finalized block, reads both
contracts at that canonical block hash, and checks it again. An older indexer
tip refuses rather than making a moved name look current. This is a local chain-state
observation through one indexer, not an authenticated online provider or a
guarantee that the binding will remain unchanged after the read.
It also exercises the interactive resolver's node-pin check on the indexer's
selected block and verifies the supported ACC target. The launcher passes the
same claim-block pin and shared node URL into the browser. If the indexer tip
is not finalized on the node yet, the browser refuses that lookup until the
two catch up; it does not silently use an unfinalized record.

### Check an independent indexer read path

After attaching to the shared stack, start the [indexer-only witness](../../infra/localnet/README.md#independent-local-indexer-api-v4-read-witness)
in its own Docker project, volume and credential directory. It attaches to
the existing node; it does not start a second chain. Wait for its block height
to pass the recorded `paidfix.night` claim block (3696), then run:

```sh
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  ../../examples/midnames-local/verify-independent-indexer.mjs \
  ../../examples/midnames-local/evidence/shared-ledger9-paidfix-deposit-20261118.json \
  http://127.0.0.1:8088/api/v4/graphql \
  ws://127.0.0.1:8088/api/v4/graphql/ws \
  http://127.0.0.1:18089/api/v4/graphql \
  ws://127.0.0.1:18089/api/v4/graphql/ws \
  http://127.0.0.1:9944 \
  midnight-passport-read-witness \
  "$HOME/.local/share/midnight-passport/read-witness/.midnight-indexer.env"
```

The read-only command verifies the receipt's genesis against the node and
requires both indexers to select the same canonical finalized tip. It inspects
the exact witness container, unique network alias, image digest, separate
volume and private credential file without printing credential values. It
compares the serialized registry and target ACC state at the **same recorded
block hash**, then exercises the app's
two-indexer resolver and exact known name-to-ACC pin. It fails on missing,
divergent or incompatible records and on a block that is not canonical and
finalized. This demonstrates a replaceable,
self-hosted local indexer read. The two indexers share the same node, so their
agreement is not independent node consensus or a cryptographic state proof.
Online naming still requires its own independently observed mapping, separate
node/indexer origins and provider qualification.
The [redacted local receipt](evidence/independent-indexer-local-provenance-20261122.json)
records the matching selected tips, exact witness provenance, state hashes and
known name target from this read-only qualification.
The later [matched-tip app resolver receipt](evidence/independent-indexer-matched-tip-20261122.json)
records both local indexers at one selected finalized tip, identical state
bytes at the claim block, and a successful read through the configured app
resolver at signed source `3a860393`. It was invoked from Node, not a passkey
browser, and does not qualify independent online providers.

```sh
nix develop -c node scripts/midnames-local-demo.mjs check
nix develop -c node scripts/midnames-local-demo.mjs up \
  --passport-repo /absolute/path/to/passport
```

Open the printed `http://localhost:5173/?mockPasskey` URL in a dedicated
browser profile. In the app, inspect **Name service** and resolve
`paidfix.night`; the verified contract target is the already activated local
ACC. On **Passport account → Withdraw**, a funded JubJub source can review
the recipient, registry, amount, controlled bridge wallet, and both NIGHT
operations before one owner approval. The sender's ACC and built-in wallet
must already hold the intended NIGHT and fee DUST, respectively. The launcher
does not mint funds or silently create a new ACC. A newly created unfunded
account can inspect resolution but cannot submit the named payment. The
[shared named payment qualification](../../docs/site/names.md#source-preview-midnames-210)
records the completed two-leg flow and its recovery evidence; this launcher
does not claim a fresh payment merely by opening the page.

Use `--contract-dir /absolute/path/to/prepared/contract` instead of
`--passport-repo` to reuse a pinned ACC export and avoid another key build.
The launcher runs the repo's `demo up` checks, uses a separate private
deployment registry, and selects a compatible Compact 0.35 prover. If a
prover or queue already listens on ports 16321 or 16320, startup refuses.
The launcher starts its own no-volume compat prover on 16321 behind a bounded
loopback proof queue on 16320, then stops both on exit. The queue limits wallet
balancing and ACC circuit proofs together to two in-flight requests. Ctrl-C
drains only its demo services and stops only fallback containers that this
invocation started. Receipts, browser state, and Docker volumes are retained.
If the macOS `tsx` loader stalls during the read-only profile check or claim
host startup, run the launcher with `PASSPORT_NODE_SOURCE_LOADER=1`. This
selects the repository's pinned Node source loader for those checks and both
claim lanes, plus the optional funding wallet, while keeping the same chain and
registry verification.
`PASSPORT_VITE_WASI=1` separately selects Vite's WASI binding for the browser
page when needed. A startup interrupt drains only recorded demo children and
the owned prover; a child whose shutdown cannot be confirmed retains the
launcher lock for exact reconciliation.

### Provisional ACC local demo profile

Pass `--candidate-assets` with the separately staged, verified
`acc-s3r1.1-zkir036` asset directory to exercise a newly created Ledger 9 ACC
with the Compact 0.36.1 key-generation candidate. The launcher attaches to the
shared release prover on port 6300 by default, selects separate deployment and claim
journals, and pins the candidate in both service and browser. The ordinary
`acc-s3r1.1` demo and online binding policy remain unchanged. Use a dedicated
browser profile for candidate accounts and their retained claim receipts.
The candidate ACC and claim sponsor wallet use the shared release prover on
port 6300 by default. The name owner's `create_domain` proof runs in its browser
worker. When the shared proof queue is occupied, add
`--dedicated-release-prover` to start one digest-pinned, Passport-owned release
prover on loopback port 16321 behind a Passport-owned proof queue on 16320.
That queue forwards at most two concurrent `/prove` or `/check` requests from
the ACC wallet, service and sponsor wallet without storing proof witnesses. The
node and API v4 indexer remain attached to the shared stack. The claim sponsor
checks the selected pinned URL at startup. The ACC
sponsor also checks that its internal
proof URL matches the advertised sidecar URL before accepting an account.
The queue answers browser proof preflights only for the local Vite origin and
the wallet SDK's `content-type`, `b3` and `traceparent` headers. Preflights do
not consume a proof slot; binary POST bodies still pass through unchanged.
The owned sidecar defaults to eight proof workers because an ACC deployment
wave can exhaust a smaller proof queue. The candidate ACC sponsor also limits
each transaction to two concurrent circuit requests and retries only a proof
server capacity refusal (`429`); it never retries a transaction submission.
Set `PASSPORT_RELEASE_PROVER_WORKERS` only for a measured local capacity change;
the shared prover's worker count is never changed. Starting with prepared
registry and candidate assets in `--attach-only` mode needs 40 GiB free;
restoring any missing ACC proof key still needs 50 GiB. Keep the private
deployment journal and browser profile if a deployment wave stops, since
earlier waves may already be on chain.
The launcher records the sidecar's exact
container ID and stops only that container on exit, preserving all chain state
and private receipts. Use this flag only with `up --candidate-assets --claim`;
check that port 16320 is free before starting. Candidate mode never starts or
reconciles the stable demo's owned compatibility prover. Its recorded container,
the shared stack and their volumes remain untouched.
The local owner bundle runs in a separate process with the pinned Rolldown WASI
binding. Its browser worker proves `create_domain` locally, fetching only pinned
public circuit bytes and parameters from the owner host. The host verifies and
caches the public parameter download; a first run needs access to the pinned
parameter source. The sponsor keeps its native wallet and private journal in
its own process; a bundle startup failure stops both processes without sending
a claim.
The candidate launcher requires `--claim` and a verified standalone registry profile.

The [synthetic shared-chain receipt](evidence/candidate-acc-combined-local-claim-20261122.json)
shows one candidate ACC created in the Passport page and a same-profile paid
`.night` claim with indexed success and a matching on-chain contract target.
The creation, claim and post-fix readback used separate signed heads. The final
head rejects an unowned prover listener and reopens the confirmed name, but a
single-head combined journey and named NIGHT send in that profile remain open.

A later [two-browser shared-chain run](evidence/shared-two-browser-demo-20261204.json)
created two candidate ACCs with independent mock passkeys, registered two names
through separate claim lanes, reconciled a deliberately dropped first dispatch
response without a duplicate claim, and credited 10 NIGHT units to each ACC.
It also funded one browser wallet and canonically registered its NIGHT output
for DUST generation. The final named-payment attempt retained an owner-start
original without a withdrawal ID; both ACC balances remained 10. Preserve that
browser original. This run qualifies the two-user name and funding path, but
does not qualify the full named NIGHT send. The private browser profiles and
operator receipts remain outside the repository.

An existing live profile supplies the standalone registry address and chain
anchor; its previously registered name is not used as a candidate ACC pin.
With a funded claim sponsor and prepared registry, `--setup --claim` opens
account creation and subsequent name registration in the same demo session:

```sh
nix develop -c node scripts/midnames-local-demo.mjs up \
  --contract-dir /absolute/path/to/prepared/acc/contract \
  --profile /absolute/path/to/current-local-registry-receipt.json \
  --prepared-registry /absolute/path/to/prepared/registry \
  --candidate-assets /absolute/path/to/verified/candidate-assets \
  --setup --claim
```

The candidate build checks the exact manifest and generated module hashes.
The service checks the complete candidate asset tree at startup. A successful
build or page start does not qualify the combined create, claim, deposit and
named-send journey; its native receipt must be recorded separately.
To enable candidate NIGHT deposits, first run the one-time
[`--candidate-funding-only` wallet provisioner](../../apps/passport-funding-service/README.md),
then add `--funding` to the candidate `up` command. It selects the separate
candidate wallet, asset policy, reservation journal and deployment log, and
uses loopback port 18789 while the stable demo may continue on 8789. The
candidate named NIGHT control is a separate opt-in: add `--night-send` together
with `--candidate-assets --claim --funding` only after both source and recipient
ACCs are activated, the source has a confirmed NIGHT balance, and a `.night`
name resolves to the intended recipient contract. The control keeps the
withdrawal and deposit as one recoverable browser intent. Preserve the same
browser profile if either leg becomes uncertain; do not initiate a new send.
The launcher rejects `--night-send` outside this candidate local profile.
The sponsor's single claim journal may still be occupied by a completed earlier
name; named sending can use that confirmed name without requesting a new claim.
When two browsers register names against the same local sponsor, their account
sessions remain independent but the sponsor wallet prepares one claim at a time.
An occupied quote request does not prepare or send a claim for the second browser.
After the original is canonically confirmed, or an expired prepared original is
proved unsent and unregistered, the next quote request archives that exact journal
and reuses the sponsor lane. An unconfirmed send keeps the lane occupied. Both
browsers retain their own passkeys and receipts; never clear either browser's
site data or the sponsor journal to force a new quote. Separate funded sponsor
lanes for genuinely overlapping preparations are tracked in issue #381.
The source preview has an opt-in two-lane candidate mode for local testing.
With the demo stopped and the shared sponsor lease free, run the wallet
provisioner below with `MN_PROOF_SERVER_URL=http://127.0.0.1:6300` and append
`--two-claim-sponsors`. It creates two **new** funded sponsor wallets and
separate durable funding receipts under the same private state directory;
inspect both `claim-lane-{1,2}-wallet-provision.json` files for `complete`.
Each lane receives `100000000` and `1000000000000` smallest NIGHT units. The
shared genesis wallet must have enough spendable NIGHT for both transfers and
fees. A failure before any recorded transaction or submission is saved as a
pre-submit refusal and releases the sponsor lease after both wallets stop; a
failure after either submission retains the exact lease and requires original
transaction reconciliation before another attempt.
Then launch the candidate command with `--claim-lanes 2`. The launcher starts
two wallet/owner hosts and one loopback router. A browser receives an HttpOnly
lane cookie only after a sponsor returns a valid first quote. Refused or invalid
quotes release provisional capacity. The launcher checks both funded seed
fingerprints, rejects duplicate sponsor wallets, and pins each lane's wallet
identity before either host starts. The account-to-lane assignment survives
restart, and every later quote, proof, preparation, dispatch and recovery must
use that same browser profile. A missing cookie or occupied capacity refuses
instead of switching a pending claim to another wallet. The two-lane path has
process routing tests and a two-Chrome synthetic browser check with separate
virtual PRF credentials, cookie jars, quote/prepare/dispatch/status routing,
owner contexts, reload and proxy restart. The 503 acknowledgement after fake
dispatch processing is not a chain send. A native two-browser run on the shared
Ledger 9 chain activated two separate ACCs and registered distinct names using
the two sponsor lanes. It also exposed a registry-root race: proofs prepared in
parallel can charge a sponsor fee while one claim fails. That earlier native gate
kept both browser sessions open but completed the first registration before
preparing the second. Shared-registry concurrency is tracked in
[issue #389](https://github.com/input-output-hk/midnight-passport-sdk/issues/389).
The two-lane local candidate uses a durable registry turn before owner proof. Both
browsers may review independent quotes, but only one begins owner proving and
fee-bearing dispatch against this registry at a time. The other browser waits
without opening its passkey or preparing a transaction. If its quote ages out,
it must review fresh terms. An unknown fenced original keeps the turn across
proxy restart. A pre-fence dispatch attempt keeps the turn until the sponsor
archives that exact original as expired and unsent; merely losing a response
does not release it. This serializes the shared domain-ID counter while keeping
sponsor wallets, cookies, journals and user approvals separate. Online hosts
need their own coordinator; the loopback router is not a network-wide lock.
When a later account needs a full lane, the router checks each exact fenced
original through its own sponsor. It reuses a lane only after that sponsor
archives an indexed success and the current journal is empty. The completed
assignment and original receipt remain available for the earlier browser's
read-only status check. A failed, pending, or unconfirmed original retains its
lane. A fresh native run exercised this turnover and registered two more names
without replacing the original accounts or sponsor wallets.
If the first quote response and cookie are lost, retry after that quote expires. The router
releases that unused quote assignment only when every recorded quote has expired
and the private sponsor journal contains no preparation, dispatch, or unknown
file. An original that may have
been prepared keeps the lane reserved for reconciliation. One lane remains the
default. A completed account's cookie permits read-only status for its original;
this local demo requires a fresh ACC/profile for another name claim.
With the two-lane candidate demo running, the explicit live browser gate is:

```sh
PASSPORT_MIDNAMES_TWO_BROWSER_NATIVE=1 nix develop -c \
  pnpm --filter passport-dapp run test:two-browser-native \
  /absolute/private/new-two-browser-receipt-directory --overlap
```

It defaults to two separate headless Chrome profiles with mock passkeys. Set
`PASSPORT_MIDNAMES_SECOND_BROWSER=webkit` on a **fresh** run to use Playwright
WebKit for browser 2; the engine choice is saved with the profiles and checked
on resume, funding and payment. The gate activates two
real local ACCs in sequence. Both browsers review a quote while the first holds
the registry turn; the second waits before owner proof and payment. Each then
prepares and dispatches its distinct paid name through its own live sponsor.
It checks each original receipt and
reconciles an unknown response without resending. Keep the private output and
browser profiles if the gate stops; do not rerun it against an unresolved
original. This gate intentionally does not use a person's Chrome or Safari data.
For a bounded restart check, start a fresh private output directory with
`--pause-after-first`; it stops after the first original is registered and
records both ACCs. Run the same directory with `--resume-originals` to check
that exact original without redispatch, then prepare and register the second
name. The gate saves dispatch intent before the browser click; a response-loss
resume asks the sponsor whether that same original is still prepared or fenced.
To exercise a sponsor acknowledgment that the browser never receives, use a
fresh private output directory with `--drop-first-dispatch-response`. The
harness forwards browser 1's original dispatch to its live sponsor, then
aborts only the browser response. It records `202` when that acknowledgment
arrives before the browser timeout; if the transport times out first, only
exact reconciliation of the saved original to an indexed registration counts.
Browser 2 is already waiting before owner proof. The first browser reconciles
its saved original; after indexed registration releases the registry turn,
browser 2 prepares and registers its name. The harness requires one dispatch
per browser. Keep the output and both profiles on failure, and use
`--resume-originals` against that directory only after checking its recorded
phase and sponsor originals. This tests a lost acknowledgment after sponsor
acceptance, not a connection dropped before sponsor receipt or a physical passkey.
After a completed run, the same private directory can be checked without a
new claim by appending `--verify-completed`. It reopens both mock-credential
profiles, checks their exact original status through the lane router, and
asserts that neither browser dispatches again. It also checks completed status
after the sponsor lanes have been assigned to later accounts.
The [saved-credential continuity receipt](evidence/shared-ledger9-saved-name-owner-continuity-20261204.json)
adds a separate read-only check at signed `5c568e4`: two fresh Chrome processes
reopened the retained ACCs and rederived their original public naming
commitments from each saved mock passkey without exporting the PRF witness.
Indexer API v4 and the node agreed on the current registry state at finalized
block 211120, with both names still bound to their original owner commitments
and ACC contract targets. This verifies continuity with the same available
credential after process restart. It does not provide a replacement credential
or recover a name after that credential is lost.
After a controlled demo shutdown and relaunch against the same shared stack,
both retained profiles reopened again and checked their completed originals
without another claim dispatch; the receipt records the private log hash.
The [native overlap receipt after review fixes](evidence/registry-turn-two-browser-native-20261203-e37b9f8.json)
records two indexed-success claims, one dispatch per browser, read-only status
after reopening both profiles, and release of both turns against exact archived
finality. It qualifies this local router and mock-passkey profile only. Other
hosts and online deployments need a coordinator shared by all writers. The
[current browser-local proof run](evidence/shared-ledger9-browser-local-owner-proof-20261204.json)
again activated two separate ACCs and registered two paid names through the
two-lane demo after removing the private owner-proof route. Reopening both
profiles sent nothing, and a separate read-only node-finalized check matched
both owner commitments and ACC targets. Its successful browser run did not
retain an HTTP trace; the earlier unsent browser proof probe checked public
artifact GETs and absence of a private proof POST. Physical credentials and
online providers remain outside this local result. The
[later native lost-response run](evidence/shared-ledger9-browser-local-owner-proof-lostack-20261204.json)
retained the paid browsers' HTTP trace: each fetched public proof parameters
once by GET, neither called the retired private proof route, browser 2 waited
for its registry turn, and both claims finalized after browser 1 lost its
dispatch response. Each original was dispatched once; a read-only reopen
after lane turnover sent neither again. The local scope and credential limits
are the same. The
[earlier native receipt](evidence/registry-turn-two-browser-native-20261203.json)
remains retained with its original source pin.
The [shared-chain named-payment receipt](evidence/shared-ledger9-two-browser-named-night-20261204.json)
continues those two browser profiles after separate ACC funding. The sender's
built-in wallet received NIGHT and registered DUST. One reviewed 1-unit payment
to the other browser's registered name finalized both original legs; fresh
independent browser reads observed ACC balances 10/10 → 9/11. Earlier owner
attempts that failed before the durable submission callback were archived as
pre-submit refusals. An older no-ID original in the recipient browser remains
preserved for separate reconciliation. This run covers the shared local Ledger 9
candidate with development mock passkeys, not physical or online providers.
A [fresh combined two-browser run](evidence/shared-ledger9-two-browser-complete-journey-20261204.json)
started with two newly activated ACCs and paid names in the same isolated
Chrome profiles. Registration ran at signed `220b6290`; funding and payment
ran at signed `6996f641` after a docs-and-evidence-only commit. After the
first claim's lost browser response was reconciled, each ACC received one
deposit of 10 smallest units of NIGHT. The sender's separate wallet was
funded and registered for DUST, then one automated payment of 1 smallest unit
of NIGHT to the other browser's name finalized both legs. Read-only reopen and
node-finalized checks found ACC balances 10/10 → 9/11 in the same smallest
units and unchanged name-to-ACC bindings. This qualifies one local mock-passkey
chain, not online or physical providers.

A later [exact-head sequential funding and named-payment receipt](evidence/shared-ledger9-sequential-funding-named-night-20261204.json)
reused those two Chrome profiles on the same attached Ledger 9 chain. One
fenced service request funded the first browser's ACC from 8 to 18 smallest
NIGHT units; the second browser made one UI funding request, moving its ACC
from 12 to 22. The funding service stayed on the same process while its
inventory became temporarily unavailable after each credit and then recovered.
Chrome 1 reviewed and sent 1 unit to Chrome 2's `.night` name. Both payment
legs finalized, and a node-checked same-block ACC read and read-only browser
reopen agreed on balances 17/23. The first funding action was a direct service
request, not a Chrome 1 UI click. Recovery times are first observed samples;
the provider cause, online behavior and physical-passkey behavior remain open.

A [fresh exact-head two-browser UI funding and named-payment receipt](evidence/shared-ledger9-two-browser-ui-funding-named-night-20261204.json)
closes that local UI coverage gap at signed `c2ee4e24`. Both retained Chrome
profiles independently clicked Fund once: their ACC balances moved 17/23 to
27/33 smallest NIGHT units while the same funding service stayed running.
Each original completed, both preparation and deposit transactions finalized,
and strict inventory
recovered after temporary unavailability. Chrome 1 then reviewed one 1-unit
NIGHT send to Chrome 2's `.night` name. Both payment legs finalized; a
node-checked same-block ACC read and read-only browser reopen agreed on 26/34
smallest NIGHT units with no observed mutation request. The accounts and names
were retained from earlier registration. The provider cause, online behavior and physical
passkeys remain outside this run.

To repeat the two **Passport UI** deposits on an existing, completed two-browser
name run, keep the same private directory and both saved browser profiles. The
shared demo must have a funded, strictly synchronized NIGHT funding wallet.
Run the opt-in gate with a fresh run ID and no other user of these profiles:

```sh
PASSPORT_MIDNAMES_TWO_BROWSER_FUNDING_NATIVE=1 nix develop -c \
  pnpm --filter passport-dapp run test:two-browser-funding-native \
  /absolute/private/existing-two-browser-receipt-directory --fund run-20261204c
```

The runner records each click before dispatch, captures one durable original
request ID per browser, waits for its complete status and strict inventory
recovery before moving to the second browser, and checks preparation and deposit
transactions against the node-finalized API v4 chain. It checks the same funding
service PID throughout. An interrupted or uncertain run retains its private
receipt and lock: reconcile those exact originals before another funding run;
never pick a new ID to bypass the lock. A completed run can be rechecked without
another funding click by replacing `--fund` with `--verify` and keeping its run ID.
If the page stops **before every funding click**, retain the failed receipt,
confirm zero captured POSTs and unchanged ACC balances, and release only its
exact owned lock through a recorded reconciliation. A later run accepts that
explicit `reconciled-pre-click` receipt only with its preserved failed bytes and
zero-click evidence. A clicked or uncertain original never takes this path.
The test uses mock passkeys and real local services. It does not fund the
browser's separate sender wallet or qualify an online or physical provider.
The [repeatable native receipt](evidence/shared-ledger9-repeatable-two-browser-funding-payment-20261204.json)
records one UI funding click in each retained Chrome profile at signed source
`f655faab`: the ACC balances moved 26/34 → 36/44 smallest NIGHT units, all four
funding transactions finalized, and strict inventory recovered on the same
sponsor. The existing named-payment gate then finalized one reviewed 1-unit
NIGHT send to browser 2's `.night` name, leaving 35/45; a separate node-state
read checked both ACCs at the same finalized block. The receipt also preserves
the runner's initial zero-click locator failure and exact lock reconciliation.

A later [Chromium/WebKit native journey](evidence/shared-ledger9-chromium-webkit-named-night-20261205.json)
used fresh persistent mock-passkey profiles for two ACC activations, overlapping
claims, separate UI deposits and a reviewed named send of one smallest NIGHT
unit. The reopened balances were 10/10 → 9/11 smallest NIGHT units. Its sender wallet needed a separate
local genesis transfer and DUST registration before payment; the first payment
attempt stopped with zero clicks, then its exact lock and receipt were
reconciled before the successful run. This does not qualify physical Safari
passkeys or an online Midnames provider.

For a repeatable post-funding payment gate, first finish the two-browser name
runner above and fund both ACCs through their separate browser profiles. Fund
the sender's built-in wallet with the guarded local helper below while the
Passport demo is stopped, then restart the same demo and enable DUST generation
in that sender profile. With both ACC balances readable and positive DUST, run:

```sh
PASSPORT_MIDNAMES_TWO_BROWSER_PAYMENT_NATIVE=1 nix develop -c \
  pnpm --filter passport-dapp run test:two-browser-payment-native \
  /absolute/private/existing-two-browser-receipt-directory --send run-20261204b
```

The gate requires a clean committed source tree and an existing two-browser
registration receipt. It records source commit/tree, both starting balances and
a conservative click intent before the browser action. It retains the original
transaction IDs after finality and reopens each
independent mock-passkey browser profile and checks the resulting balances,
sender journal, the recipient's unchanged active originals, and both
transactions against the canonical finalized node. An exclusive private run
lock prevents another process or a different run ID from sending concurrently.
It never funds an ACC, a browser wallet, or DUST automatically. If the run
stops, keep its lock and original; do not invoke `--send` again or choose a new
run ID to bypass it. If **zero send clicks** occurred, an exact archived failed
receipt and recorded release of that run's lock permit a new ID; the runner
checks the preserved bytes, hash, accounts, browser engines and zero-click
state. Any clicked or uncertain original remains fenced. A completed receipt
releases the run lock and permits
`--verify run-20261204b` for a read-only reopen without rewriting that receipt.
Choose a new run ID only after every earlier run is complete or has the exact
zero-click reconciliation above. An absent browser journal does not prove that earlier site
data was never lost. This local candidate gate does not qualify physical or
online providers.

To qualify the **between-leg recovery** on those same funded profiles, choose
a fresh run ID and replace `--send` with `--send-interrupted`. The browser gate
waits until the original withdrawal has a canonical finalized block, then
blocks the sender browser's subsequent loopback proof POSTs while its deposit
is unfenced. It records the still-unfenced deposit, checks that the recipient ACC has
not been credited, closes the sender process, and reopens that profile to
resume **only the saved withdrawal's deposit**. It verifies both final
transaction IDs and balances after recovery. If interception, finality, or
recovery cannot be proved, it retains the run lock and original receipt for
manual reconciliation; do not start another send under a new run ID. A
completed recovery run supports the same read-only `--verify <run-id>` command.

A [shared Ledger 9 between-leg recovery](evidence/shared-ledger9-two-browser-deposit-interruption-20261204.json)
passed at signed `11ee0360` using the same two mock-passkey Chrome profiles as
the combined journey. From ACC balances 9/11, one reviewed payment of 1
smallest unit of NIGHT finalized its withdrawal. The harness blocked three
subsequent browser deposit-proof POSTs before a deposit original was fenced;
the recipient still held 11. A fresh sender browser process reopened the
saved original and one resume click finalized only its deposit. The saved
withdrawal transaction ID was unchanged, both legs were checked against the
canonical finalized node, and fresh ACC balances became 8/12 smallest units.
A separate read-only `--verify` pass reopened the same archived original
without sending again. The local synthetic profile and interruption point are
recorded in the redacted receipt; online and physical-provider recovery remain
unqualified.

A later [guarded two-browser run](evidence/shared-ledger9-guarded-two-browser-payment-20261204.json)
at signed source `2509226a` required the automated browser confirmation to
match the exact reviewed name, registry, source and recipient ACCs, binding,
amount, fresh balance and withdrawal-to-deposit operations. Any different
browser dialog was dismissed. One ordinary payment finalized both legs and
moved the retained ACC balances 35/45 → 34/46 smallest NIGHT units. A second
payment deliberately blocked three deposit-proof requests after its original
withdrawal finalized; a fresh sender process matched the saved request to the
original review and resumed only that withdrawal's deposit, moving balances
34/46 → 33/47. Separate post-completion reads compared registry and both ACC
state bytes with the canonical node at finalized blocks 212274 and 212310.
The two browser receipts and node receipts are preserved privately with hashes
in the redacted receipt. This is automated local mock-passkey acceptance, not
human or physical-provider approval, an online name, or a released package.

For a no-submit check on the two retained local browser profiles, use a fresh
private receipt path. The test reopens both mock-passkey ACCs, attempts an absent
recipient, the sender's own registered name, and an amount above the live sender
balance. All three must refuse before owner review, proof, or transaction
submission. It compares the complete browser payment journal before and after
each refusal, then reopens
the recipient to check both displayed balances. It never approves or sends a
payment. Keep both Chrome profiles closed in other processes while it runs:

```sh
PASSPORT_MIDNAMES_TWO_BROWSER_REFUSALS_NATIVE=1 nix develop -c \
  pnpm --filter passport-dapp run test:two-browser-refusals-native \
  /absolute/private/existing-two-browser-receipt-directory \
  /absolute/private/new-refusal-receipt.json
```

This verifies the connected local UI and retained journal for those three
preflight cases. Unsupported asset and non-contract target classes, on-chain
name repoint, physical passkeys, and online providers require separate
qualification.

A [shared-chain Chromium/WebKit receipt](evidence/shared-ledger9-two-browser-self-recipient-refusal-20261205.json)
records all three no-submit refusals at signed `b95688e2`. The payment journal
and 9/11 smallest-unit NIGHT balances stayed unchanged, with zero owner dialogs,
proof requests or mutation requests. A later same-block node/indexer read
confirmed the registry and both ACC state bytes and the two original mappings;
it was not a same-instant pin of the earlier browser balances.

A later [node-pinned value-read receipt](evidence/shared-ledger9-node-pinned-value-refusals-20261205.json)
at signed source `2743e72a` records a normal-origin two-Chromium mock-passkey
check. An absent name and an unaffordable named route refused before owner
review. A separate injected sender ACC node-state mismatch also refused as
`Unavailable`; one node state read was tampered. The payment journal and browser
balances of 33/47 smallest NIGHT units stayed unchanged, with zero owner dialogs
or proof requests. This qualifies local pre-review refusal, not a successful
payment, physical-passkey consent or online provider behavior.

A subsequent [current-head named payment receipt](evidence/shared-ledger9-node-pinned-value-payment-20261205.json)
records one automated confirm and one browser send click at signed source
`0d9f8320`. The private runner checked the name, source and recipient ACCs,
amount, network and request-ID shape, but not the entire displayed review.
The browser and service read 33/47 smallest NIGHT units before the send. The
withdrawal and ACC deposit each indexed `SUCCESS`; a later same-block
node/indexer check matched the registry and both ACC state bytes and decoded
32/48 smallest NIGHT units. The original journal retained
distinct leg IDs. This is one local synthetic payment, not an exact review-guard
qualification. Physical passkeys, independent online authority and a released
binding remain unqualified. [#397](https://github.com/input-output-hk/midnight-passport-sdk/issues/397)
tracks the private runner's complete-dialog and duplicate-prompt guard before reuse.

For a future native payment run, the source-controlled
[`native-named-payment-review.mjs`](../../scripts/qualification/native-named-payment-review.mjs)
guard requires a frozen route snapshot **before** the send click: both ACCs and
bindings, canonical name, registry, bridge and its encoded wallet address,
network, amount, fresh source balance, exact withdrawal/deposit operations,
and planned request and consent-flow IDs. Obtain the name target, bindings and
balance from fresh finalized node-pinned reads; a prior receipt is not a fresh
snapshot. `planNativeNamedPaymentIds` installs
those two IDs in a fresh test page just before the click. Attach `guard.dialog`
as the browser dialog listener and call `guard.arm()` immediately before the
click. It accepts only one byte-for-byte matching review after the caller's
`persist` callback resolves. The native runner must fsync its private receipt
before that callback resolves; a no-op callback does **not** make a payment
run durable. Every other or repeated dialog is dismissed. Pass any
visible payment ceremony to `guard.handleVisibleCeremony`, which checks its
complete displayed details and route metadata against the pre-click snapshot
and clicks **Cancel** for an unknown or repeated step. Call
`guard.assertHealthy()` during the run and `guard.assertComplete()` before
claiming review acceptance. Use a distinct durable request ID, check for an
unresolved original before the click, and preserve the original journal and IDs if any
later proof, dispatch or finality result is uncertain. The fake-dialog suite
can be run without moving value:

```sh
nix develop -c node --test tests/native-named-payment-review.test.mjs
```

The guard and its fake fixture do not retroactively qualify the preceding
payment. A later [exact-guard native receipt](evidence/shared-ledger9-exact-review-guard-payment-20261205.json)
records one fresh request at signed source `1acf00a6`, one browser click, one
byte-matched review and one matching credential ceremony. The runner fsynced
each observation before approval. Its pre-click node-pinned source balance was
32 smallest NIGHT units at finalized block 215141; both original transaction
legs reached canonical `SUCCESS` at blocks 215146 and 215158. A separate
same-block node/indexer check at finalized block 215165 matched the registry
and both ACC state bytes, with balances 31/49. One wrong-label guard refusal
and one deliberate cancel-only diagnostic were archived with no leg IDs and
unchanged node-checked balances;
neither was retried as an original. This is local automated mock-passkey
qualification for [#397](https://github.com/input-output-hk/midnight-passport-sdk/issues/397),
not human consent, physical-provider or online name-authority acceptance.

## Compare a local name through the node and indexer

The read-only `check-independent-node-mapping.mjs` attaches to the existing
shared Ledger 9 stack through `scripts/midnight-attach.sh`. It does not start a
stack, use a wallet or dispatch a transaction. It selects one indexer block that
the node confirms is canonical and finalized, fetches the registry and two ACC
states from both sources at that exact block, and requires byte agreement. It
then runs the same pinned Midnames contract-call decoder independently over
each source's bytes. Both names must resolve to their expected activated ACCs.
Keep the input and fresh receipt in a private directory:

```json
{
  "schemaVersion": 1,
  "networkId": "undeployed",
  "genesisHash": "<0x plus 64 lowercase hex characters from midnight-attach.sh>",
  "registryProfile": "standalone-0.36.1",
  "registryAddress": "<deployed local registry address>",
  "bindingId": "acc-s3r1.1-zkir036",
  "mappings": [
    { "name": "<first>.night", "accountAddress": "<first activated ACC>" },
    { "name": "<second>.night", "accountAddress": "<second activated ACC>" }
  ]
}
```

```sh
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  ../../examples/midnames-local/check-independent-node-mapping.mjs \
  /private/local-mapping-profile.json /private/fresh-local-mapping-read.json
```

The result proves a replaceable local read path for the same selected chain
state. The node and indexer may still share an operator; this is not online
provider independence, cryptographic inclusion, physical-passkey acceptance or
public `passport.night` admission.
The [redacted shared-chain receipt](evidence/shared-ledger9-independent-node-mapping-20261205.json)
records an exact signed-head comparison of two activated named ACCs at finalized
block 213678, plus a swapped expected-target refusal that wrote no receipt.

The [repeatable shared-chain receipt](evidence/shared-ledger9-two-browser-refusals-repeatable-20261204.json)
records an exact-head pass on two retained mock-passkey profiles: no owner
dialog, proof POST, or mutation request in either case; identical browser
payment journal hashes before and after; browser ACC balances of 35/45 before
and after; and a later same-block node-canonical read of both ACCs and the
registry at block 211888. The post-refusal node read is not a same-instant
pin for the earlier browser display.

For a **new** account/name on the same chain, select a new, explicit
`--claim-journal-id` when starting the demo. The launcher retains the earlier
journal and uses a separate private directory under `--state-dir`; restart with
the same ID to recover an uncertain original. Do not select a new ID to retry
an uncertain claim. The host checks every earlier active journal's exact
original against a canonical node-finalized block and the name/ACC binding at
that block before it admits a separate journal. Only one claim host runs at a
time, and the shared sponsor lease must be free before switching journals. The
default journal remains unchanged when the flag is omitted.
The [connected browser receipt](evidence/candidate-connected-browser-night-send-20261122.json)
shows this opt-in control completing a 4 NIGHT payment to an already registered
name. It preserved the original withdrawal through a deposit preparation failure,
then reconciled both finalized legs without resending either. That run used a
synthetic passkey and crossed signed source heads.
A later [one-head browser receipt](evidence/candidate-onehead-create-claim-pay-20261122.json)
records a new ACC, a name claimed after activation, independent device-wallet
funding and DUST, and both canonically finalized legs of a 4 NIGHT payment to a
named recipient ACC. The browser archived only those original IDs after one
explicit finality check. A separate 1 NIGHT follow-up on a later signed head
completed automatically after submission, without another click or leg.
Both runs used a synthetic passkey on the local provisional binding; online
and physical-provider qualification remain open.

The [concurrent launch check](evidence/candidate-concurrent-funding-launch-20261122.json)
verified both pinned services, a headless page smoke and clean owned shutdown
on the shared stack. It sent no transaction. The
[native funding receipt](evidence/candidate-funding-native-20261122.json)
confirms 10 base units credited and a same-ID replay on shared Ledger 9. A
[headless Passport page run](evidence/candidate-funding-browser-20261122.json)
then credited another 10 units through the live candidate services, reopened
at 24 units without resending, and checked finalized Indexer API v4 state. It
used a fixture to select the existing ACC, so a fresh passkey and actual account
connector remain part of the combined browser journey. An
[exact-head exported-adapter proof-only run](evidence/candidate-acc-shared-adapter-deposit-proof-20261122.json)
validated the generated module, candidate deposit verifier and unbound proof,
and a later [native settlement](evidence/candidate-acc-shared-adapter-settled-deposit-20261122.json)
used a separately funded synthetic wallet to consume a reconciled exact
4 NIGHT output. The recipient ACC balance moved from 0 to 4. The candidate
demo launcher still disables named NIGHT sending by default. The page admits
only the exact candidate pin with an explicit local profile, loopback
service/chain endpoints, fresh owner review and a binding-pinned original
journal. Headless checks cover page admission and no-ID refusal; the connected
browser receipts above add local two-leg payment, original-only recovery and
one-head claim-to-payment evidence.

### Register a name and fund a Passport account

The local demo can register a name **after** ACC activation. Stop the demo first,
then provision two dedicated wallets from the local genesis wallet. The provisioner
requires the shared sponsor lease to be free, writes private seeds, a funding
token and a NIGHT-only policy under the demo state directory, and records each
transfer before proceeding. An interrupted transfer remains fenced for manual
reconciliation; never rerun it by clearing a receipt or lease.

```sh
nix develop -c env \
  MN_NETWORK_ID=undeployed \
  MN_NODE_URL=http://127.0.0.1:9944 \
  MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
  MN_INDEXER_WS_URL=ws://127.0.0.1:8088/api/v4/graphql/ws \
  MN_PROOF_SERVER_URL=http://127.0.0.1:16320 \
  pnpm --filter passport-dapp exec node --experimental-import-meta-resolve --import tsx \
  ../../scripts/midnames-demo-wallets.mjs \
  "$HOME/.local/share/midnight-passport/local-demo" \
  /absolute/path/to/prepared/acc/contract
```

Use the same pinned ACC contract directory and a prepared standalone registry
from [registry preparation](#midnames-local-demo-and-registry-preparation).
The shared Ledger 9 node and v4 indexer must already be attached. The provisioner
does not start Docker. For the current local chain the complete demo is:

```sh
nix develop -c node scripts/midnames-local-demo.mjs up \
  --contract-dir /absolute/path/to/prepared/acc/contract \
  --prepared-registry /absolute/path/to/prepared/registry \
  --claim --funding
```

Open the activated ACC with its passkey, go to **Passport account → Balances →
Register a .night name**, enter an unregistered name such as `yurii.night`, and
click **Continue registration**. If you have not chosen a label, **Suggest a
local .night name** fills a random `demo-<24 hex characters>.night` candidate
after checking for an earlier credential-scoped selection; it does not claim
or reserve that name. Review the exact quote and click **Approve with
passkey**. The page then displays the saved payment terms without sending; click
**Confirm payment and register** after reviewing them. The page checks the
original claim after dispatch. Raw receipts and manual checks remain under
**Receipt and recovery details** for diagnostics.
The local sponsor sets the balanced transaction deadline to the displayed quote
expiry; review and confirm before that deadline. **Continue registration** first
reconciles any retained original. For an unsent transaction past its TTL, the
sponsor verifies no dispatch fence, no indexed original and an unregistered
name before it archives the private journal; the browser retains the receipt
in released history. A fenced or uncertain send stays pending for read-only
reconciliation. An indexed failed claim retains its original receipt and
requires explicit verified-failure release before a fresh quote. Registration is
optional and can be done in a later session with the same account credential.
The separate **Deposit** page offers the configured NIGHT amount. Each deposit
requires the funding wallet's allowlisted asset and available balance.

### Prepare a synthetic browser wallet for named sends

ACC funding does not fund the separate built-in browser wallet. A fresh wallet
needs its own NIGHT output before **Enable DUST generation** can register that
output and pay a named-send fee. For an isolated synthetic browser profile,
connect the built-in wallet and copy its displayed unshielded
`mn_addr_undeployed1…` address. Stop the Passport demo through its launcher and
wait for the shared sponsor lease to be released; leave the shared Midnight
stack running. Then make one explicit local transfer from the public genesis
wallet:

```sh
nix develop -c pnpm --filter passport-dapp exec node \
  --experimental-import-meta-resolve --experimental-transform-types \
  --experimental-loader ../../scripts/passport-source-loader.mjs \
  ../../scripts/midnames-browser-wallet-fund.mjs \
  "$HOME/.local/share/midnight-passport/local-demo" \
  /absolute/path/to/prepared/acc/contract \
  'mn_addr_undeployed1…' --send
```

Replace the example address with the exact displayed synthetic wallet address.
The command attaches to the existing Ledger 9 node, API v4 indexer and prover,
checks the candidate registry's chain anchor and holds the shared genesis
sponsor lease. It sends fixed outputs of `100000000` and `100000000000` NIGHT
smallest units to that one wallet, records the finalized transaction bytes and
identifiers in private files, and waits for canonical success. One recipient
address has one receipt name; even a completed transfer cannot be sent again by
rerunning the command. An uncertain transfer retains its original receipt and
lease for reconciliation. The script never starts or stops the shared stack.
If proving fails before a transaction is prepared, the private receipt records
`pre-submit-refused` and releases the sponsor lease. After checking that receipt
and confirming there are no prepared bytes, rerun the same command with
`--retry-pre-submit`; it requires the exact same recipient and amounts, retains
the previous refusal, and still cannot retry a fenced or submitted transfer.
For the earlier 10,000 NIGHT helper plan, an exact `Insufficient funds`
pre-submit refusal may retry the same recipient with the current 1,000 NIGHT
plan. The prior amounts and refusal remain in the receipt history.

Restart the same Passport demo, reconnect that wallet, choose **Enable DUST
generation**, and wait for a positive DUST balance before sending by name.
The browser retains an uncertain registration ID and must reconcile it before
another attempt. This command is a local synthetic-demo operator action, not
an automatic wallet faucet or online funding route.

The launcher enables claim controls only when the funded sponsor and pinned
owner bundle are ready. It retains one original claim journal in this demo state
directory. Reusing that journal for a different name or account refuses; preserve
it for recovery. The sponsor wallet, funding wallet and ACC fee sponsor have
distinct seeds, and the browser never receives either sponsor seed. This local
standalone `.night` profile does not issue public `passport.night` names. The
registered domain's future subdomain payment address is the dedicated local
claim sponsor's controlled unshielded address; retain that wallet seed with the
registry state if demonstrating later subdomain purchases.

### When no shared stack is running

`stack` starts a separate `midnight-passport-ledger9-demo-…` project from
[`docker-compose.ledger9.yml`](../../infra/localnet/docker-compose.ledger9.yml),
with the same pinned Ledger 9 images and loopback ports. It creates private
indexer credentials under `~/.local/share/midnight-passport/local-demo` and
never controls `midnight-network`. If any required port is occupied by an
incompatible or partial stack, it refuses to start. `stack` leaves its owned
project running so setup can continue; `stop` stops that exact recorded
project while preserving its volumes.
The launcher serializes `stack`, `up`, and `stop` with a private lock at
`~/.local/share/midnight-passport/midnames-local-demo.lock`. It records full
container IDs in `owned-stack.json` and `compat-prover.json` and verifies them
before stopping its own fallback or prover. If Docker cannot confirm cleanup,
the lock remains. Check the PID recorded in that lock, confirm the launcher is
no longer active, compare the marker IDs with Docker's full IDs and Compose
project labels, stop only those exact containers, and confirm the service and
shared sponsor lease have drained before removing only this launcher's lock.
Keep the private registry, receipts and Docker volumes intact.

```sh
nix develop -c node scripts/midnames-local-demo.mjs stack
nix develop -c node scripts/midnames-local-demo.mjs up --setup \
  --passport-repo /absolute/path/to/passport
```

Create and activate the intended ACC in setup mode. Then follow
[Bootstrap the registry on an existing local stack](#bootstrap-the-registry-on-an-existing-local-stack)
and [Claim one name on the shared Ledger 9 registry](#claim-one-name-on-the-shared-ledger-9-registry)
using the fallback stack's same loopback endpoints. Both commands preserve
their original receipts; use a fresh name and private naming secret. Once the
claim receipt says `PASS`, run `up --profile /absolute/path/to/shared-claim.json`
with the same ACC option. The launcher verifies that receipt's original block,
live registry contract target, and activated ACC before enabling naming. It
will refuse the shipped `paidfix.night` receipt on a different chain. For a
later session, `check --profile ...` verifies an existing stack without
starting Docker. Use `stop` only for the Passport-owned fallback project.

This is a local transitional `.night` demo. It does not issue public
`passport.night` subdomains or implement MIP-0007's delegated registry.

This fixture uses the [`ledger-9-live` Midnames source](https://github.com/midnames/ns-sdk/tree/ledger-9-live)
on the Passport standalone Ledger 9 stack. Prepare artifacts with the Passport
SDK's pinned Nix toolchain. [The manifest](registry-manifest.json) records the
exact upstream commit and source hash; the command fetches `ns.compact` from
that branch and checks its bytes against the hash. A changed branch source fails closed
until its contract and generated artifacts are reviewed and repinned. It updates
the language pragma for Compact 0.35.0, compiles with `--feature-zkir-v3`, and
verifies each generated module, circuit, prover and verifier against the
reviewed hashes. This is a fresh local deployment; the upstream 2.1.0 SDK's
write pause applies to its previously deployed registry, not this local one.

```sh
nix develop -c node examples/midnames-local/prepare.mjs \
  --upstream-ledger9 /absolute/path/to/fresh-output
```

For an offline preparation, replace `--upstream-ledger9` with an absolute path
to a local copy of [`ns.compact` at the pinned commit](https://github.com/midnames/ns-sdk/blob/f8f2edd425221b95c9158d74e7318d2fbb4f61b2/ns.compact).
The same source hash check applies.

The output directory must be new. A failure leaves the original diagnostics
and partial output available for inspection. Use the standalone resolver
profile only on `undeployed`. It requires the deployed registry to match all
13 verifier hashes. The deployed Passport ACC must still match its own pinned
binding and be activated. The registry build and key checks are prerequisites
for live qualification.

## Bootstrap the registry on an existing local stack

The disposable qualification runner below deploys an ACC and registry together.
For a local Passport demo that already has a healthy `undeployed` Ledger 9
node, v4 indexer and proof server, `bootstrap-registry.mjs` deploys **only the
registry**. Create and activate the intended ACC first, then supply its full
64-hex contract address as the root target. The script checks the prepared registry hashes,
node/indexer finality agreement, the standalone chain name and the prover before
claiming the native lease or starting a wallet. It verifies signed source and physical
artifacts after claiming the lease, then confirms the ACC's pinned binding before
submitting a transaction. Run it only when you control the stack and no other process is using
the same local genesis funding wallet. The default Passport service and funding
service may use that seed: stop only your own instances of those services while
keeping the node, indexer and prover running, or use a separately funded wallet
in a different deployment flow. Do not stop another session's services to make
room for this command. Set `ACC_CONTRACT_ADDRESS` to the full
64-hex address of that activated ACC before running. The command also requires
15 GiB free and a free native qualification lease; reconcile an interrupted
run before starting a new bootstrap.

On the designated shared Ledger 9 stack, create the ACC with the same pinned
Passport binding before registry deployment. Reuse a verified 52-key ACC export
or prepare one with `pnpm demo setup`; keep its manifest and keys unchanged
during the run. The launcher attaches to the existing stack and creates a
private chain anchor and sponsor lease in the selected state directory:

```sh
run_dir="$HOME/.local/share/midnight-passport/shared-ledger9-$(date +%Y%m%d%H%M%S)"
install -d -m 700 "$run_dir"
MIDNIGHT_STACK=shared-ledger9 PASSPORT_REGISTRY_FILE="$run_dir/registry.json" \
  nix develop -c pnpm demo check --no-key-service
MIDNIGHT_STACK=shared-ledger9 PASSPORT_REGISTRY_FILE="$run_dir/registry.json" \
  nix develop -c pnpm demo up --contract-dir /absolute/path/to/pinned-acc/contract \
    --no-key-service --mock-passkey
```

Open the printed `http://localhost:5173/?mockPasskey` URL in a **dedicated
private browser profile**, create the account, and retain that profile and
the full 64-hex ACC address outside Git. The mock passkey is for local
development only; use a PRF-capable real authenticator for a real deployment.
Wait for the browser's created status and check the live indexed activation, then
stop only this demo and confirm its successful service drain and sponsor lease
release. The registry bootstrap below checks the live account binding and
activation again before it sends. An uncertain creation or shutdown must be
reconciled from the original deployment records and transaction IDs; do not
create another ACC merely because the browser response was lost.

```sh
PASSPORT_MIDNAMES_BOOTSTRAP=1 PASSPORT_RC_LOCALNET=1 \
MIDNIGHT_NETWORK=local MN_NETWORK_ID=undeployed \
MN_NODE_URL=http://127.0.0.1:19944 \
MN_INDEXER_URL=http://127.0.0.1:18088/api/v4/graphql \
MN_INDEXER_WS_URL=ws://127.0.0.1:18088/api/v4/graphql/ws \
MN_PROOF_SERVER_URL=http://127.0.0.1:16300 \
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  --experimental-import-meta-resolve \
  "$PWD/examples/midnames-local/bootstrap-registry.mjs" \
  "$PWD/review/midnames-bootstrap-my-run" \
  /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract \
  "$ACC_CONTRACT_ADDRESS"
```

Use the actual ports of the intended local stack; the four endpoints must be
explicit loopback URLs, and the HTTP/WS indexer pair must share a host and port.
For the designated shared Ledger 9 stack, run
`nix develop -c bash scripts/midnight-attach.sh` first, then use the endpoints
in `infra/networks/shared-ledger9.env` with this same bootstrap command. It
attaches to the running stack and performs no Docker lifecycle action. The
development genesis sponsor is public and pre-funded on this chain; coordinate
exclusive wallet use with other sessions before a deployment. The shared Passport
demo now holds the same stable native sponsor lease while its service uses this
wallet. Stop only your own demo, confirm its service drain and lease release,
then bootstrap the registry. If either run retains the lease, reconcile its
original transactions and receipts before proceeding. Supply an
activated ACC address from this exact chain, and keep a fresh private receipt
directory. A responding endpoint or funded wallet alone does not establish
that the ACC or registry is deployed.
If the shared stack's newer prover rejects activation of the pinned Compact
0.35 ACC, retain the deployed account and passkey; the
[isolated compatibility prover](../../infra/localnet/README.md#isolated-prover-for-the-pinned-compact-035-acc)
can test recovery of that same pending account against the shared node and v4
indexer. Do not start another account or call the registry bootstrap until the
live ACC is activated.
An ACC can be deployed with all 52 pinned verifier operations and still have
`booted=false`. On the current shared Ledger 9.1.0.1 node, an earlier Compact
0.35 / Compact.js 3.0.0-rc.3 attempt generated proofs on the isolated prover,
but the node rejected activation (`Custom error: 104`, `ran out of gas budget`).
The current [Compact.js release](https://docs.midnight.network/relnotes/compact-js/compact-js-3-0-0)
fixes overwrite-related gas checks but requires Compact 0.36 artifacts; the
cause of this particular node rejection has not been established.
With the released `@midnightntwrk/ledger-v9` 1.0.0 client pinned, a bounded
retry activated that same ACC on the shared chain. This result applies to the
observed local profile; confirm the live account and registry independently
on every other chain.
Keep the rejected submission as a failed attempt and retain its original
address, passkey and diagnostics. Before any further activation attempt,
reconcile the chain and investigate the rejection. Do not treat a deployed
but unactivated ACC as the root target or create a replacement merely because
the browser failed.
The registry artifacts also use Compact 0.35. If the isolated prover is
required for this chain, set the bootstrap command's explicit
`MN_PROOF_SERVER_URL=http://127.0.0.1:16301` while retaining the shared
node and v4 indexer URLs from `infra/networks/shared-ledger9.env`. Its version
preflight and an actual indexed registry deployment must pass; the alternate
endpoint alone does not establish compatibility.
Choose a fresh direct child of the SDK's ignored `review/` directory for each
receipt. The script uses the standalone genesis development seed, pays local DUST fees, and writes each
original transaction's bytes and identifier to private files before continuing.
Its receipt records the node, `midnight-ledger-v9` crate and indexer protocol
versions and requires them to remain stable through the final read. A newer
stack, including [node 2.1.101 with ledger 9.1.0.1](https://docs.midnight.network/relnotes/node/node-2-1-101)
(crate version 1.0.1), needs a fresh completed deployment and final registry
read before compatibility can be claimed; a responding endpoint alone does not
qualify that version.
It installs the 13 verifier keys in bounded waves, retires the deployment
maintenance authority, and rereads the final registry and root owner commitment
from the indexer. A failed or interrupted run retains its receipt, private root
secret and original transactions. Inspect those originals on the same chain;
never rerun the command as a blind repair or overwrite the receipt directory.
The private `root-secret.private.hex` controls the local root name and must stay
with the operator, outside Git and any browser/service request.

On `PASS`, read `registryAddress` from `bootstrap.json` and configure the demo's
`VITE_MIDNAMES_REGISTRY_ADDRESS` with it, together with
`VITE_MIDNAMES_REGISTRY_PROFILE=standalone-0.35`,
`VITE_MIDNAMES_CLAIM_PROTOCOL_VERSION=2001100` for this observed Ledger 9
generation (the isolated fixture pins the same protocol on a separate chain),
`VITE_MIDNAMES_NAMESPACE=night`, `VITE_MIDNAMES_NETWORK_ID=undeployed`, and
`VITE_MIDNAMES_INDEXER_URL` / `VITE_MIDNAMES_INDEXER_WS_URL` matching the
bootstrap pair. The deployed root is a transitional
`.night` registry with a local one-unit NIGHT price policy. It does not issue
public `passport.night` names or implement MIP-0007 delegated routing. A name
still needs its separate owner-proved claim after the ACC exists.

### Claim one name on the shared Ledger 9 registry

`qualify-shared-claim.mjs` is a bounded operator fixture for an **existing**
activated ACC and registry on the designated shared chain. It never deploys an
ACC or registry. It requires the free stable native sponsor lease, a clean
signed source, the pinned registry and reference artifacts, 15 GiB free,
and a fresh private receipt directory. The owner process creates or reopens a
32-byte naming secret in an operator-owned mode-0700 directory; only that
process reads it. The sponsor receives the proved transaction and public
commitment, not the secret. Preserve the same secret file with the name for
future target updates and recovery; losing it can make this name unrecoverable.

First attach with `nix develop -c bash scripts/midnight-attach.sh` and verify
the intended ACC and registry addresses from their original receipts. The
shared prover has not been qualified for the pinned Compact 0.35 registry
claim proof. Start only the separate, no-volume compatibility prover on port
16320 (`PASSPORT_COMPAT_PROVER_PORT=16320`) using
the [localnet recipe](../../infra/localnet/README.md#isolated-prover-for-the-pinned-compact-035-acc).
Use a new Compose project name and stop only that project afterward. Then run
from the SDK root with a new output name and a private naming-secret path:

```sh
PASSPORT_MIDNAMES_SHARED_CLAIM=1 PASSPORT_MIDNAMES_APPROVED_NAME=alice.night \
PASSPORT_RC_LOCALNET=1 MIDNIGHT_NETWORK=local MN_NETWORK_ID=undeployed \
MN_NODE_URL=http://127.0.0.1:9944 \
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
MN_INDEXER_WS_URL=ws://127.0.0.1:8088/api/v4/graphql/ws \
MN_PROOF_SERVER_URL=http://127.0.0.1:16320 \
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  --experimental-import-meta-resolve \
  "$PWD/examples/midnames-local/qualify-shared-claim.mjs" \
  "$PWD/review/midnames-shared-claim-my-run" \
  /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract \
  "$REGISTRY_CONTRACT_ADDRESS" "$ACC_CONTRACT_ADDRESS" alice \
  /absolute/private/name-alice.private.bin
```

The fixture checks the exact deployed ACC and 13 registry verifier keys before
using the shared genesis wallet to fund a fresh, separately seeded sponsor.
The sponsor seed is saved privately with the run and must be preserved for
reconciliation. It keeps the original submitted transaction
bytes and IDs, verifies a distinct naming owner commitment and exact contract
target through both the Midnames adapter and the generated registry reader,
requires the original transaction's indexed `SUCCESS`, then releases the lease
only after wallet shutdown, finality and unchanged
inputs. It creates two local funding transactions to give that sponsor NIGHT
and DUST before the name claim; their exact receipts remain in the run directory.
If the run fails after any send, preserve its lease, original bytes, naming
secret and all receipts. Reconcile that same chain and transaction before any
fresh claim. Never rerun the command as a blind repair.

For a failed run with a fenced original, use the read-only reconciliation first:

```sh
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  --experimental-import-meta-resolve \
  "$PWD/examples/midnames-local/reconcile-shared-claim.mjs" \
  "$PWD/review/midnames-shared-claim-my-run"
```

It requires the two exact funding transactions to have canonical finalized
`SUCCESS`, the claim's retained bytes and identifiers to match the journal,
both claim identifiers to be absent, and a canonical finalized block after the
claim intent expires. It never submits a transaction. After reviewing that
result, append `--release` to write a separate reconciliation receipt and
clear only the exact pinned native lease. The original failed receipt and
dispatch fence remain intact. An accepted or ambiguous original must retain
the lease for further investigation.

On the shared Ledger 9 stack, the first fresh-sponsor attempt reached the
node with exactly two DUST spends, then received `Custom error: 104`. Its
two funding transactions finalized successfully, but the exact claim was not
indexed after expiry. This is a rejected qualification, not evidence that
`alice.night` was issued. A local Ledger 9 replay of that transaction and the
root-assisted attempt isolated the cause: each `create_domain` transcript
claimed 1,364 deleted bytes, but executing against the indexed registry state
deleted 1,136. A declared credit of 1,137 bytes is rejected; 1,136 or less
passes the same replay. A fresh adjusted `create_domain` finalized successfully
for `gasfix.night`, but its following unadjusted `transfer_domain` was rejected
with error 104. That transfer declared 788 deleted bytes against 656 measured;
657 or more fails the same replay. The standalone owner fixtures rebuild both
one-call operations before proving with zero deletion credit, retaining their
programs, effects and value transfers. This supports the guaranteed transcript
used by root-assisted issuance and the fallible transcript used by a paid claim.
The partial issuance and exact rejected transfer remain preserved.

After exact partial reconciliation, a transfer-only recovery finalized
`gasfix.night` under its distinct owner and verified its ACC target. A fresh
paid claim at signed `3c9f998` finalized `paidfix.night` with a separately
seeded sponsor funded from the shared local genesis wallet. Its indexed claim
and generated registry reader agreed on the owner commitment and activated ACC
target; its receipt is **PASS**, with the wallet stopped, inputs unchanged and
native lease released. The first funded `paidfix.night` attempt had stopped
before proof because the adjustment initially assumed a guaranteed transcript;
read-only reconciliation verified both funding transactions and no submitted
claim before releasing that attempt's lease. The successful run is a new,
independently funded claim, not a replay of the earlier attempt.

### Release Ledger 9 native claim retry

An isolated node 2.1.101, indexer 4.4.101, and prover 9.0.2 run at signed
`3dda8ec` passed the complete failed-claim retry fixture using the unchanged
Compact 0.35 ACC and registry artifacts. Its first sponsored transaction
finalized `PARTIAL_SUCCESS`: the DUST fee succeeded and the registration
claim failed. The sponsor archived that exact original after canonical finality
and an absent-name check. Headless Chromium released the browser record after
a reload. A new quote, owner proof, and sponsor dispatch then finalized
`SUCCESS` to the same ACC and the registry reader confirmed the binding.
Both originals were dispatched once. The private receipt is
`review/midnames-claim-retry-20261120-ledger102`; its supervisor stopped the
three exact owned containers, preserved volumes, and released the native lease.
The [redacted summary](evidence/release-ledger9-claim-retry-20261120.json)
records the image pins, transaction IDs, outcome, and remaining limits.

A later isolated release-stack run at signed `b58668e8` repeated the exact
indexed failure and browser release, then sent the fresh prepared claim from
the reference app through the same-origin sponsor HTTP fence. Headless
Chromium reviewed the saved quote, made one submission request, lost the
sponsor's 202 response, reopened with the same virtual credential, and
confirmed the original. The retry indexed `SUCCESS` to the same ACC; each
original was dispatched once. Its [redacted browser retry receipt](evidence/release-ledger9-browser-retry-20261120.json)
records the separate transaction identifiers, browser checks, and exact-owned
cleanup. The new quote, owner proof, and sponsor balance remained host-driven;
the failed-original release and fresh send used separate browser profiles.

The release node rejected an earlier activation with error 104 when the
reference client used Ledger 9 `1.0.0-rc.5`. A full Midnight.js 5.0.1 client
cannot load this contract's Compact runtime 0.20 artifacts. The passing run
kept the artifact-compatible Midnight.js and Compact.js versions while
pinning every reference-client `@midnightntwrk/ledger-v9` dependency to
`1.0.2`. This isolates a working local configuration; it does not establish
the exact internal cause of either earlier gas rejection or online
compatibility. Prepare an **idle** exported reference tree inside the Nix
shell before a release-stack run:

```sh
nix develop -c node experiments/acc-0.35/prepare-ledger9-client.mjs \
  /absolute/path/to/compiled/contract
```

The command verifies the pinned ACC manifest, updates only that generated
tree's client package and lockfile, installs its dependencies, and refuses
mixed Ledger 9 versions. The shared-stack demo launcher invokes it for its
selected contract tree; an isolated native fixture must receive a separately
prepared tree. Do not use this pin as a substitute for the separate Compact
0.36 migration gate in [#363](https://github.com/input-output-hk/midnight-passport-sdk/issues/363).

### Compact 0.36 registry compatibility probe

A [read-only compatibility receipt](evidence/compact036-readonly-20261119.json)
records a rebuild of the exact pinned Midnames source with only its language
pragma changed from 0.22 to 0.28. Compact 0.36.0 generated runtime 0.21.0 code
and all 13 ZKIR circuits. Regenerating all 13 key pairs produced byte-identical
ZKIR, prover keys and verifier keys to the pinned Compact 0.35 standalone
manifest. The `create_domain` and `transfer_domain` circuits measured
`k=15`/20,954 rows and `k=14`/8,288 rows, respectively. A synthetic Ledger 9
transcript replay accepted both operations, and the 0.36 generated reader
decoded the existing `paidfix.night` contract target from the deployed registry
at node-finalized block 20,862.

This establishes compiler output and read compatibility for this exact source;
it does not qualify 0.36 proof generation, the transaction composer, fee
calculation, or a submitted write. The live 0.35 registry and ACC were not
changed. Keep the current deletion-credit guard for all deployed fixture calls
until an exact original 0.36 transaction passes its own native gate. Key-byte
equality alone is not authorization to change the live profile.

The later [0.36.1 native claim and owner-control receipt](evidence/compact0361-native-name-control-20261123.json)
passes that write gate on an **isolated retained Ledger 9 chain**. The exact
pinned registry source was recompiled with the 0.28 language pragma and its 13
ZKIR and 26 key hashes matched the deployed 0.35 roster. With one physical
Compact runtime 0.21 and Ledger v9 1.0.0 instance for Midnight.js 5.0.0, the
release prover produced an owner proof. A distinct pinned Ledger v9 1.0.2
wallet funded and balanced the sponsor through serialized transaction bytes.
The prepared paid `create_domain` used the existing deletion-credit guard,
passed the two-DUST admission, and its exact original finalized `SUCCESS` in
canonical block 182. The name resolved to the activated ACC. The first naming
owner then proved and sent `transfer_domain`; its original finalized `SUCCESS`
in canonical block 248, changed the owner commitment, and preserved the ACC
target. The private original bytes, witnesses, seeds, failed attempts and
owned chain volumes were retained; all three owned containers stopped and the
native lease was released. This does not authorize replacing deployed verifiers
or silently relabeling the ordinary demo's `standalone-0.35` profile.

The first private claim probe reported an unknown outcome after submission
because its finality call expected protocol `2001000`; this isolated chain's
Indexer API v4 returned `2001100`. Reconciliation compared the indexed raw
bytes, identifiers and status to the preserved original and checked both
original block hashes against the node before the owner transfer. The demo's
configured claim path already supplies `2001100`. For another chain, pin the
observed block protocol and reconcile the same original before any retry.
That earlier receipt alone does not qualify a combined Passport page-to-chain
claim with 0.36.1, an online registry/provider, or a physical passkey. A later
[connected page receipt](evidence/compact0361-page-claim-20261123.json)
qualifies a bounded isolated page claim with a previously activated ACC and a
virtual credential.

The optional `standalone-0.36.1` reader profile admits only local `undeployed`
registry reads with the same pinned verifier roster. A separate read-only
check of the retained isolated chain found both original transactions in
canonical blocks and the transferred name still targeting the same ACC. Since
the two compiler builds have identical verifier keys, the host must keep its
deployment manifest and exact registry address to identify the 0.36.1 build.
The demo launcher continues to select `standalone-0.35`. An explicitly
isolated reference page can prepare and dispatch a 0.36.1 claim under its
pinned registry, account and prover gates. Named NIGHT sending remains
disabled for this profile.

For an operator-controlled local registry, a separate root-assisted fixture
can issue the name without a paid claim. It proves `create_domain` under the
root owner's existing witness, then proves `transfer_domain` to a distinct
naming witness. The sponsor pays DUST, but the registry receives no name
purchase payment. Keep the root and name witnesses as separate private
32-byte files and use a previously funded sponsor seed. This is an explicit
administrator issuance path, not proof that paid self-registration works.
Bootstrap stores the root witness as a private 64-character hex file. Convert
it once to the raw format expected by the owner child, in a private directory:

```sh
umask 077
ROOT_HEX=/absolute/path/to/bootstrap/root-secret.private.hex \
ROOT_BIN=/absolute/private/root-secret.private.bin \
nix develop -c python3 - <<'PY'
import os
import pathlib
import stat

source = pathlib.Path(os.environ['ROOT_HEX'])
target = pathlib.Path(os.environ['ROOT_BIN'])
parent = target.parent.stat()
existing = source.lstat()
assert stat.S_ISDIR(parent.st_mode) and parent.st_mode & 0o077 == 0
assert stat.S_ISREG(existing.st_mode) and existing.st_mode & 0o077 == 0
assert existing.st_uid == os.getuid() and parent.st_uid == os.getuid()
raw = bytes.fromhex(source.read_text().strip())
assert len(raw) == 32
fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
try:
    assert os.write(fd, raw) == 32
    os.fsync(fd)
finally:
    os.close(fd)
PY
```

```sh
PASSPORT_MIDNAMES_ADMIN_ISSUE=1 \
PASSPORT_MIDNAMES_APPROVED_NAME=alice.night \
PASSPORT_RC_LOCALNET=1 MIDNIGHT_NETWORK=local MN_NETWORK_ID=undeployed \
MN_NODE_URL=http://127.0.0.1:9944 \
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
MN_INDEXER_WS_URL=ws://127.0.0.1:8088/api/v4/graphql/ws \
MN_PROOF_SERVER_URL=http://127.0.0.1:16320 \
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  --experimental-import-meta-resolve \
  "$PWD/examples/midnames-local/qualify-admin-issued-name.mjs" \
  "$PWD/review/midnames-admin-name-my-run" \
  /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract \
  "$REGISTRY_CONTRACT_ADDRESS" "$ACC_CONTRACT_ADDRESS" alice \
  /absolute/private/root-secret.private.bin \
  /absolute/private/name-alice.private.bin \
  /absolute/private/sponsor-seed.private.hex
```

The fixture refuses a name already present, checks the deployed registry and
ACC, requires two DUST spends in each original transaction, and waits for
indexed `SUCCESS` in a canonical finalized block before the next operation.
If a submission is uncertain, it retains the native lease and original
transaction bytes. Do not rerun blindly or describe a partially issued name
as owner-held.

The first shared-chain root-assisted attempt was also rejected with error 104
at `create_domain`, before any transfer. Its source receipt is **FAIL** and
must not be counted as issuance. For this exact failure, run
`reconcile-admin-name.mjs /absolute/path/to/failed-run` in the pinned Nix
shell. It checks the original bytes and identifiers, both absent indexer
records, a canonical finalized block after expiry, and the still-absent name.
Only after reviewing those checks may the operator append `--release` to
clear that run's exact pinned lease. The command never submits a transaction.

The later `gasfix.night` run finalized `create_domain` but its original
`transfer_domain` was rejected. The same reconciliation command recognizes a
two-transaction partial receipt: it verifies the first transaction's canonical
`SUCCESS`, the second transaction's original bytes and absence after finalized
expiry, and the name still held by the registry root. Only then may `--release`
free that exact lease. Preserve both transaction files and the original root,
name and sponsor secrets. To finish this **same name** after reconciliation,
rerun the command above with a fresh output directory, the same label and
secret paths, `PASSPORT_MIDNAMES_RECOVER_TRANSFER=1`, and the original run
directory as the last argument. The recovery preflight requires the released
partial reconciliation and the exact root-held name; it submits only a new
`transfer_domain`, never another `create_domain` or the rejected transfer.

Only a fixture with a final **PASS** establishes its scoped local name and ACC
binding. The completed admin recovery and fresh paid claim qualify those two
local fixture paths. They do not exercise the full browser onboarding ceremony,
passkey-based naming recovery, public `passport.night` issuance or online
sponsor funding. Keep #316's remaining P2/P5/P8 conformance gates open until
those paths are qualified.

The standalone fixture has the upstream transitional registry administration
semantics. A name claim needs an owner-controlled proof witness. Use synthetic
wallets for this qualification and preserve all original transaction references
when a submission has an uncertain result.

For #334, `midnames-claim-partial-probe-<fresh-name>` selects an isolated
policy-race mode. It prepares and fences one sponsored claim, then has the
registry owner disable registration after sponsor admission but before that
original is submitted. The run passes only if the live indexer reports
`PARTIAL_SUCCESS` for the exact original transaction, its segments prove that
only the registration claim failed while the DUST fee succeeded, the name
remains absent, and the SDK classifies that exact claim segment as failed.
A node rejection, missing finality, different partial result or successful claim
is not a pass. The mode preserves its original bytes, identifiers and chain
volumes; it does not release the browser journal or submit a replacement claim.

`midnames-claim-retry-<fresh-name>` extends this isolated lane. After the
owner proof, it creates a separate sponsor journal with the exact prepared
bytes, reviewed quote, owner commitment and balance intent. That journal fences
the one original before dispatch. After the indexed failure, the sponsor
checks its raw transaction, identifiers, claim and fee segments, canonical
finalized block, free name and activated ACC twice. It archives its whole
private journal with the fee outcome before offering a distinct new quote.
A fresh persistent Chromium profile opens the reference app,
retains the original receipt, checks the live indexed segment result and registry,
and explicitly releases it. After a browser restart, the fixture checks that the
same original is archived with `CLAIM_SEGMENT_FAILURE` and no active claim remains.
Only then does the host restore the root's registration policy. A separate
headless browser profile opens the actual Passport name form with an already
activated ACC, obtains a fresh sponsor quote, uses a virtual PRF credential to
prove and prepare the new claim, reviews the displayed terms, and sends that
original once through the sponsor HTTP fence. After the deliberately lost
response, the same persistent browser profile reopens and checks the original.
The host then checks indexed success and the live binding. Its private
`indexed-claim-retry.json` retains both public receipts, the browser release
receipt and dispatch counts; `native-sponsor-failure-archive.json` records the
separate sponsor retirement. Signed source `46add31e` passed this complete
isolated Ledger 9 lane on 2026-11-20. The [redacted page-owned receipt](evidence/release-ledger9-page-claim-retry-20261120.json)
records one quote, proof, preparation and dispatch; the first original's indexed
claim failure, browser release and sponsor archive; the new original's indexed
success and recovery after a lost response. The browser in this isolated lane
still uses its direct live-indexer recovery port. Its ACC login connector is a
fixture for an already activated account, and the two attempts use separate
browser profiles. This does not qualify the full demo's combined ACC create/open
ceremony, one profile across both attempts, a real passkey provider or an online
registry.

Signed source `e3ec3608` passed a fresh isolated Ledger 9 run in which the
Passport page imported the exact indexed failed original into its
virtual-credential profile, used the original sponsor's archived journal to
release it, and retained the failed receipt after reload. The same profile
then obtained one quote, proved, prepared and dispatched a distinct retry once,
lost the sponsor response, and recovered indexed `SUCCESS` and the live binding
to the same ACC. The [redacted same-profile receipt](evidence/release-ledger9-page-same-profile-20261120.json)
records the two originals and exact-owned cleanup. The first original was still
prepared outside the page, and the ACC login connector supplied an already
activated account. This qualifies local release-to-retry continuity, not
same-profile preparation of both originals, combined ACC creation, a real
passkey provider, an online registry or a released package.

Signed source `4a6c7642` passed the stronger fresh isolated Ledger 9 lane:
the Passport page itself obtained both sponsor quotes, proved and prepared both
originals with one persistent virtual naming credential, and dispatched each
exact original once. Its first HTTP send outcome was unknown, but the saved
transaction finalized with only the claim segment failed. The sponsor archived
that exact fee-only failure before the page released it; the page kept the
failed receipt across reload. A fresh reviewed retry then finalized with
`SUCCESS`, and the same page profile recovered its live binding to the same
activated ACC after a deliberately lost sponsor response. The
[redacted two-original receipt](evidence/release-ledger9-page-two-originals-20261120.json)
records both transaction identifiers, canonical finality, page request counts
and exact-owned cleanup. The ACC login connector still supplies an already
activated test account, and the naming credential is virtual. This does not
qualify combined ACC create/open and claim, a real passkey provider, online
registry agreement, `passport.night`, or Compact 0.36.

## Run the shielded deposit by name

Use a clean, GPG-signed SDK checkout with workspace dependencies installed and
built, the Compact 0.35.0 reference ACC worktree and its verified cached keys.
Use the pinned Nix shell, at least 15 GiB of free space, Docker with at least
24 GiB of memory, and free native qualification ports. See the
[qualification runbook](../../docs/agent-runbook.md#qualification-selection).

From the SDK root, after preparing the registry above, run:

```sh
nix develop -c env -u LD_DYLD_PATH PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs midnames-deposit-example \
  /absolute/path/to/prepared-registry \
  "$PWD/experiments/acc-0.35/work/acc-6458ed5/contract"
```

Choose a new output name for each run. If Docker's default address pools are
full, supply an unused private `10.x.x.x/24` to `/29` subnet as the final
argument. The runner creates and stops its own isolated stack and preserves its
volumes and evidence under `review/<output-name>/`. Resolve an uncertain
submission from its recorded original identifiers before taking another action.

The fixture activates an ACC and registers `alice.night` through the isolated
registry. After setup stops its wallet, a separate sender process reopens the
same synthetic genesis wallet. That process receives the registry address and
name. The recipient's ACC signing and viewing keys stay in the owner fixture. It mints a synthetic shielded token and displays the full resolved
destination, asset and amount before fixture approval. After proving and
balancing, it reads the current ACC encryption key and resolves the name again
before dispatch. The owner process decrypts the resulting inbox entry and
matches the coin to the original transaction's on-chain commitment and current
holdings. See [named shielded deposits](../../docs/site/names.md#deposit-a-shielded-asset-by-name).

To display the payment and the independently verified owner result:

```sh
jq '{review, txHash, inboxIndex, dispatches}' review/midnames-deposit-example/sender/sender.json
jq '{ownerOpenedReceipt, originalOutputMatched, verifiedHeld, commitment}' review/midnames-deposit-example/worker.json
```

### Review the named deposit in the sender browser

Use a fresh output name beginning with `midnames-deposit-browser-` to open a
sender-owned loopback review page before the deposit is prepared or proved:

```sh
nix develop -c env -u LD_DYLD_PATH PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-deposit-browser-my-run /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract
```

Pass an unused private subnet as the final argument when Docker's default
address pools are full.

The default qualification mode launches headless Chromium and clicks **Approve
deposit** after capturing the displayed name, network, registry, provider,
namespace, full resolved ACC, `deposit_shielded` operation, synthetic asset
color and smallest-unit amount. Set `PASSPORT_MIDNAMES_BROWSER_MANUAL=1` for a
visible browser and a human decision. The local sender checks its prepared and
dispatch counters are still zero before and after review, then rechecks the
name and ACC key before one dispatch. Decline, closing the page or waiting two
minutes refuses the named payment. Setup and token-mint transactions may have
already completed; keep that run's receipt and choose a fresh name for another
run. The browser receives no recipient signing key, viewing key or passkey.

The automated native run on signed source `b87ed6c` passed on isolated
`undeployed`: one sender dispatch finalized and the owner matched the original
output to a decrypted, still-held coin. The screenshot and redacted receipts
are in `review/midnames-deposit-browser-20261116a/`. The runner verified
unchanged inputs, stopped its three exact owned containers, retained their
volumes and released the lease. Automated clicking demonstrates page rendering
and operation order; it does not establish human approval, an online provider,
public `passport.night`, or MIP-0007 delegated routing.

### Deposit to an existing named ACC on shared Ledger 9

`qualify-shared-deposit.mjs` uses an already activated ACC and an already claimed
local `.night` name on the designated shared chain. It does not deploy either
contract. Its separate sender process opens the public local genesis wallet,
mints 10 smallest units of a new synthetic shielded asset, shows the resolved
ACC and payment in a localhost browser review, then calls `deposit_shielded`.
It retains the original transaction bytes and IDs before its one dispatch.
The recipient's passkey, viewing key and naming secret stay outside the sender.

First attach with `nix develop -c bash scripts/midnight-attach.sh`. Confirm the
name, registry and ACC from their original receipts, keep the shared sponsor
wallet unused by another session, and start only the
[digest-pinned compatibility prover](../../infra/localnet/README.md#isolated-prover-for-the-pinned-compact-035-acc)
on port 16320 with a fresh project name. The fixture requires a clean signed
source, a free native lease, 15 GiB of disk space, the pinned prepared registry
and ACC artifacts, and API v4 indexer endpoints. For example, from this SDK
checkout, set `REGISTRY_CONTRACT_ADDRESS` and `ACC_CONTRACT_ADDRESS` to the
64-hex values in **your** shared-chain receipts and use their prepared paths:

```sh
export PASSPORT_COMPAT_PROVER_PROJECT=midnight-passport-compat-deposit-my-run
export PASSPORT_COMPAT_PROVER_PORT=16320
nix develop -c docker compose -p "$PASSPORT_COMPAT_PROVER_PROJECT" \
  -f infra/localnet/docker-compose.compat-prover.yml up -d --no-build --pull never proof-server

PASSPORT_MIDNAMES_SHARED_DEPOSIT=1 PASSPORT_MIDNAMES_APPROVED_NAME=alice.night \
PASSPORT_RC_LOCALNET=1 MIDNIGHT_NETWORK=local MN_NETWORK_ID=undeployed \
MN_NODE_URL=http://127.0.0.1:9944 \
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
MN_INDEXER_WS_URL=ws://127.0.0.1:8088/api/v4/graphql/ws \
MN_PROOF_SERVER_URL=http://127.0.0.1:16320 \
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  --experimental-import-meta-resolve \
  "$PWD/examples/midnames-local/qualify-shared-deposit.mjs" \
  "$PWD/review/midnames-shared-deposit-my-run" \
  /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract \
  "$REGISTRY_CONTRACT_ADDRESS" "$ACC_CONTRACT_ADDRESS" alice.night
```

A `SENDER_PASS` receipt proves the one original sender transaction finalized,
the name stayed bound, inputs were unchanged, the sender wallet stopped and the
native lease was released. It is not yet an owner receipt. Reopen the **same**
ACC with its saved passkey profile in the reference demo, choose **Passport
account → Balances → Read shielded holdings**, and match the displayed inbox
index, full asset color and amount to `sender/sender.json`. Only the owner can
open that sealed inbox; keep the browser profile and private screenshot outside
Git. The [redacted shared-chain result](evidence/shared-ledger9-paidfix-deposit-20261118.json)
records a finalized `paidfix.night` send and the matching mock-passkey owner
holding on one local chain. It does not qualify a human approval, real
authenticator, online provider, or public `passport.night` name.

If a run fails, preserve its receipt and any prepared
`sender/deposit.private.bin`; do not submit a replacement while the native
lease is retained. Run `reconcile-shared-deposit.mjs` with that run's absolute
receipt directory, first without and then, only for a confirmed
`RECONCILED_PREPROOF`, `RECONCILED_REJECTED` or `RECONCILED_LANDED` outcome,
with `--release`. The preproof lane requires no prepared original and a stopped
sender. A prepared original needs a later canonical finalized block after its
**latest** intent TTL before it can be called rejected. The landed lane checks
the exact saved bytes, every original identifier, success and canonical block.
All lanes recheck the name, ACC, unchanged inputs and owned cleanup; an
ambiguous original or incomplete cleanup remains fenced. Stop only your
compatibility prover
project, without `-v`:

```sh
nix develop -c docker compose -p "$PASSPORT_COMPAT_PROVER_PROJECT" \
  -f infra/localnet/docker-compose.compat-prover.yml down
```

Do not stop the shared project.

## Run the named ACC-to-ACC NIGHT payment

Use the same command with a fresh output name beginning with
`midnames-night-send-`. This mode deploys a second ACC. The `alice.night`
record has a different profile default so the run can verify operation-specific
contract routing. The fixture starts the source ACC with 10 smallest NIGHT
units and requests a payment of 4 to the named account.

For the retained Compact 0.35 binding on Ledger 9, the fixture rebuilds each
single-call `deposit_unshielded` transaction with the deleted-byte credit
measured against the exact indexed state and cost model used to prepare that
call. The generated transcript can claim more credit than execution earns;
dropping all credit instead exhausts this call's gas budget. The helper refuses
another operation or unsupported partition and proves and balances the rebuilt
transaction before submission. This adjustment does not alter the deployed
verifier key or qualify a different Compact build.

The synthetic owner approves a JubJub withdrawal to the controlled wallet and
the recipient's separate `deposit_unshielded` call in one review. The fixture
interrupts the flow after withdrawal finality. It reopens the durable intent
and checks that the deposit consumes the exact original wallet output. A final
read of the same intent must leave both dispatch counts at one. The journal
and proof/node receipts are under `review/<output-name>/night-send/` and
`worker.json`.

For a saved NIGHT deposit original, the read-only status diagnostic accepts a
private JSON file containing its exact `hash` and `identifiers`, plus the
originally reviewed recipient ACC address in `REVIEWED_ACC_ADDRESS`. Select matching local Ledger 9 node
and **Indexer API v4** endpoints; write each observation to a fresh private
path. It decodes the indexed transaction, checks one deposit action, one NIGHT
input, and no extra outputs or effects, then verifies its reported block against
the node's canonical finalized chain:

```sh
cd apps/passport-dapp
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
MN_NODE_URL=http://127.0.0.1:9944 \
nix develop -c node --import tsx \
  ../../examples/midnames-local/observe-night-deposit.mjs \
  /private/deposit-original.json "$REVIEWED_ACC_ADDRESS" /private/new-observation.json
```

The shape check does not bind that input to the saved, controlled withdrawal
output. This status receipt alone cannot authorize bridge release, repair or
retry; compare the private original output and the dispatch journal separately.
`UNRESOLVED` means no exact node-finalized indexed result was observed; it is
**not** proof that submission did not happen or permission to release and retry
the bridge output. `PARTIAL_SUCCESS` records indexed segment results when present
and marks them unavailable otherwise; it does not authorize the failed-deposit
repair path. A diagnostic `SUCCESS` or `FAILURE` is tied only to this original
and the selected local chain. Keep transaction bytes, wallet keys and proof
witnesses outside the public receipt.

For a **diagnostic only** stale-state probe, use the isolated candidate command
below with a fresh output name beginning `midnames-night-candidate-stale-`.
It prepares the original recipient deposit, verifies a separate competing
deposit has no overlapping NIGHT input or DUST nullifier, finalizes that
competing ACC state change, and attempts the original once. The result is
`OBSERVED`, never a repair qualification pass. The private
`night-send/stale-deposit-observation.json` records its exact original IDs,
competing finalized block, submission response and final node/indexer status.
Before sending the competitor, the fixture durably saves
`night-send/stale-competing-attempt.json` and its private raw transaction; retain
those originals if its submission response is lost.
An unresolved original remains fenced in its preserved private journal and
wallet state; do not infer terminal rejection from the timeout or submit error.
This lane never releases the output or prepares a replacement.

The [2026-12-07 isolated candidate receipt](evidence/candidate-stale-night-deposit-20261207.json)
records a finalized competing deposit with disjoint inputs and an exact
original submission that returned an error. No finalized result for that
original appeared in the bounded node/indexer observation, so its status is
`UNRESOLVED`. Its private original, bridge output and isolated chain volumes
remain preserved. This demonstrates the safe observation boundary; it does
not qualify a failed-deposit replacement or recovery from a finalized failure.
The [redacted transcript-classification receipt](evidence/candidate-guaranteed-night-deposit-20261207.json)
records read-only decoding of that saved original: `deposit_unshielded` is in a
**guaranteed** transcript, not a fallible one. The competing state change
therefore did not exercise a failed fallible deposit segment. The observed
pre-inclusion submission error is consistent with the [upstream node report
on guaranteed-state conflicts](https://github.com/midnightntwrk/midnight-node/issues/2056),
but it does not prove which node rejection path this original took. Do not
relabel it as a finalized `FAILURE` or `PARTIAL_SUCCESS`; the original remains
fenced. A safe terminal path for a state-invalid guaranteed original needs
separate node/indexer and expiry qualification before any bridge release.
[Issue #401](https://github.com/input-output-hk/midnight-passport-sdk/issues/401)
tracks this distinct guaranteed-original recovery.

The source-only `scanGuaranteedNightDeposit` diagnostic checks a saved raw
guaranteed deposit against a caller's **pre-submit** canonical block anchor,
every node-canonical block body through a finalized block after the latest
intent TTL, and Indexer API v4 rows for every original identifier. It is bounded
to 4,096 blocks and two minutes, refuses missing or inconsistent evidence, and
never releases a wallet reservation. `ABSENT_AFTER_TTL` describes only this
exact original on this local chain. The caller must independently retain the
pre-submit anchor and prove the saved wallet output and host dispatch fence;
this diagnostic alone does not permit a new deposit, retry, or bridge release.
For operator-only read-only use, retain a private binary of the **original**
transaction, a private JSON file with its `hash` and ordered `identifiers`, and
a private JSON pre-submit anchor `{ "height": 123, "hash": "<64 lowercase hex>" }`
captured before that original could be sent. Choose a finalized `throughHeight`
after its latest intent TTL, on the same chain, within 4,096 blocks of the
anchor. The command writes a fresh private receipt; it does not dispatch:

```sh
cd apps/passport-dapp
MN_NODE_URL=http://127.0.0.1:9944 \
MN_INDEXER_URL=http://127.0.0.1:8088/api/v4/graphql \
nix develop -c node --import tsx \
  ../../examples/midnames-local/scan-terminal-night-deposit.mjs \
  /private/original.bin /private/identity.json "$REVIEWED_ACC_ADDRESS" \
  /private/pre-submit-anchor.json 456 /private/new-terminal-receipt.json
```

The original, identity and anchor files must be mode 0600 in a private
directory. The receipt is mode 0600 and refuses overwrite. A missing
pre-submit anchor cannot be reconstructed by choosing an earlier block after
the fact; preserve the original as unresolved. This command supplies one
evidence component for #401, not an automatic recovery operation.

For a **fresh isolated native terminal-recovery qualification**, use the same
candidate ACC assets and prepared registry as the stale-state probe, but choose
an unused output name beginning `midnames-night-candidate-stale-terminal-`:

```sh
PASSPORT_MIDNAMES_CANDIDATE_ASSETS=/absolute/path/to/pinned-candidate-assets \
  nix develop -c env -u LD_DYLD_PATH PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-night-candidate-stale-terminal-my-run \
  /absolute/path/to/prepared-registry /absolute/path/to/acc-reference/contract
```

This lane uses a new isolated chain and a synthetic owner. It saves a
pre-submit anchor and the first exact original, finalizes a competing ACC
state change with disjoint inputs, and submits the original once. An unresolved
submit response alone does not permit repair. The lane waits past the
original's TTL, scans every node-canonical block and each Indexer API v4
original identifier through a finalized bound, and requires exact
`ABSENT_AFTER_TTL`. It then checks the saved withdrawal output, unchanged name
target and ACC support, records a synthetic review, releases only the
terminally absent local wallet reservation, and prepares a distinct deposit.
A second scan at the same finalized bound and a fresh name read precede its
single dispatch. `PASS` requires canonical replacement finality, source and
target balances 6/5, one withdrawal and two deposit submissions, one owner
signature, unchanged inputs and complete exact-resource cleanup. Preserve the
private originals, receipts and isolated volumes on any failure; use a fresh
output name and never resend a saved original. This qualifies the isolated
chain mechanism only. It does not qualify browser host-to-worker recovery,
physical passkeys, public providers or release readiness.

If the withdrawal finalized and the deposit has no dispatch fence, continuing
the original intent can prepare its deposit. After either dispatch fence, check
the original identifiers. A failed or uncertain original deposit stays fenced
for operator reconciliation. If the name changes after withdrawal, the flow
keeps the funds in the controlled wallet and refuses to redirect them.

### Review the two-leg NIGHT payment in the owner browser

Use a fresh `midnames-night-browser-` output name to show one combined owner
review before the withdrawal signature:

```sh
nix develop -c env -u LD_DYLD_PATH PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-night-browser-my-run /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract
```

Pass an unused private subnet as the final argument if Docker's default pools
are full. The default mode uses headless Chromium to capture the exact name,
network, registry/provider, source and recipient ACCs, controlled bridge
wallet, amount in smallest NIGHT units and both contract operations, then
clicks **Approve both operations**. Set `PASSPORT_MIDNAMES_BROWSER_MANUAL=1`
to show the browser for a human-run local demonstration. A manual Decline
refuses the payment; page close and a two-minute timeout fail the run without
an owner signature or payment dispatch. Setup funding transactions may already
have completed. Preserve that failed run and use a fresh output name for
another attempt.

For an automated negative run, use a fresh output name beginning with
`midnames-night-browser-decline-` and the same command and pinned inputs. This
mode clicks **Decline** and passes only when Chromium records that decision,
the source and target ACC balances remain 10/0, and the owner signature,
payment-leg dispatch and durable payment journal counts remain zero. A timeout
or page close is an error, never evidence of an explicit decline.

For a name-change negative run, use a fresh output name beginning with
`midnames-night-browser-repoint-` and the same command and pinned inputs. The
browser approves the original `alice.night` target. Before the owner signs, the
fixture activates another ACC and changes the root-owned registry record to
that ACC on-chain. The run passes only if a fresh resolution sees the new
target, the durable intent still names the original target, neither payment
leg dispatches, no owner payment signature occurs, and the source, original
target and new target balances remain 10/0/0. The changed mapping refuses
that reviewed intent; start a fresh review for any new payment.

The signed `ec83ce9` native run `midnames-night-browser-20261116a` passed on
isolated `undeployed`. Its `night-send/browser-review.json` recorded zero owner
signatures and zero payment dispatches at review. After the automated click,
the existing durable intent withdrew once, paused at 6/0, reopened and
deposited the exact original bridge output once, ending at 6/4. It recorded
one owner signature and no replay broadcasts. The runner verified unchanged
inputs, stopped its three exact owned containers, retained volumes and
released the lease. This is a synthetic local owner and automated click; it
does not qualify passkey consent, a Passport demo send page, public
`passport.night`, online providers or MIP-0007 delegated routing.

The [22 November Ledger 9 comparison](evidence/ledger9-night-by-name-prover-comparison-20261122.json)
retested this route on a fresh release node and Indexer API v4. The release
prover `9.0.2` refused the Compact 0.35 JubJub withdrawal proof with HTTP 400
(`The constraint system is not satisfied`) before a withdrawal original was
created. A second isolated run at signed `880f14c8` held the release node,
indexer, reference client and contract artifacts fixed and selected the first
stable `9.0.0` prover. It reached the same withdrawal and received the same
HTTP 400 before an original was created. This places the observed
incompatibility at or before the first stable release; it does not establish
the cause. The [ledger release notes](https://github.com/midnightntwrk/midnight-ledger/blob/proof-server-9.0.0/.github/release-notes/ledger-9.1.0.0.md#breaking-changes-or-required-actions-for-developers)
describe changed proof and verifier-key material, but the effect on this
exact circuit needs separate verification. Selecting the pinned `9.0.0-rc.8`
prover on the same release node/indexer, signed `3ae84d13`,
completed the automated browser review, one finalized withdrawal, durable
restart, exact bridge-coin deposit, and indexed 10/0 → 6/0 → 6/4 ACC balances.
For this isolated comparison only, set `PASSPORT_MIDNAMES_DIAG_RC_PROVER=1` in
the inner `env` list of the native command above; the default remains the
`9.0.2` release prover. `PASSPORT_MIDNAMES_DIAG_PROVER=9.0.0` selects the
digest-pinned first stable prover and `9.0.1` selects the next stable candidate
for further isolated diagnosis; neither is a supported demo profile. The
shared-stack demo has a separate, already documented
[`PASSPORT_COMPAT_PROVER=1`](../../infra/localnet/README.md#isolated-prover-for-the-pinned-compact-035-acc)
option. The release prover still needs a compatible withdrawal proof before
this route can be claimed as release-stack qualified. The RC-prover PASS uses
a synthetic owner and automated click, not a real passkey-provider ceremony.

A separate [offline Compact 0.36 ACC probe](evidence/compact036-acc-withdrawal-key-probe-20261122.json)
copied the exact pinned source without editing it. All 52 generated ZKIR files
matched the 0.35 artifacts byte for byte. Recompiling the same JubJub
withdrawal ZKIR with the pinned 0.35 ZKIR tool reproduced the deployed key
pair; the 0.36 tool's newer ZKIR generator deterministically produced a
different prover and verifier key pair of the same format and lengths. The
`deposit_unshielded` control keys stayed byte-identical. This is a concrete
key-generation compatibility lead. A subsequent
[isolated stable-prover probe](evidence/stable-withdrawal-036-key-probe-20261122.json)
used the exact source-withdrawal witness, supplied the 0.36-generated
withdrawal key pair to release proof server `9.0.2`, and received nonempty
proof bytes. The diagnostic stopped at that response. The deployed ACC still
had its 0.35 verifier key; no full transaction was proved or submitted and
both ACC balances stayed 10/0. A second, signed
[same-witness control](evidence/stable-withdrawal-036-key-probe-20261122.json)
sent one exact serialized withdrawal preimage to that prover twice. The
deployed 0.35 key pair returned HTTP 400; changing only to the 0.36 pair
returned nonempty proof bytes. This isolates the key-material difference at
the prover request boundary. The retired 0.35 ACC cannot be repaired by
replacing local files.

The [complete offline key inventory](evidence/compact036-acc-key-inventory-20261122.json)
compared all 52 pinned ACC ZKIR circuits against keys regenerated with the
Compact 0.36 tool: 48 prover and 48 verifier pairs changed; four stayed
identical. A later [isolated hybrid diagnostic](evidence/stable-hybrid-night-send-20261122.json)
deployed an ordinary recipient ACC and a source ACC with only its JubJub
withdrawal verifier replaced by the 0.36-generated key. The source retained
the old runtime, ZKIR and other 51 verifier keys, so it is not a supported SDK
binding. With release proof server `9.0.2`, an automated browser review and
one owner signature preceded exactly one withdrawal and one deposit dispatch.
Both transactions finalized and indexed; ACC balances moved 10/0 → 6/0 →
6/4, consuming the exact withdrawal output with no replay broadcast. The
fresh parent confirmed unchanged inputs, three stopped owned containers,
retained volumes and a released lease. This proves a chain-valid two-leg
payment for this **diagnostic hybrid deployment**, not compatibility of an
already deployed 0.35 ACC. A separately versioned complete artifact/binding,
all matching keys, and its native and provider qualification remain required
for a supported release route. The browser owner was synthetic.

The diagnostic lane uses a fresh `midnames-night-browser-keyprobe-` output
name and `PASSPORT_MIDNAMES_DIAG_KEY_DIR` pointing to a private directory
containing only the regenerated `withdraw_unshielded_with_jubjub.prover` and
`.verifier`. The parent pins their published SHA-256 values before creating
resources and after cleanup. It runs the normal synthetic browser review and
compares both key pairs against the same proof preimage. It stops on the
alternate proof response, before balancing or dispatch. This lane
is a prover compatibility test, not an operator payment route.

The hybrid lane uses a fresh `midnames-night-browser-hybrid-` output name and
the same private `PASSPORT_MIDNAMES_DIAG_KEY_DIR`. It verifies the entire
deployed source verifier roster and refuses a mismatch before proof. It is
restricted to isolated diagnostic qualification; do not use its hybrid ACC as
an application or release binding.

A subsequent [full-roster diagnostic](evidence/stable-full-roster-night-send-20261122.json)
repeated the same reviewed two-leg payment after deploying a new source ACC
with **all 52** 0.36-generated verifier keys. The release `9.0.2` prover
finalized the withdrawal and recipient deposit, again moving 10/0 → 6/0 →
6/4 with one dispatch per leg and no replay. The runner checked every on-chain
verifier hash against the [complete inventory](evidence/compact036-acc-key-inventory-20261122.json)
and verified authority retirement. This removes the one-circuit hybrid from
the native diagnostic but does not create an SDK-supported binding: its
module/runtime/ZKIR remain the 0.35 build, key restoration and registry
versioning are still old, and the remaining ACC circuits have not been proved
under the alternate keys. [ADR 0020](../../docs/adr/0020-ledger9-acc-key-generation-binding.md)
sets the version-axis admission gate.

The full-roster lane uses a fresh `midnames-night-browser-full036-` output
name and a private `PASSPORT_MIDNAMES_DIAG_KEY_DIR` with exactly the 52
inventory-matched `.verifier` files and the pinned JubJub withdrawal
`.prover`. It refuses missing, extra, symlinked or mismatched files before
creating the isolated stack. Use it only for a fresh isolated diagnostic;
the existing retired ACC cannot accept this roster.

### Provisional candidate ACC native gate

The `midnames-acc-candidate-` lane uses the separately staged, complete
`acc-s3r1.1-zkir036` asset tree. It verifies every file against the derived
manifest before claiming the native lease, selects that same tree for the
compiled contract, verifier reads and transaction proving, then deploys and
activates a fresh JubJub ACC on an isolated Ledger 9 stack. It checks all 52
on-chain verifier assignments and retired maintenance authority. The parent
checks the physical inputs again, stops only its recorded containers and
releases its exact lease. It requires 50 GiB free and 24 GiB Docker memory.

```sh
PASSPORT_MIDNAMES_CANDIDATE_ASSETS=/absolute/path/to/verified-candidate-assets \
nix develop -c env -u LD_DYLD_PATH \
  PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-acc-candidate-fresh-run \
  - \
  /absolute/path/to/acc-reference/contract
```

Use a new output name for each attempt. The signed `830ebd7` run passed this
candidate deployment and activation gate with all 52 on-chain verifier hashes
and retired maintenance authority. The binding stays provisional: name
issuance, recipient resolution, NIGHT withdrawal/deposit, recovery, real
passkey consent and online provider acceptance need their own gates before the
SDK or demo admits it.

### Provisional candidate named NIGHT qualification

The `midnames-night-candidate-` lane reuses the frozen candidate ACC assets and
the separately verified standalone registry tree. It deploys two fresh candidate
ACCs and a registry on a fresh isolated chain, issues a root-owned `.night` name
to the recipient, checks the complete verifier roster on both accounts, then
exercises the named NIGHT withdrawal and ACC deposit with a retained two-leg
journal. Its explicit local qualification reader does not enable provisional
bindings in the ordinary Passport demo or online profiles.

```sh
PASSPORT_MIDNAMES_CANDIDATE_ASSETS=/absolute/path/to/verified-candidate-assets \
nix develop -c env -u LD_DYLD_PATH \
  PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-night-candidate-fresh-run \
  /absolute/path/to/prepared-standalone-registry \
  /absolute/path/to/acc-reference/contract \
  10.254.84.0/28
```

Choose a fresh output name and an unused subnet; inspect Docker networks first.
The command refuses less than 50 GiB free disk. The signed `c211cd9` isolated
[run](evidence/candidate-acc-named-night-send-20261122.json) passed with two
candidate ACCs, one root-owned `.night` name, one finalized withdrawal and one
recipient ACC deposit. The retained intent recovered between legs, with 10/0
→ 6/0 → 6/4 balances and no replay. This establishes only the isolated local
candidate route. User-owned paid registration, browser consent, recovery and
online admission remain separate gates for that named payment run. A separate
[candidate paid-claim run](evidence/candidate-acc-page-paid-claim-retry-20261122.json)
now qualifies one local page-owned registration and failure retry.

At signed `dfae8062`, a fresh isolated
[adapter run](evidence/candidate-acc-adapter-named-night-send-20261122.json)
repeated the two-leg payment with the exported `proveUnboundNightDeposit` path
for the recipient. The wallet balanced its proof against the exact finalized
bridge output. One withdrawal and one deposit finalized, the journal replayed
neither, and the source/target balances again moved 10/0 → 6/0 → 6/4. The
first attempt at `32978e76` failed at fixture pre-proof decoding after the
withdrawal; its original and failed receipt remain retained. The passing run
used a fresh chain and closed its exact owned resources. This does not yet
qualify `createConnectedNightSend`, browser passkey consent, IndexedDB payment
recovery or online name ownership.

At signed `63a2345`, a fresh isolated
[pre-owner refusal run](evidence/candidate-acc-night-pre-owner-refusals-20261123.json)
rejected a shielded-asset route and an 11-unit NIGHT request against a live
10-unit source balance before owner approval, signing, journal admission, or
payment dispatch. The source/recipient balances stayed 10/0. The same run
then completed the supported four-unit NIGHT payment with the original-only
two-leg recovery, reaching 6/4. The unsupported-asset check is local route
validation; the over-balance check reads the live ACC. Browser consent and
online Midnames admission remain separate qualifications.

At signed `40e2be6a`, the opt-in
[roster refusal run](evidence/candidate-acc-night-roster-refusal-20261123.json)
deployed a third, activated candidate ACC with 52 operations and retired
maintenance authority, but substituted the `deposit_unshielded` verifier.
The other 51 circuit assignments matched. After `alice.night` was pointed at
that ACC, the name reader refused the `InvalidRecord` route before any owner
approval, signature, payment journal, or leg dispatch. The source/original/
wrong-roster balances stayed 10/0/0. The fixture restored the name and
completed the normal original-only four-unit NIGHT payment to the valid ACC,
reaching 6/4. This is one isolated local changed-roster case, not mixed-version
admission or full binding promotion. Select this extra lane with a fresh output
name beginning `midnames-night-candidate-379-roster-negative-`; it deploys a
third ACC and needs a fresh chain and unused subnet.

The separate [pre-stack key-refusal run](evidence/candidate-acc-key-prestack-refusals-20261123.json)
at signed `3e0558fd` invoked the actual native supervisor with a Docker-deny
shim. An absent `deposit_unshielded` prover key, a same-size corrupt copy, and
the old Compact 0.35 account asset tree under the candidate pin each failed
before Docker access, native output allocation, or lease acquisition. It used
an owned symlink mirror and left the verified candidate key unchanged. Run a
fresh suffix with `qualify-candidate-key-refusals.mjs` using the prepared
registry, reference checkout and candidate asset directory as arguments.

```sh
nix develop -c node examples/midnames-local/qualify-candidate-key-refusals.mjs \
  freshsuffix /absolute/path/to/prepared-registry \
  /absolute/path/to/reference-checkout /absolute/path/to/candidate-assets
```

The first harness attempt was stopped by Nix's inherited `LD_DYLD_PATH` before
asset verification; its failed receipt is retained, and the signed fix and
fresh run are recorded in the public receipt. This is key-admission evidence,
not an on-chain mixed-version or old-version compatibility test.

### Candidate source to old recipient diagnostic

A fresh isolated [mixed-version run](evidence/candidate-to-old-night-send-20261123.json)
at signed `e54fbff0` deployed and activated an old `acc-s3r1.1` recipient and
a provisional `acc-s3r1.1-zkir036` source. It checked all 52 verifier
assignments and retired maintenance authority on each account separately,
issued root-owned `alice.night` to the old recipient, and completed one
synthetic-owner 4 NIGHT send on the release Ledger 9 prover. The finalized
balances were 10/0 → 6/0 → 6/4 after withdrawal and old-recipient deposit,
with one dispatch per leg and no replay. Unsupported asset and insufficient
balance were refused before owner review. The native supervisor stopped only
its three recorded containers, retained volumes and released its lease.

Use the `midnames-night-candidate-379-mixed-recipient-` prefix to select this
diagnostic lane with a fresh name and unused subnet. The old recipient deposit
in the first run used the reference compiled contract and old proof provider.
A fresh [adapter run](evidence/candidate-to-old-night-adapter-20261123.json) at
signed `253f714b` used the exported `proveUnboundNightDeposit` adapter with the
old recipient's pinned binding, artifact tree and release proof provider. It
recovered the saved intent after withdrawal and confirmed the old recipient's
4 NIGHT deposit at canonical height 96, with balances 10/0 → 6/0 → 6/4,
one dispatch per leg and no replay. Its exact three containers stopped, the
physical inputs were unchanged and the native lease was released.

The local browser route independently admits the old recipient roster, pins
its binding in the durable intent and uses a second old-binding proof service.
Enable it only
with `--night-send --mixed-recipient` on a candidate demo whose `.night` name
points to an activated old-binding ACC. The launcher owns that extra loopback
service on port 8788, verifies its old manifest and same-chain endpoints, and
drains it before the shared sponsor lease can be released. A
[connected shared-chain browser run](evidence/candidate-to-old-connected-browser-night-20261123.json)
at signed `a7d2d8c0` finalized a 1 NIGHT candidate-to-old payment, then
interrupted a second payment after withdrawal and recovered its exact output
in a fresh browser process. The old recipient's balance moved 4 → 5 → 6;
the sender moved 5 → 4 → 3. Its source ACC and DUST wallet were created and
funded earlier, so this does not qualify fresh funding at this head. The
separate fresh funding attempt retained an unresolved original after its
browser timeout. The candidate remains provisional, with physical passkey,
installed-package and online acceptance open. The earlier `a`
attempt stopped at the dirty-source guard; `b` stopped before stack creation
because its subnet was occupied. Both failed receipts are retained privately.

A later [fresh funding and named-send run](evidence/candidate-fresh-funding-named-night-20261123.json)
on signed `fcaa85b5` deployed a new synthetic JubJub ACC, credited one
10 NIGHT funding original on the shared Ledger 9 chain, funded and registered
its separate device wallet for DUST, and sent 1 NIGHT to the old-binding
`paidfix.night` ACC. Indexer API v4 and the node confirmed both payment legs;
the balances moved 10/6 → 9/7 and a read-only browser reload found one
archived intent with no active duplicate. The earlier ambiguous funding
original belongs to another ACC and remains untouched. This run does not
qualify long-proof recovery, a physical passkey, online providers or release.

### Provisional candidate paid name claim and retry

The `midnames-claim-candidate-` lane uses the same complete candidate ACC
assets and prepared standalone registry on a fresh isolated chain. It deploys
and activates a candidate ACC, verifies its full on-chain verifier roster and
retired maintenance authority, then runs two page-owned paid claim originals
in one headless Passport browser profile. The first is forced to fail after
admission by a registry policy change. The lane checks its exact indexed
failure, archives that sponsor journal, releases the browser original, and
reviews and sends a fresh claim after restoring the policy. It verifies the
final binding at one canonical block. This qualification reader explicitly
admits the candidate only for this run. The native page harness substitutes
the login connector, while the page's naming reader now uses the explicit
local candidate route. For this lane, the browser starts with an empty name and
clicks **Continue registration** once to suggest a `demo-<24 hex>.night` label.
The fixture pins only that suggestion's 12 random bytes to `07` and restores
browser entropy immediately; it asserts no quote, proof, preparation or claim
dispatch occurred. A second Continue action starts the usual reviewed claim.
Combined ACC creation still needs separate evidence.

```sh
PASSPORT_MIDNAMES_CANDIDATE_ASSETS=/absolute/path/to/verified-candidate-assets \
nix develop -c env -u LD_DYLD_PATH \
  PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-claim-candidate-fresh-run \
  /absolute/path/to/prepared-standalone-registry \
  /absolute/path/to/acc-reference/contract \
  10.254.85.0/28
```

Choose a new output name and unused subnet after inspecting Docker networks.
The lane requires at least 50 GiB free disk and 24 GiB Docker memory, preserves
all originals and failed receipts, and stops only its recorded containers.
The signed `f1309da` [native run](evidence/candidate-acc-page-paid-claim-retry-20261122.json)
passed with two page-prepared paid originals in one persistent browser profile.
The first had an indexed claim failure, an exact sponsor archive and browser
release after reload. The fresh retry dispatched once, then recovered its
indexed success and same-ACC binding after a lost sponsor response. The runner
deployed the candidate ACC before opening the page; its login connector was a
fixture and its naming credential was virtual. Combined ACC creation and
claim, real passkey-provider consent, and online service admission need
separate evidence.

The signed `cd7367e` [generated-name native run](evidence/candidate-generated-name-claim-20261124.json)
also started the Passport page with an empty name. Its first Continue click
suggested `demo-070707070707070707070707.night` without requesting a quote or
proof, preparing a claim, or dispatching one. Only that suggestion's 12 random
bytes were fixed by the test fixture; browser entropy was restored immediately.
A second Continue click began the reviewed paid claim. The first original
failed on chain and was archived after browser reload. The fresh retry
dispatched once, recovered a lost sponsor response, and bound the suggested
name to the same ACC at a canonical finalized block. This isolated fixture
still uses a virtual naming credential and a fixture login connector; it does
not qualify a physical passkey or combined account creation and claim.

The signed `a20a9b9` negative run `midnames-night-browser-decline-20261116a`
passed on isolated `undeployed`. Chromium displayed the same exact review and
clicked **Decline**. The source/target balances stayed 10/0 with zero owner
signatures, zero withdrawal/deposit dispatches and no admitted payment intent
or leg. The parent verified unchanged inputs, stopped its three owned
containers, retained volumes, controlled no unrelated resources and released
the native lease. This is automated local refusal evidence, not human consent.

The signed `e8fd610` run `midnames-night-browser-repoint-20261116b` passed on
isolated `undeployed`. After an automated browser approval, an on-chain
`update_target` changed `alice.night` to a third activated ACC. Fresh resolution
observed the new target, while the original journal retained the reviewed
target. The payment then refused with zero owner signatures, zero withdrawal
and deposit dispatches, and 10/0/0 ACC balances. The parent verified unchanged
inputs, stopped its three owned containers, retained volumes, controlled no
unrelated resources and released the lease. This tests one local registry
repoint before payment; it is not human consent or online provider assurance.

### Run either value fixture with terminal review

Set `PASSPORT_MIDNAMES_INTERACTIVE=1` for an operator-run demonstration. Use a
fresh output name beginning with `midnames-deposit-` or
`midnames-night-send-`, and keep the same prepared registry, reference ACC,
and optional unused subnet arguments as above:

```sh
PASSPORT_MIDNAMES_INTERACTIVE=1 nix develop -c env -u LD_DYLD_PATH \
  PASSPORT_MIDNAMES_NATIVE=1 PASSPORT_RC_LOCALNET=1 \
  node examples/midnames-local/qualify-deposit.mjs \
  midnames-deposit-my-review /absolute/path/to/prepared-registry \
  /absolute/path/to/acc-reference/contract 10.250.124.0/29
```

The runner refuses this mode without an attached terminal before creating a
stack. After resolving a supported contract target, the separate sender or
synthetic ACC owner displays the exact name, network, registry, full ACC
address, asset, and amount. The NIGHT review also lists its two operations. Type the displayed
`SEND <full ACC address> <amount>` phrase to authorize that one local intent.
The registry appears in the review as `providerId: midnames:<registry address>`.
Any other answer refuses the named deposit or withdrawal before that payment is
dispatched; Ctrl+C at the prompt is also a decline. The shielded sender receipt
records the review decision and zero named-payment dispatches on refusal. The
NIGHT fixture checks zero owner signatures and payment dispatches on refusal.
It retains those counters in `night-send/decline.json` for that failed run.
Local setup transactions, including test funding or token minting,
may already have completed before the prompt. A refused run retains its failed
receipt; use a new output name for a new run. The fixture still uses
synthetic local funds and the pinned standalone registry. Its terminal review
is an operator demonstration, not a production passkey consent or online
Midnames profile.

## Prepare an owner-proved claim for the sponsor

Separate-process preparation passed on isolated Ledger 9 at local commit
`72c9fbb`. The run used one DUST input and made zero claim broadcasts.

Use the same isolated runner with a fresh output name starting with
`midnames-claim-handoff-`. The setup activates a test ACC and deploys the pinned
registry. The fixture creates a distinct synthetic claimant for
`charlie.night` and reads the NIGHT price and payee from the registry root.
A separate owner process builds the claim and uses the isolated local prover.
The sponsor wallet adapter receives the public owner commitment and proved
bytes, then supplies the wallet inputs and fees.

The fixture checks that the proved call and registry charge survive balancing
and writes the prepared public receipt to `review/<output-name>/claim-handoff.json`.
The matching bytes and receipt are retained together in a private journal.
The journal supports one dispatch after exact receipt acknowledgement and a
live sponsor policy check. This runner stops after preparation. The setup transactions run on
the isolated chain. Keep the binary transaction and wallet material local.
Browser initiation, sponsor dispatch, two-DUST admission and lost-response
qualification are separate steps.

### Send an acknowledged receipt from the browser

The local host can mount `createClaimSponsorHandler` on the demo's HTTP origin
at `/v1/midnames/claim/dispatch`. It binds one private prepared journal and the
host's live sponsor policy to that origin. Set `VITE_MIDNAMES_CLAIM_SPONSOR=1`
with the standalone registry configuration and open the demo on `127.0.0.1`.

Browser dispatch requires the handler's preparation ports and a receipt bound
to its retained quote. Start
the owner-side server with the prepared registry and the Compact reference ACC
contract directory used by the isolated qualification command:

```sh
nix develop -c node --experimental-import-meta-resolve \
  examples/midnames-local/claim-owner-demo-local.mjs \
  /absolute/path/to/prepared-registry /absolute/path/to/acc-reference/contract \
  /absolute/path/to/public-context.json
```

The JSON contains `networkId` (`undeployed`), `registryAddress`,
`sponsorAddress` (the domain's future subdomain payment address),
`indexerUrl` (`http://127.0.0.1:18108/api/v4/graphql`),
`indexerWsUrl` (`ws://127.0.0.1:18108/api/v4/graphql/ws`), and
`walletKeys` with `coin` and `encryption` public keys. Use lowercase
32-byte hex for the two addresses and two public keys. Bind the registry and
future payment address to the issued quote; `walletKeys` are the owner wallet's
public keys.
The owner host serves the browser bundle and pinned public proof artifacts;
its browser worker proves `create_domain` locally. Keep the ACC and sponsor
prover at `127.0.0.1:16320` under the local stack owner's control. The command
checks the prepared hashes before serving.

Copy the printed `PASSPORT_MIDNAMES_OWNER_PORT` to the demo environment and
set `PASSPORT_MIDNAMES_SPONSOR_PORT` to the separate sponsor server's port.
Set `VITE_MIDNAMES_CLAIM_SPONSOR=1` and `VITE_MIDNAMES_CLAIM_PREPARATION=1`
alongside the [standalone name service settings](../../docs/site/names.md#standalone-registry-profile).
Start the demo on `http://localhost:5173`. For a different localhost port,
pass the exact demo origin as the last argument to the owner command.
The quote also pins `sponsorPaymentAddress`, the NIGHT input and change wallet.
The browser transport accepts the literal loopback origins `localhost` and
`127.0.0.1`. Keep the handler and browser on the same origin. The sponsor
retains the exact quote, checks its live terms before balancing, and records
a durable intent before invoking the wallet. **Check saved claim**
reads that original journal after a lost response. An expired intent with no
prepared receipt or dispatch fence can be archived after the local sponsor
confirms the name remains free; active sponsor work excludes that retirement.
If the prepare request never reached the sponsor, the same exclusive check
records a durable refusal for the exact expired quote without moving the journal.
If an indexed original is definitively `FAILURE`, or the sole claim segment
failed while the sponsor fee succeeded, **Release failed original for a new
attempt** first asks this sponsor to verify the exact prepared bytes and
dispatch fence. It checks the transaction's identifiers, hash, raw bytes,
canonical finalized block, free name and activated ACC twice before archiving
the whole journal. The archive retains the exact receipt and fee outcome. Only
then does the browser archive its own record and offer a fresh quote. Provider
outage, changed binding, another partial result and uncertain finality keep the
original fenced. Other quotes that moved with an archived journal remain
recoverable by exact bounded lookup; a quote without a balance intent receives
only its own durable refusal, never the occupying original's receipt.
The sponsor does not assign an owner commitment to a quote that never entered
balance. The browser's credential-scoped journal checks its own saved owner
commitment before releasing that reservation, even if another caller checked
the archived quote first. A recorded owner decision remains owner-bound.
The dispatch handler rechecks
the approved quote and original transaction before opening the dispatch fence.
If live terms change before any intent is recorded, the sponsor durably refuses
that quote and the browser asks for fresh review. An uncertain response keeps
the original quote. The browser requires a matching saved quote and a second
send click after displaying the payment terms; quote-less imports are only
reconciled.

To exercise the actual loopback route on an isolated chain, run the same
`qualify-deposit.mjs` command with a fresh name starting with
`midnames-claim-browser-`. The browser driver uses port 15189 and a fresh
Chromium profile. The fixture delegates two synthetic NIGHT outputs to the
sponsor's DUST address. A separate owner process launches a browser page on
`localhost`. Chromium uses a virtual WebAuthn credential to derive the naming
witness and constructs the call. Current source proves `create_domain` in a
browser worker and checks the public circuit artifact hashes. Earlier linked
native receipts used the loopback owner-proof relay; they do not qualify the
new worker path. The [shared-chain two-browser paid claim](evidence/shared-ledger9-browser-local-owner-proof-20261204.json)
qualifies local browser preparation, dispatch and finalized binding at signed
source `63c2615e`; its separate unsent browser proof probe observed only public
artifact GETs and no private proof POST at signed `40cdd9fd`. Neither run
qualifies a physical passkey or online owner proving. A later
[paid lost-response trace](evidence/shared-ledger9-browser-local-owner-proof-lostack-20261204.json)
at signed `220b6290` observed public parameter GETs and no private proof
request in both browsers, with one dispatch and a finalized claim per browser.
The private `worker.json` records the original NIGHT split and DUST registration
transaction identifiers as `dustSetup`. If the sponsor's DUST inputs do not
appear within three minutes, the failure reports its last sync state and input
count. Preserve that run and reconcile its original registration before any
retry; a fresh isolated run has a different chain and transaction history.
The earlier relay and loopback prover received sensitive proof payloads and
ran within the owner trust boundary. Do not treat those receipts as proof that
the naming witness stayed on device.
The owner process returns the proved transaction and public commitment to
the sponsor after checking that the same credential yields the same commitment
after a reload. The sponsor rechecks the registry price, payee, name
availability and target ACC. It accepts only the original Ledger IDs and an
unexpired claim with exactly two DUST spends under its configured fixture
ceiling. The native fixture injects a quote and matching journal row after
proving to exercise quote-bound dispatch and recovery. It does not establish
human quote review before proof; the opt-in browser preparation flow exercises
that order separately. The browser driver drops the HTTP response after the
sponsor accepts the acknowledgement, restarts Chromium, and checks the original
on the isolated indexer. Inspect `native-claim-dispatch.json` and
`browser-claim-recovery.json` under the run's private evidence directory.
This test uses a virtual owner credential. Production credential enrollment
and recovery after loss of that credential need separate qualification.

Use a fresh output name starting with `midnames-claim-preproof-` for the
bounded quote-before-naming-proof lane. After the ACC and registry exist, the
fixture creates a quote with a distinct ID and displays its exact fields in
the isolated owner Chromium page. The page checks that no naming proof request
has occurred, then an automated approve click invokes `proveReviewedClaim`.
That call rechecks the live parent terms before using the virtual credential's
PRF and proving. The same quote digest is bound to the sponsor-prepared receipt;
the existing browser recovery driver then checks one dispatch and restart
recovery. This lane uses a fixture-issued quote and enrolls its virtual
credential before displaying it. It does not exercise the sponsor HTTP quote
endpoint, a human approval, or the full demo's ACC create/open page.

Use an output name starting with `midnames-claim-owner-browser-` to prepare
and retain the browser-proved claim without dispatch. This mode exercises
the proof, credential continuity and sponsor balancing independently of
the fixture's two-DUST admission test.

Save the prepared public receipt while the matching ACC is open, then select
**Review terms before send**, review the saved terms, and confirm. **Check original claim** reads the original receipt
after a reload or lost response. This route is a local fixture. The live browser run used a fixture login for
an already activated ACC and a Chromium virtual passkey to prove the fixed
claim. It observed one assertion, one proof, one wallet balance, one dispatch
and original confirmation after restart.

The Chromium test runs the actual form, IndexedDB, and HTTP sponsor fence with a
simulated node and indexer:

```sh
nix develop -c pnpm --filter passport-dapp exec node --import tsx e2e/midnames-dispatch.e2e.ts
```

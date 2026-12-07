# Demo script

The local source after RC7 starts with a Sign up / Log in entry screen. Its four
workspaces are Passport account, Midnight wallet, Audit and Settings. There is no
Overview menu; Home preserves an open account and selects Balances. Devices/sessions/grants/connections are in
Settings; capability/name diagnostics are under Advanced. Read the
[workspace guide](../site/demo-ui.md) before presenting the new layout.

For a provisional local candidate ACC, the Midnames launcher exposes
**Passport account → Withdraw → Send NIGHT to a Passport name** only with
`--night-send --claim --funding` and a verified candidate asset directory.
An optional `--mixed-recipient` additionally permits a name pointing to an
activated old-binding ACC on that same local chain. The launcher owns a second
loopback proof service for the recipient's old artifacts. Show both source and
recipient bindings in the review. The original recipient binding remains pinned
through reload and recovery; a changed roster must stop before a deposit.
Candidate account and name claims use the attached release prover by default.
The opt-in `--dedicated-release-prover` runs a Passport-owned release prover
while keeping the shared node and indexer attached. Neither mode starts the
stable demo's separate compatibility prover.
One connected native browser run passed payment and interrupted-deposit recovery
with a retained synthetic sender. Fresh funding, physical passkey and online
acceptance remain open.
Present the resolved recipient contract, amount and two operations during
review. After either leg is sent, reopen the same browser profile to reconcile
the original intent before another send.
If the exact deposit is reported as a node-canonically finalized `FAILURE`,
use **Review failed NIGHT deposit repair** in that same profile. The page
checks the wallet fee and asks for fresh approval naming the failed ID,
original recipient and current name observation. It prepares only a new
deposit from the saved withdrawal output; the owner withdrawal is not repeated.
Preserve the journal if the result is pending or unavailable. This source flow
has focused tests but has not passed a live Ledger 9 failure-to-success run.
For a newly saved deposit with encrypted evidence, **Check saved NIGHT deposit**
can run a read-only finalized-chain check through the selected built-in wallet.
An absent original after its validity window is still held; the check does not
release the wallet output. **Resume original NIGHT payment** then offers a
separate review if the selected wallet independently confirms terminal absence
for the exact saved deposit. The review names the original ACC, current name
observation, saved IDs and finalized block. A successful review prepares only
a new deposit from the saved withdrawal output. The original signed deposit
remains encrypted in the audit history. This source path has focused tests but
has not passed a native Ledger 9 failure-to-success run; preserve the journal
and do not treat a scan error, pending result or lost reply as permission to
start another payment.
If another tab wins a simultaneous repair, the losing worker releases its
unattempted, unfenced reservation only after verifying the competing journal
review or fence. Reopen and reconcile the saved winning deposit ID before
another action. If release cannot be proved, reopen the account and wallet
session. Keep all original IDs.
The synthetic two-tab Chromium gate exercises the shared journal and the
device deposit guard with a fake wallet, including losing-reservation release
and one fenced mocked submit. It does not transfer value or qualify the live
Ledger 9 repair.

> The current sealed-account flow is described below. For environment setup, NIGHT funding and
> verified handover status, use the [engineering handover](../site/handover.md) and
> [AGENTS.md](../../AGENTS.md).

A script for presenting the Passport DApp prototype. It describes the page by its actions, because
the layout may change. The actions are **Sign up**, **Log in**,
**Rotate sealed viewing key**, **Connect built-in wallet** and **Copy evidence**.

The [demo use cases](../site/use-cases.md) list the available account, wallet, funding,
device and grant scenarios with their prerequisites and evaluation limits.

Allow time for ten deployment waves, activation, sealed-key publication and any rotations;
localnet proof time varies by host.

## Prerequisites

Set up the stack as [`apps/README.md`](../../apps/README.md) describes: Nix, Docker with at least
24 GiB of memory, and the compiled ACC artefacts. Then:

For a shared Ledger 9 stack, first run the [read-only attach check](../../infra/localnet/README.md#attach-to-the-designated-shared-ledger-9-stack),
then select `MIDNIGHT_STACK=shared-ledger9` and a separately funded
`PASSPORT_SPONSOR_SEED_FILE`. Only its designated owner controls the shared
containers. Set a distinct `PASSPORT_REGISTRY_FILE` outside the repository and
use a separate browser profile for this chain. Verify a representative proof, submission and indexed result with
this repo before presenting the shared profile as compatible.

1. Follow the pinned setup guide, then start with `PASSPORT_REPO=/path/to/passport nix develop -c pnpm demo up`.
   Reuse a healthy existing stack; Ctrl-C stops only launcher-owned processes.
2. Check `/healthz` and `/v1/config` against the independently trusted network/binding/manifest pins.
   A successful HTTP response alone is not proof/provider readiness.
3. Open **`http://localhost:5173`** in Chrome, not `127.0.0.1`. The passkey is bound to the origin.
4. Have a platform passkey provider with PRF ready: Google Password Manager or iCloud Keychain. See
   [Passkey provider advice](#passkey-provider-advice).
5. Optional but wise: do a dry run with the mock first ([Mock mode](#mock-mode)). It shows any
   problem with the stack before an audience does.

For agent-owned `.night` demo changes, use the
[headless claim acceptance check](../agent-runbook.md#headless-midnames-claim-acceptance)
against the intended local sponsor before asking someone to try the page. It
creates a fresh virtual passkey, proves a synthetic name and verifies sponsor
preparation and original recovery without sending a registration. A pass here
does not stand in for the final real-provider ceremony.

For an intentionally reset chain, archive the old registry, deployment records and
unknown-operation evidence before selecting fresh state. A routine restart never
requires deleting registry files, passkeys, journals or pending transaction IDs.

## Open a known ACC by address

To demonstrate opening without a directory hint, copy the ACC address from the account card or
evidence JSON, reload the page, paste it into **Known Passport ACC address**, and choose **Open by
ACC address**. Select a passkey already enrolled in that ACC. The flow checks its live device entry
and sealed viewing key against the chain, then reads the ACC state and balances. The address alone
does not grant access, and this action cannot find an unknown address or recover a lost passkey.
The operation trace records the requested and verified public addresses. The underlying SDK flow
does not read a directory hint; its account-package tests cover opening when that hint is absent.
After either open action, **Refresh ACC state** rereads the live ACC counters and, when the
funding process is available, the unshielded balances. It does not ask for a passkey.

## Optional ACC funding demonstration

To run the separate funding wallet with the demo, prepare the private token and asset policy as
described in the [funding service guide](../../apps/passport-funding-service/README.md). The
wallet must already hold each allowlisted asset. The localnet genesis wallet holds NIGHT; a
separate test token must be minted to it before it can be offered. Start the local demo with:

```sh
export PASSPORT_FUNDING_TOKEN_FILE=$HOME/.midnight-passport/funding-token
export PASSPORT_FUNDING_ASSETS_FILE=$HOME/.midnight-passport/funding-assets.json
nix develop -c node scripts/demo.mjs up --funding
```

After creating or opening an ACC in the page, use **Fund Passport account** in Actions. The button
deposits up to 10 smallest units of the selected allowlisted asset from the separate localnet funding
wallet. A NIGHT deposit first splits an exact-value UTXO in the funding wallet,
then calls the ACC's `deposit_unshielded` circuit with measured Ledger 9
deletion credit. The finalized transaction hash is journaled before node
submission. The legacy reference call was rejected with gas error 104 on the
shared stack. A fresh native measured funding-service call confirmed 10 units
of ACC NIGHT credit on that stack on 2026-11-18. It appears only when the demo
was started with `--funding` and is enabled only while an ACC
is open. The account card reads the ACC's unshielded NIGHT and test-token balances separately, and
shows the confirmed transaction. For NIGHT, the response and copied operation log also include
the wallet self-transfer transaction ID. The browser never receives
the funding wallet seed or bearer token. The browser keeps the same request ID for each asset after
an uncertain result. If local NIGHT proof or balancing fails before the ACC send
fence, the service durably records that no ACC deposit was submitted, then returns
an exact `FundingRequestReleased` receipt. Its preparation self-transfer may
already have happened in the funding wallet. A failed marker/release write or a
failure after the final hash fence retains the original request for operator
reconciliation. A completed request replays its recorded result; a pending request returns 409
and needs operator reconciliation before any new attempt. After an operator
releases a verified uncredited original, the next click receives an exact
reconciliation receipt and clears that old browser ID; a further click starts a
new request. The button is localnet-only and does not fund the read-only built-in HD
wallet.

The operator CLI remains available. Use the account address from the evidence panel and the color
from the asset policy. Keep the same UUID when retrying a request so the service returns its
recorded result without paying twice.

```sh
nix develop -c node scripts/demo.mjs fund \
  --account '<64-hex ACC address>' \
  --color '<64-hex asset color>' \
  --amount 10 \
  --request-id '12345678-1234-4234-9234-123456789abc'
```

The command prints the transaction ID and confirmed ACC balance. The funding service listens on
`127.0.0.1:8789` and stops with the demo. The Passport service owns a localnet-only browser route
at `/v1/demo/funding`; it reads the token file on the server and forwards a fixed-size deposit to
the separate funding service.

### Consecutive deposits (source after RC8)

After the first deposit confirms, stay in **Passport account → Deposit**. If the
wallet is catching up, availability is checked again automatically using GETs only.
Once ready, explicitly fund again: a confirmed deposit releases its completed local
ID, and the next click creates a distinct intent. Select another stocked asset to
repeat the flow. Its balance must change independently of NIGHT.

If checks end without readiness, choose **Refresh availability** on the same page.
This refresh needs no passkey and performs no deposit. An unavailable token remains
selected, rather than silently switching to NIGHT. Failed/unknown deposits keep
their original IDs; availability recovery never retries or reconciles them.
The browser tests use synthetic funding/chain drivers for these scenarios; their
results do not establish a new native deposit or genuine-provider pass.

## Optional owner withdrawal demonstration

After the ACC holds an unshielded asset, enter an explicit destination in **Recipient unshielded
Midnight address** and choose **Withdraw from Passport account**. Use a full `mn_addr_…` address on
the demo's network; a raw hex key or an address from another network is refused. The page defaults
to one smallest unit, reads a fresh ACC balance, rejects an amount above it, and shows the network,
ACC, asset color, amount and destination in a confirmation dialog before passkey consent. The SDK
owner flow signs and submits the pinned withdrawal circuit. The page then shows its transaction ID
and rereads the ACC balance. It does not construct a transfer transaction itself.
A [node-backed P-256 probe](../../experiments/acc-0.35/results/sdk-p256-unshielded-withdraw-node.json)
used a fresh localnet ACC, deposited ten smallest NIGHT units, withdrew four to the public genesis
wallet and verified that six remained. The browser confirmation still needs a manual passkey run.

For a controlled round trip, use an unshielded address from a wallet you control and inspect that
wallet's balance after confirmation. The demo's passkey-derived built-in wallet can show its address
and balances but is read-only; it cannot send a received asset from this page. A failed or uncertain
submission does not establish that funds stayed in the ACC. Check the ACC, transaction and recipient
on the live chain before submitting again.

To receive into the built-in wallet, connect it first and copy its **Unshielded address** into
the withdrawal recipient. After the ACC withdrawal confirms, choose **Refresh wallet balance**
in the Built-in wallet panel. It reuses the existing wallet and waits for indexer sync without
another passkey prompt. The updated NIGHT, token and DUST snapshot and its UTC timestamp appear
in the wallet card and operation log. Reads may wait up to 120 seconds for wallet sync. If a read
fails, the card says balances are unavailable instead of presenting the previous snapshot as
current; retry the refresh. No page reload or wallet reconnection is needed. Refresh again if the
indexer has not yet observed a newly confirmed transfer. Amounts are smallest units: funding
`10` and withdrawing `1` leaves `9` in the ACC and adds `1` base unit to this recipient.

## Shielded holdings inspection

After a shielded deposit into the ACC, choose **Read shielded holdings**. The page unlocks the
sealed viewing key with the enrolled passkey, opens inbox coin descriptions, and checks each coin
against the indexer's successful ACC output event and exact Merkle index. It also checks the
successful ACC input events for the coin's spend nullifier. Only coins that pass these checks appear with their
color, smallest-unit value and inbox position. A forged inbox entry, an output for another ACC,
or an already-spent coin does not appear. If the indexer cannot prove a unique output position or
cannot supply current spend state, the read fails. Reopen or refresh the ACC to clear a displayed
snapshot and read again. The funding button deposits **unshielded** assets and will not populate
this panel. The page and evidence omit viewing secrets, coin nonces and PRF values.

## Add a second sealed device

Use two browser profiles at `http://localhost:5173`. In the joining profile, paste the existing
ACC address into **Open by ACC address** and choose **Prepare joining device**. It creates a new
passkey and displays a public handoff JSON document and fingerprint. Copy that document into the
owner profile's **Joining device public handoff JSON** field. Read the live device roster, choose
**Enroll joining device**, and compare the fingerprint on both screens before owner passkey
consent. The demo checks the network, binding, ACC, authoriser arm and P-256 policy before signing.
It reports the enrollment transaction and confirms the new commitment in the ACC roster. The
joining profile can then use **Open by ACC address** with its newly created passkey. The handoff
never contains a private passkey, PRF output, viewing secret or wallet seed.

If the owner sees an interrupted publication, reread the roster and try opening from the joining
profile. A confirmed ACC entry plus successful sealed-key opening establishes enrollment. If the
entry is absent, use the same public handoff for a reviewed retry. If the entry exists but the
joiner cannot open, stop and inspect the ACC inbox and event log; another enrollment may create an
ambiguous state. The owner browser retains openings for grants it issued in an encrypted journal
bound to its passkey; active read grants without an opening in that profile block this flow.
To remove the joining device, read the live roster again, copy its complete commitment into
**Device commitment to remove**, and review the network, ACC, epoch, target and entry count in the
confirmation before consenting with the owner passkey. The SDK verifies every surviving reader,
held coin and active read-grant target before rotating the viewing and roster keys, then removes
the target. An absent or ambiguous target, a missing grant opening, or an unverifiable holding
stops the operation. It spans multiple transactions: if it is interrupted after key rotation,
inspect the live roster and inbox before attempting another removal. The removed passkey should
no longer open the ACC; confirm the owner can still open it.

## Local `.night` name claim

For the opt-in local `.night` demo, create or reopen the ACC first, then choose a
name on its Balances page. Review the sponsor quote before approving the naming
proof; a second click reviews the saved terms before sending. **Prepared but never
sent** is not a registered name. Check the original claim until its transaction
and registry binding agree. The reference sponsor holds one original at a time:
if another account asks for a quote while that original is unresolved, it reports
busy before requesting a naming proof. Reconcile the original in its own browser
instead of clearing either browser's site data or starting a replacement claim.
For an older proved but unprepared quote, **Recover prepared receipt** can
confirm that another original holds the sponsor and release only that browser's
unprepared reservation. A missing or uncertain sponsor response retains it.

For a separate Preprod read-only profile, the optional
[Blockfrost indexer proxy](../../examples/midnames-online/README.md) keeps the
project ID on the host. It does not replace the required known mapping and
independent second indexer, and it does not enable a Preprod claim or payment.

## Scoped grant demonstration

With an ACC open, choose **Read grant roster** to see its chain-confirmed grant generation, nonce,
IDs, active status and read flag. In a separate browser profile, use **Prepare grant holder** to
create a different passkey and copy only its public JubJub key to the owner. The owner chooses one
asset, a fixed unshielded recipient, a per-call limit and a total cap, then chooses **Issue scoped
grant**. After the live roster confirms its ID, the owner uses **Export grant opening** to unlock
the encrypted journal and verify the opening against the active on-chain commitment. Send that JSON
directly to the grantee; it includes the scope salt and is deliberately absent from the copied
operation trace.

The grantee pastes the opening into **Grant opening JSON from the owner**, enters the amount and
previous spent total, and chooses **Spend scoped grant**. The page checks the live grant and fixed
recipient before grantee passkey consent, then confirms the updated commitment. The owner can use
**Revoke scoped grant** on an active ID and verify its inactive tombstone. **Recover pending grants**
resumes publication of openings already staged in this browser's encrypted journal after checking
live ACC commitments. New journal records authenticate their pending/published status. Legacy
records remain readable, but are always rechecked during recovery and upgraded when publication
is confirmed; their older status cannot hide an opening. The journal is profile-local; clearing browser storage loses its openings,
and a grant created on another device cannot be recovered here. A node-backed package run covers
issue, independent holder spend, revoke and post-revoke refusal; the two-browser passkey ceremony
still needs a manual localnet run.

For a colleague-facing run, expand **Operation trace (requests and responses)** while using the
page. **Copy full log** exports one JSON document with the action stages, all Passport connector
events (including deployment waves and activation), the HTTP request/response timeline, the open
ACC, and built-in wallet addresses and balances. The trace shows public request and response
fields and byte counts for transaction, boot and encryption-key payloads. It never copies raw
transaction bodies, passkey results, PRF output, wallet seeds, viewing secrets or bearer tokens.
The trace starts when the page loads; replay create/open, connect the wallet and fund the ACC in
one session to capture the whole lifecycle. A prior account creation cannot be reconstructed from
a later page load.

## What to know before you start

A current sealed ACC uses a random viewing secret. The browser derives only this device's reader
key and the separate wallet seed from its passkey. Creation, opening and rotation can require
several passkey prompts; the provider decides whether PRF output is available at creation.
Chromium sometimes adds a signed GREASE field to an assertion. The adapter retries that exact
known variant up to five times, so prompt counts are not fixed. The event log records each
operation and the progress bar follows the SDK flow events.

The account and operation log are in page memory. Reloading clears the page state, then
**Log in** checks the directory hint against the live ACC and opens this device's
sealed envelope. A device with no live ACC entry cannot open it.

## The click-through

### 1. Create the ACC

**Do.** Open exactly `http://localhost:5173/` and click **Sign up**. Save the passkey with a
PRF-capable provider when prompted. The browser makes a profile probe before deploying. The
service then deploys the ACC in ten waves, activates the first device and publishes its sealed
key envelope and registration. This can take several minutes. The page reports the full ACC
address and confirmed ledger state; no seed phrase is shown.

**Show.** In the event log, identify the passkey creation, PRF preparation, deploy waves, activation
and sealed-key publications. The account viewing secret stays inside the keyring. The service
pays for deployment and the passkey authorises the account calls.

### 2. Rotate the sealed viewing key

**Do.** Click **Rotate sealed viewing key**. The page reads the live device roster, verified
shielded holdings and active read grants, then shows their counts for review. Confirm only when
those match the intended account. The SDK refuses missing device readers or unsealable surviving
read grants before it changes the ACC key. A successful run reports its transaction hash and a
higher authorisation nonce without putting the secret or grant seals in the shareable log.

### 3. Reload and reopen

**Do.** Reload the page, click **Log in**, and choose the enrolled passkey. Confirm that
the ACC address is unchanged and the rotated key opens. **Open by ACC address** is available to a
second enrolled device that knows the address; it does not reconstruct a lost passkey.

### 4. Connect the built-in wallet

**Do.** Click **Connect built-in wallet**. A matching reviewed routine seed lease needs
no new credential request. Otherwise explicitly approve the pinned PRF access for the
open ACC; with no ACC, the wallet selects its own passkey identity. Another credential
cannot silently replace the pinned one. The worker-hosted wallet shows read-only
addresses/balances and has a separate lifetime from the routine cache, ACC viewing
secret and sponsor/funding wallets. It is not connected automatically by login.

### 5. Copy the evidence

**Do.** Click **Copy evidence**. The JSON contains public requests, responses, account state,
transaction hashes and timing. It excludes passkey private keys, PRF outputs, the wallet seed,
account viewing secrets and sponsor credentials. If clipboard access fails, open the evidence
panel and copy its text.

## Narrating the wait

The ten deploy waves dominate a fresh run. The status line, progress bar and event log show what
has completed; proof and finality can add time after the final wave. The browser test in
[AGENTS.md](../../AGENTS.md#5-run-the-automated-end-to-end-test) automates the WebAuthn path with
virtual credentials, while a real Google or iCloud provider run remains a separate manual check.

## Mock mode

Mock mode needs no authenticator. It works under the Vite dev server (`pnpm prototype:dapp`, or
`prototype:up`) and never in a production build.

| URL | Credential path |
| --- | --- |
| `http://localhost:5173/?mockPasskey` | Simulates create-time PRF outputs; actual strict probe and P-256 publication signatures remain separate calls. |
| `http://localhost:5173/?mockPasskey=noprf-results` | Simulates a provider reporting PRF support without create-time outputs; setup needs a separate PRF request. |


The mock replaces `navigator.credentials` before the app loads. Everything else is real: the page,
the connector, the WebAuthn checks, the Lace recipe, the service, the proof server and the chain.

- A banner reads "MOCK PASSKEY — dev only" and the evidence records `"passkey": "MOCK …"`.
- The mock answers without any browser prompt, so there is nothing to click, but the calls are the
  same as for a real passkey.
- Its credentials, private keys and PRF secrets included, are kept in `localStorage`
  (`passport-dev:mock-passkey:v1`) so that **Log in** works after a reload. A
  discoverable prompt picks the newest credential.
- Use a fresh isolated browser profile for a new mock rehearsal. Retain the old profile
  and its pending IDs; clearing storage is not a recovery path. A mock account does not
  open with a real passkey, or the reverse.
- Never present mock mode as a real passkey run.

## Passkey provider advice

The account and the built-in wallet need the WebAuthn **PRF** extension.

- **Save the passkey in Google Password Manager or iCloud Keychain.** When Chrome asks where to
  save the passkey, choose one of these.
- **Do not choose Chrome's "Chrome profile" store.** It has no PRF. Neither do some security keys.
  The first real run failed this way: the provider reported PRF unavailable, and create was refused
  after the first prompt, with nothing deployed.
- **Select the enrolled credential.** A discoverable picker may list several credentials
  for the site. Provider support and the selected network/account must match. Use a
  separate browser profile for a disposable rehearsal; do not delete an existing
  credential to simplify the picker. It may be the only remaining access path.
- A passkey in another profile or machine can open a known ACC address after it has been enrolled
  in that account and can recover its sealed reader key. The local directory is needed only for
  **Log in**, which discovers the address.

## Troubleshooting

When a step fails, the status line reads `Failed: <code> — <message>`, and the evidence gains an
`error` step with the same code and message. The error texts below are exact.

### UnsupportedAuthenticator at create

> This passkey provider does not support the PRF extension, which the Passport account and the
> built-in wallet need. When the browser asks where to save the passkey, choose a PRF-capable
> provider: Google Password Manager or iCloud Keychain (the "Chrome profile" store and some
> security keys have no PRF). Then create the account again.

When PRF is refused at the initial creation stage, inspect Activity/Audit to confirm
that no deployment has started. Select a PRF-capable provider for a new reviewed
creation attempt. The failed provider may still retain its credential; preserve it
until you have checked which account or pending attempt it belongs to.

A provider that does not say whether it supports PRF is not refused here. If it then returns no PRF
output at the encryption-key prompt, you get the next error, still before any deploy.

### UnsupportedAuthenticator later

> This passkey returned no PRF output. Either it has no PRF support (a passkey saved in the "Chrome
> profile" store, or some security keys), or it is a different passkey from the one this account was
> created with. Choose the account's own passkey, saved in Google Password Manager or iCloud
> Keychain.

It appears at a later PRF prompt: the encryption-key prompt of a three-prompt create, or the
built-in wallet. The most common cause is a stale passkey. In the manual run the wallet's picker,
with no account open, offered the old Chrome-profile passkey. **Fix:** open the account
with its enrolled credential before connecting its wallet, so selection is pinned.
Do not delete credentials or replace a pending account operation to bypass this refusal.

Other `UnsupportedAuthenticator` texts: "The authenticator did not create an ES256 (P-256) key."

### A wrong passkey

> This is not the passkey this account was created with; choose that passkey.

The code is `AccountNotFound`. A prompt that is pinned to the account's passkey (the enrolment
probe, a rotation signature, the wallet's PRF ceremony) was answered by a different credential.
**Fix:** choose the account's own passkey. If you no longer have it, you cannot sign for that
account.

### The wa-json134 profile

> The authenticator does not match the wa-json134 profile: `<detail>`

The code is `UnsupportedAuthenticator`. The detail names what differed, for example mismatched
`clientDataJSON`, authenticator data, RP hash, flags or ES256 signature. The contract accepts one
exact assertion shape. Chromium's known signed GREASE field is retried up to five times without
changing the signed bytes; a different format is refused.

**Fix:** each recognized format retry needs a new review and assertion. After bounded
attempts are exhausted, inspect the operation stage and pending IDs before another action;
multi-transaction setup or rotation may already have effects. A different provider cannot
sign as an existing enrolled credential. An unknown assertion layout requires a compatible
contract/profile before it can authorize an ACC call.

Related: "Passkey enrolment origin mismatch: the page is `<origin>`, the policy is
`http://localhost:5173`." The page was opened at another origin, such as `127.0.0.1`. Open
`http://localhost:5173`.

### UserCancelled

> The passkey prompt was cancelled.

Also "Passkey creation was cancelled." and "No passkey was chosen." The browser may
report the same error when a prompt times out. Cancellation stops the current ceremony;
it does not undo earlier transaction steps. Inspect Activity/Audit and retain any
pending attempt or original transaction ID before deciding the next action. Creation
may leave a credential in the provider even when account setup is incomplete.

### AccountNotFound after a chain reset

The registry is only valid for the chain it was written on. If the localnet's volumes were dropped
(`docker compose … down -v`, or `experiments/acc-0.35/run.sh`, which starts fresh), the registry
still names accounts that no longer exist. **Log in** then fails with one of:

> No contract at `<address>`.

> The account at `<address>` does not hold this passkey.

> This passkey has no live entry on the account.

The code is `AccountNotFound` in each case. **Fix:** verify the original chain identity,
ACC address and enrolled credential. Preserve registries, deployment evidence, journals
and old volumes; archive/reconcile them before selecting fresh scoped state for a new
disposable chain. Do not delete a passkey or unknown intent to repair login.

Two more texts have the same code, for a passkey the registry does not know, or a record that is not
this passkey's:

> No Passport account for this passkey on this network.

> The registry record does not belong to this passkey.

### Other errors you may meet

| Error                                                                          | Meaning and fix                                                                                                                                                  |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProverUnavailable`, after about 10 minutes                                    | The page gave up on the proof. Proofs and deploys share one queue, so a rotation queued behind a deploy can time out. Inspect and reconcile the original operation ID; the service may still be working. Do not replace an uncertain send. |
| `ProverUnavailable` at once                                                    | The service is unreachable, or Docker has too little memory for a P-256 proof (about 13.5 GiB). Raise Docker to 24 GiB.                                          |
| `SponsorRejected`: "deployment limit reached for this service instance"        | The configured admission limit is reached. Inspect its operator policy and original deployment records; do not bypass it by restarting a shared service.                                                                              |
| `SponsorRejected`, other text                                                  | The sponsor policy refused the transaction, or the sponsor failed. A failure at submit may be unknown; reconcile the original transaction and sponsor state before any new send.                                              |
| `ProverUnavailable` or `SponsorRejected`: "service busy: too many queued jobs" | The configured queue is full. A confirmed pre-admission refusal can be reviewed again after capacity returns; retain admitted or unknown IDs.                                                                                                      |
| `ArtefactIntegrity`                                                            | The service's manifest hash is not the one the page was built with. Verify both against the independently trusted binding pin; do not change that pin to match unexpected bytes.                                       |
| `NetworkMismatch`                                                              | The service is on another network than `undeployed`.                                                                                                             |

For ports, Docker memory, the manifest hash and the two-copies error, see the troubleshooting
section of [`apps/README.md`](../../apps/README.md).


## Source preview: review every passkey request

After approving an operation, review each **Passkey request** dialog and choose
**Continue to passkey** to open the password manager. **Cancel operation** or Escape
refuses that access. The page never treats a banner or an earlier prompt as consent
for a later request. This policy is not yet in published RC7.

Account creation first registers a credential, then asks it to verify the ACC
signing format before deployment. These are two different purposes. A provider
that does not return PRF outputs at creation needs a separate unlock. After device
activation, the P-256 arm needs separate signatures to publish sealed viewing-key
envelopes and registrations. Numbered setup reviews explain those later requests;
known signing-format retries need another explicit approval too. Counts vary by
provider and retries, so do not promise one Touch ID prompt.

Cancellation after deployment cannot undo the ACC or earlier publications. Keep
the passkey and original evidence and reopen/reconcile the existing account before
retrying. A matching consented JubJub session still avoids passkey requests for its
scoped withdrawals; critical owner actions retain fresh passkey reviews. See the
[consent guide](../site/consent.md).

## Source preview: custom-token inventory guard (after RC8)

Deposit discovery now labels each configured asset from the existing funding wallet's synced,
spendable unshielded inventory. Empty/unavailable options are disabled without removing ACC
balance or withdrawal controls. Refresh ACC state refreshes availability. A queued backend
preflight prevents a stale discovery observation from entering wallet preparation or deposit.
The existing wallet gets up to five seconds to catch up after a confirmed deposit; an
unsynchronized observation never admits its stale balance or triggers a transfer retry.
Only a typed inventory failure with a persisted no-submit marker and tombstone returns a safe
no-start refusal; unknown and legacy requests retain their original IDs. No automatic mint,
retry, reset or change to RC8 artifacts is included. See the reference funding README for
wire responses, sanitized diagnostics and restart boundaries.

The source-preview reference policy admits 1–64 distinct assets consistently in both services
and the browser. Older balance responses, including failures, cannot overwrite a newer read
or a reopened account’s availability. Inventory reads remain bounded even when subscription
teardown throws.

An unavailable selected deposit asset stays selected with funding disabled; refresh never
switches it to another asset. A current availability-read failure also disables deposits
until a successful refresh, preserving the asset list and withdrawal choices.

## Source preview: signing mode and shared creation scope (after RC8)

Issue [#304](https://github.com/input-output-hk/midnight-passport-sdk/issues/304) adds
validated passkey/JubJub comparison modes to the reference app. Default passkey signing
retains the strict P-256 probe and its two real sealed-publication signatures. Explicit
`?signing=jubjub` uses PRF-only registration: the deterministic Lace authoriser is the
initial registered ACC owner, and activation/publication use software signatures inside
one creation PRF scope. This is a new-account choice, not automatic companion enrollment.

The sign-up consent includes its routine lifetime. A new optional confirmed-creation
handoff adopts derived reader/wallet seed material before that scope exits. Raw PRF and
owner keys are not cached, wallet connection is explicit, and later critical approvals,
scoped grants and original unknown-result fences are unchanged. Generic SDK hosts opt
in to handoffs; the default adapters do not start a cache. Additive WebAuthn registration
and account/browser handoff APIs are source preview, absent from RC8. No contract or
key-recipe change. Software/generated-contract and synthetic browser evidence remains
separate from genuine provider, native proof and released-package qualification.

### Source-preview quality follow-up

Reference endpoints have separate admission, observation and response responsibilities.
Host finality decoding is bounded and schema checked; oversized or malformed responses
cannot confirm an operation. Funding policy and tagged integer parsers bound decimal
text before conversion. The shared audit keeps original IDs and unknown-outcome fences;
no automatic mutation retry, additional passkey request or wallet startup is introduced.
The backend apps participate in the static AST inventory. The native reference
bridge now uses typed v9 contracts and checked retained contexts. Native proof,
provider and production-image qualification remain separate acceptance tiers.

## Typed controller and presentation decomposition

The source-quality follow-up keeps the same screens, actions and consent policy.
`app-model.ts` describes host state/dependencies; entry, device, grant, transfer and
wallet action controllers own their handlers. `ui-state.ts`, `ui-controls.ts`,
`ui-activity.ts` and `ui-cards.ts` separate public presentation and safe DOM updates.
The root still wires receipt capture independently of rendering, exact reviews,
key disposal and the existing background wallet. These are reference app modules,
not additional published SDK packages. See the
[review map](../review/quality-debt-2026-11-10.md) for compatibility and test scope.

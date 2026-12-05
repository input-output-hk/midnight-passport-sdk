# Run the reference demo

The Passport DApp is a **reference application**, not an SDK prerequisite. It composes the browser SDK, a local Midnight chain/indexer, proof and fee-sponsor service, key distribution, and optional wallet-backed funding. Its screens, memory lease, review dialogs, Activity log, and wallet connection are choices made by this host.

The maintained [application setup](https://github.com/input-output-hk/midnight-passport-sdk/blob/sdk-v0.1.0-rc9/apps/README.md) gives the full configuration and exact service options. Use an owned evaluation environment. Installing SDK npm packages does not start that stack, create a passkey, deploy an ACC, or supply a wallet.

## Before starting

- Use Nix with flakes, Docker with at least **24 GiB memory**, about **15 GiB free disk**, and about **8 GiB RAM** for key generation. The first full 52-circuit key build can take tens of minutes.
- Provide a local checkout of the upstream Passport contract at the pinned revision `6458ed5`. Use Chrome or Safari with a passkey provider that supports the WebAuthn PRF extension; a Chrome profile-only credential is refused.
- Check that ports `19944`, `18088`, `16300`, `8787`, `8788`, and `5173` belong to the intended local stack. Preserve existing chain, key, wallet, passkey, and reservation state when resuming a run.
- Check the selected `undeployed` network, `acc-s3r1.1` binding and manifest, public service URL, RP ID, and `http://localhost:5173` origin against independently trusted configuration.

## Prepare and launch an owned local stack

From the SDK repository, run the preflight first; it checks toolchain, Docker resources, and ports without starting services:

```sh
nix develop -c pnpm demo check
```

For a fresh authorized local evaluation with the upstream contract checkout available:

```sh
PASSPORT_REPO=/path/to/passport nix develop -c pnpm demo up
```

The command exports the pinned ACC, compiles or verifies its artifacts, builds the SDK, and starts the localnet, Passport service, browser app, and key service. It reuses a verified key cache on later runs. Open `http://localhost:5173/`; check `http://127.0.0.1:8787/healthz` and `/v1/config` before the first account action. The key service listens on `127.0.0.1:8788`. `--arm jubjub` selects the PRF-derived owner route; the default is P-256. A development mock passkey is available via `--mock-passkey`, but it is not real-provider evidence.

## Optional asset funding

The fee sponsor and asset funding process are separate wallet owners. For a
concurrent browser demo, configure a **distinct, already-funded funding wallet**
using `PASSPORT_FUNDING_SEED_FILE`, plus the protected token and asset allowlist in
the [funding operations guide](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/apps/passport-funding-service/README.md).
The CLI forwards that configuration to `demo up --funding`. Funding then listens
on `127.0.0.1:8789`; its token stays server-side and deposits remain bounded.
The launcher starts the owned stack and page, then waits for funding health
before declaring the demo ready. An early read or temporary backend outage
returns a retryable `503` for an ACC funding read;
**Refresh availability** can read again without submitting another deposit.
After account opening or a confirmed deposit, the source demo keeps checking
current wallet availability with GET reads for up to five minutes while the
funding wallet catches up. It shows the confirmed ACC balance but leaves
another deposit disabled until a synchronized inventory observation arrives. An explicit
refresh or withdrawal read uses a shorter bound. These checks never resend
the previous deposit or replace an uncertain request ID.
In the current source preview, **Fund Passport account** saves one request ID
before the funding wallet starts its proof. The page checks that original's
durable status while the deposit runs. After a reload or an unavailable asset
inventory, **Continue funding** reads the same ID without sending a second
deposit. A pending original may still have been submitted; keep its receipt for
operator reconciliation if the worker stops. This flow is newer than RC9 and
requires separate native qualification before a new release claim.

Both processes otherwise default to the same public standalone genesis seed.
That default is for **one active wallet at a time**, as in sequential CLI
qualification. Do not co-start that shared default for this concurrent recipe.
Keep each wallet's persistent state separate; a token allowlist does not mint or
provision funds. A production ingress also needs its own authentication and limits.

## Optional local .night registration

The [source Midnames demo launcher](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/README.md#register-a-name-and-fund-a-passport-account)
can attach to the shared Ledger 9 node and API v4 indexer. After activating an
ACC, you may return later to **Passport account → Balances → Register a .night
name**. A dedicated local sponsor quotes the registry price and payee; the
browser reviews them before asking the open ACC passkey for a naming proof.
The first send click displays the saved payment terms without submitting; the
second confirmation sends the original prepared claim. **Check original claim**
shows whether this local sponsor has sent it and whether the name is registered.
An expired preparation that the sponsor verifies was never sent can be archived
before a fresh quote. Keep the original receipt until the indexed transaction
and registry binding agree. The reference sponsor holds one original at a time:
a different account receives a busy message at quote time, before the naming
proof. On the next quote request, the sponsor can archive an expired unsent
original or an exact canonically confirmed success and then serve the next
account. An uncertain original still occupies the wallet. Two browsers can use
separate ACCs, but overlapping claim preparations need independent funded sponsor
lanes ([issue #381](https://github.com/input-output-hk/midnight-passport-sdk/issues/381)).
An opt-in **candidate source preview** now starts two separately funded local
sponsor wallets, private journals, and owner-proof hosts behind a localhost
router (`--claim-lanes 2`). A valid first quote binds an ACC and browser cookie to
one lane; reload, preparation, dispatch, and recovery stay on that lane. A lost
first response releases the lane only after all quotes expire and the sponsor
journal confirms no original began. This has synthetic process and two-Chrome
cookie/restart tests. A funded
two-browser native run now registered two paid names to separate ACCs with
one dispatch each after one browser lost its dispatch response. A fresh
read-only reopen and node-finalized binding check passed; the
[redacted receipt](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-browser-local-owner-proof-lostack-20261204.json)
records the local mock-passkey scope. Independent online writers and physical
passkeys remain unqualified.
A [combined local journey](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/evidence/shared-ledger9-two-browser-complete-journey-20261204.json)
continued those same profiles: each ACC received 10 smallest units of NIGHT,
the sender wallet registered DUST, and a payment of 1 smallest unit of NIGHT
by the recipient's name finalized both legs. Fresh browser reads showed ACC
balances 10/10 → 9/11 in the same smallest units; node-finalized checks
matched all six funding and payment transactions and both name bindings.
Do not clear either browser's site data or the sponsor journal.
An expired quote with no prepared transaction or send fence can be retired by
the local sponsor when you choose **Continue registration**. The sponsor archives
an existing balance intent or records a durable refusal if the prepare request
never arrived.
The browser then reviews fresh terms without a separate receipt or retirement
action. A sponsor still processing an intent, or a claim that might have been
sent, keeps the original for reconciliation. An older quote that was refused
before balance can be released without disturbing another occupying original.
The local quote and transaction expire after four minutes. This opt-in path requires a separately
funded name sponsor, pinned Compact 0.35 registry
artifacts, and the standalone local `.night` registry. It does not issue
public `passport.night` names.

A fresh browser wallet also needs NIGHT and a registered output before it can
generate the DUST used for named-send fees. The
[local synthetic-wallet preparation command](https://github.com/input-output-hk/midnight-passport-sdk/blob/passport-acc-prototype/examples/midnames-local/README.md#prepare-a-synthetic-browser-wallet-for-named-sends)
is an explicit operator action after the Passport demo releases its shared
sponsor lease. It records one bounded original transfer for that exact wallet;
it is not an automatic faucet. The candidate page hides ordinary wallet-address
withdrawal because its funding backend refuses those value calls. Its separately
enabled named NIGHT route uses a reviewed withdrawal and ACC deposit.
During the withdrawal's fee preparation, the device wallet may reserve DUST
before it submits any ACC transaction. A returned worker failure identifies a
fixed preparation stage and whether that reservation was explicitly reverted;
if balancing failed before returning a recipe, cleanup is **unknown**. A worker
timeout or disconnect may provide no stage at all. Check the wallet fee state
before another payment. Only a refusal proven before the current owner call's
durable submission callback releases that browser intent; an older no-ID
original or any uncertain dispatch stays fenced for reconciliation.
For a proven current-call refusal, the page displays the fixed fee stage and
cleanup status when the worker supplied them. It never displays the wallet's
underlying exception text.

An optional [Preprod indexer proxy](https://github.com/input-output-hk/midnight-passport-sdk/blob/b40e6eec307f9a83c6ba226f17fb647759fc9095/examples/midnames-online/README.md)
keeps a Blockfrost token on the host for read-only online profiles. It does not
provide the independent second reader or known name-to-ACC mapping required
before this demo enables online naming.


The signed-out screen provides **Sign up** and **Log in**. After account access, use Passport account → Balances / Deposit / Withdraw; the separate Midnight wallet, Audit, and Settings workspaces have their own navigation. The demo shows **Powered by Lace** attribution for its Lace-inspired wallet and passkey experience. Lace remains a separate wallet/host with its own provider policy; this demo does not claim full Lace compatibility.

If an activation submit loses its response, **Log in** with the same passkey
checks the original ACC. A durable marker prevents another activation send while
the first outcome is unknown. Keep that passkey and account record; use
**Sign up** only to create a different ACC.

After the services are healthy, follow [guided scenarios](/demo/scenarios). [Signing and Activity](/demo/signing-activity) explains which behavior comes from the demo and how it records unknown outcomes. For reusable ports and exports, use [Packages and API](/packages/).

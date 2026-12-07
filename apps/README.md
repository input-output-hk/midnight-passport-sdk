# Passport prototype: apps

## Local prototype UX milestone

The [execution map](../docs/prototype/ux-milestone.md) tracks the approved
Settings/Activity/Audit redesign. The local demo composes four navigation workspaces, a
responsive Activity panel/sheet and a dedicated Audit workspace using portable
`account/interaction` models. [The UI guide](../docs/site/demo-ui.md) maps every
action to its new location. **Passport account** now uses **Balances / Deposit /
Withdraw** pages: refresh/shielded reads stay with balances, one transfer form is
shown at a time, and the open ACC/network remains visible. Contract counters are
expandable. Deposit uses the configured demo funding wallet. A local NIGHT proof/balance
failure before the ACC send fence can release the exact reserved request only
after a durable no-ACC-submission marker; the wallet's preparation self-transfer
remains separately inspectable. Later or unmarked failures keep the original ID
pending for reconciliation. Navigation never
starts a transfer or credential request. Form values survive same-page tab and
workspace changes; Settings’ session-target shortcut opens Withdraw. The [optional React host example](../docs/site/react-example.md) uses synthetic
public snapshots only; the optional Lace Wallet reader has separate real-provider
qualification and grants no ACC authority.
These changes are source after RC7; keep existing launch commands and durable
operation state. Optional host renderers must not initiate account actions while
rendering, subscribing or cleaning up a presentation control.

Local source after RC7 adds a read-only **Name service · mock adapter** panel.
It composes `account/names` with an app-owned in-memory `PassportNameService`.
Try `alice.passport.test` or `bob.passport.test`; these synthetic records are
not deployed accounts, require no passkey and never set a transfer recipient.
See [the naming adapter guide](../docs/site/names.md) before replacing the mock.
No registration or naming backend is launched; published RC7 is unchanged.

For the later opt-in Ledger 9 Midnames source preview, use the
[local demo launcher](../examples/midnames-local/README.md#open-the-local-passport-and-midnames-demo).
It attaches to the owner's compatible running stack, or starts an isolated
Passport-owned project from the pinned template when those ports are free.
The launcher verifies a finalized `.night` claim and activated ACC before
enabling the external resolver and named NIGHT control. A fresh chain needs
ACC creation, registry bootstrap, and name claim first; opening the page does
not fund a new sender or submit a payment.
After a confirmed demo deposit or account opening, the Deposit page waits for
up to five minutes for the funding wallet's next synchronized inventory
observation using GET reads.
It keeps the confirmed ACC balance visible and does not send another deposit
while availability is unknown. Explicit refresh and withdrawal reads have a
shorter bound.
When the Passport-owned proof queue fronts a dedicated release prover, it
answers the local browser wallet's `/prove` and `/check` preflights for the
wallet SDK tracing headers without taking a proof slot. The
[two-browser shared-chain receipt](../examples/midnames-local/evidence/shared-ledger9-two-browser-named-night-20261204.json)
records a reviewed named NIGHT send after both accounts were funded and named.
The run used development mock passkeys; an older uncertain original in the
recipient profile remains retained for separate reconciliation.
An isolated Ledger 9 acceptance run at signed `46add31e` exercised the actual
Passport name form with a virtual credential, sponsor quote, owner proof,
reviewed send, lost response and same-profile recovery. Its ACC login connector
supplied an already activated test account; it does not qualify a real passkey
provider or the combined ACC creation ceremony. See the
[redacted native receipt](../examples/midnames-local/evidence/release-ledger9-page-claim-retry-20261120.json).
A later isolated run on signed `e3ec3608` also passed indexed failed-original
release and successful retry in one virtual-credential browser profile. Its
first original was prepared outside the page; the ACC login connector still
used an already activated account. See the
[redacted same-profile receipt](../examples/midnames-local/evidence/release-ledger9-page-same-profile-20261120.json).
A further fresh isolated run at signed `4a6c7642` passed both original
preparations, the indexed failure and archive, and the successful retry through
the same persistent Passport page profile. Its
[redacted two-original receipt](../examples/midnames-local/evidence/release-ledger9-page-two-originals-20261120.json)
still uses a virtual naming credential and an already activated ACC supplied by
the fixture connector; combined account creation and real-provider custody
remain unqualified.

In the opt-in local claim panel, an opened ACC without a confirmed name is
labelled **Passport setup pending**. A suggested name, quote, retained original,
or unavailable registry read keeps that label. Only an exact original check
against the current registry owner and ACC binding shows **Registered**. This
host label does not make name registration mandatory for the SDK account API.

A prototype of the Midnight Passport DApp Connector API and the web app that carries its heavy
lifting. Design: [`docs/superpowers/specs/2026-10-06-passport-dapp-design.md`](../docs/superpowers/specs/2026-10-06-passport-dapp-design.md).

| App                | What                                                                                                                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `passport-service` | Serves the ACC's ZK artefacts (`/zk/acc`), proves with server-side keys (`/prove`), deploys in waves (`/deploy`), sponsors fees (`/sponsor/*`) and keeps the passkey-to-account registry (`/accounts`). It also serves versioned config, binding-pinned artefacts, account hints, job-based prove/deploy and fee routes under `/v1`. It owns the fee sponsor; the optional funding wallet and user's built-in wallet are separate. Binds `127.0.0.1:8787`. |
| `passport-key-service` | Standalone Node container for restoring, verifying and HTTP-serving the pinned ACC keys. It has no sponsor wallet; see its [image and operations guide](passport-key-service/README.md). |
| `passport-funding-service` | Separate wallet-backed process for an authenticated, allowlisted unshielded deposit into a deployed ACC. See its [operations guide](passport-funding-service/README.md). |
| `passport-dapp`    | The harness at `http://localhost:5173`: create and reopen a Passport account with a passkey, and fund the open ACC when launched with `demo up --funding`. Both arms seal a random ACC viewing secret; roster-safe rotation still needs chain-backed sources. The built-in wallet is separate from the ACC. |

## Candidate consent and browser regression

The signed-out entry uses the upstream-inspired **Sign up / Log in** landing with local
Passport artwork and **Powered by Lace** branding. The same create/open/address
controls keep their existing consent and state handling; successful access opens
**Passport account → Balances**. **Demo tools** exposes Audit and Settings while
the landing rail is hidden. No automatic wallet connection, owner enrollment or
JubJub owner unlock follows login. Reviewed login does warm the bounded routine
reader/wallet lease; it does not grant owner authority. See the [UI guide](../docs/site/demo-ui.md).

Active-account **Log in** and known-address opening now combine passkey discovery
and both Lace PRF evaluations in one user-verified credential request, with the
`identify-and-unlock` blocking review. Both sealed-key checks run within the same
short-lived login scope. The demo's optional verified `onAccountOpened` hook derives
a wallet-seed copy and adopts routine reader/wallet material for the reviewed
10/15/30-minute lifetime before that scope ends. Raw PRF copies are cleared; no
authenticated owner lease or wallet connection starts. Other hosts must opt in.
Failed or stale login/adoption leaves routine keys locked. Missing PRF/cancellation refuses without
an automatic second request. Pending setup and actual P-256 transactions may still
need signatures. This is source-only, not published RC7 or measured provider UX.
See [the prompt comparison](../docs/site/passkey-prompts.md).

The demo's navigation and account entry actions include app-owned SVG outlines.
They inherit the host theme and keep visible text labels; no icon library or
branding dependency is added to the SDK packages. See the
[UI guide](../docs/site/demo-ui.md#stable-navigation).

One combined operation/credential review precedes each actual passkey API call;
there is no extra generic dialog first. Creation includes the irreversible
maintenance-retirement acknowledgement in its first review. The `beforeCeremony`
hook pins actual purpose, attempt and RP; the host rechecks the captured lease
before/after approval and immediately before access. Cached routine reads and
wallet connection need no generic modal. Known owner withdrawal/export inputs
join the first actual credential review, with the captured route and exact inputs
checked again before POST/display. A matching scoped-grant transfer has no passkey
call and retains its standalone exact decision. Other late-bound device/grant
reviews remain separate. Retries still need fresh
approval; cancel never rolls back a submitted transaction or clears its unknown
outcome. The capability panel inspects proof plans, not readiness.

Run `nix develop -c pnpm run build` then `nix develop -c pnpm test:demo-browser` for isolated Chromium journeys across both owner-arm selections. This lane needs Chrome but no Docker/provider/live service. It uses the actual UI and mock credential API with synthetic connector/chain/wallet drivers. It owns an ephemeral server and intercepts all requests; it never changes a running demo. See [the use-case evidence map](../docs/site/use-case-coverage.md), [consent guide](../docs/site/consent.md) and separate native/provider recipes.


### Browser diagnostic groups

The default browser command retains all192cases across P-256/JubJub in their
original flow order. For a focused diagnostic, set one explicit arm and
`PASSPORT_DEMO_JOURNEY_GROUP` to `presentation`, `account-actions`,
`scoped-sessions` or `owner-safety`. Standalone groups create their prerequisites
through the UI; their bootstrap time is separate and earns no canonical case
credit. CI requires all eight cells plus an exact receipt-inventory aggregate.
See the [browser evidence guide](../docs/site/use-case-coverage.md#select-one-diagnostic-group)
and [CI policy](../docs/ci.md). Synthetic success does not establish provider or
native acceptance. Current agent commands/state rules are in the
[runbook](../docs/agent-runbook.md); historical guidance remains labelled and retained.

## Documentation

This file documents the reference demo's setup, environment and operation.
For reusable package integration, start with the [library guide](../docs/site/library-guide.md).
For UI flows and composition, use the [demo guide](../docs/site/demo-guide.md) and
[`docs/prototype/`](../docs/prototype/README.md). The demo's dialogs, local lease
policy and wallet worker are host choices, not automatic library behavior.

The [demo use cases](../docs/site/use-cases.md) cover the available browser scenarios.
After connecting the built-in wallet, **Refresh wallet balance** rereads its synced NIGHT,
token and DUST snapshot without another passkey prompt. This is a manual refresh; use it after
receiving an ACC withdrawal. **Refresh ACC state** updates the separate smart account.

## Prerequisites

- **Nix.** Everything runs in the repository's Nix shell (`nix develop`), so no other Compact or
  Midnight stack version on the machine is used. Each script starts with
  [`guard.sh`](../experiments/acc-0.35/guard.sh), which refuses to run outside it.
- **Docker with at least 24 GiB of memory** (Docker Desktop, Settings, Resources). P-256 proofs are
  k = 18 and need about 13.5 GiB each. Set `ACC_MIN_DOCKER_GIB` to change the check.
- **The ACC artefacts**, fetched and compiled with every key (about 12 GB, tens of minutes), as in
  [`experiments/acc-0.35/README.md`](../experiments/acc-0.35/README.md):

```sh
nix develop
export PASSPORT_REPO=/path/to/your/passport/checkout
D=$(experiments/acc-0.35/fetch-acc.sh 6458ed5 | tail -1)
experiments/acc-0.35/compile.sh "$D" full && (cd "$D" && npm ci --ignore-scripts)
export PASSPORT_CONTRACT_DIR="$D"
export PASSPORT_MANIFEST_SHA256=$(shasum -a 256 "$D/contracts/managed/account/compiler/contract-manifest.json" | cut -d' ' -f1)
pnpm install && pnpm build
```

## Environment

| Variable                   | Default                        | Meaning                                                                                                                  |
| -------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `PASSPORT_CONTRACT_DIR`    | required                       | The `fetch-acc.sh` output, the directory holding `contracts/managed`.                                                    |
| `PASSPORT_MANIFEST_SHA256` | required                       | SHA-256 of `compiler/contract-manifest.json`, 64 hex characters (see the manifest pin).                                  |
| `PASSPORT_ARTEFACT_DIR`    | `PASSPORT_CONTRACT_DIR/contracts/managed/account` | Optional absolute real ACC asset directory. The service verifies its complete manifest and selects its compiled-contract, verifier and proof providers together. The supported binding and manifest pins still apply. |
| `MIDNIGHT_NETWORK`         | `local` (set by `prototype:up`) | Selects `CONFIG.local` in the reference wave-deploy code the service reuses; `patch-endpoints.sh` makes that read the `MN_*` variables below. |
| `MN_NETWORK_ID`            | `undeployed`                   | The Midnight network id: lower-case letters, digits and hyphens.                                                         |
| `MN_NODE_URL`              | `http://localhost:$MN_NODE_PORT` (19944) | Node, `http` or `https`.                                                                                        |
| `MN_INDEXER_URL`           | `http://localhost:$MN_INDEXER_PORT/api/v4/graphql` (18088) | Indexer GraphQL, `http` or `https`.                                                    |
| `MN_INDEXER_WS_URL`        | `ws://localhost:$MN_INDEXER_PORT/api/v4/graphql/ws` | Indexer subscriptions, `ws` or `wss`.                                                             |
| `MN_PROOF_SERVER_URL`      | `http://127.0.0.1:$MN_PROOF_PORT` (16300) | Proof server, `http` or `https`.                                                                               |
| `PASSPORT_PUBLIC_NODE_URL` | `MN_NODE_URL` | Browser-reachable node URL advertised by the service. Set when its own `MN_NODE_URL` uses a container-only address. |
| `PASSPORT_PUBLIC_INDEXER_URL` | `MN_INDEXER_URL` | Browser-reachable indexer GraphQL URL advertised by the service. |
| `PASSPORT_PUBLIC_INDEXER_WS_URL` | `MN_INDEXER_WS_URL` | Browser-reachable indexer subscription URL advertised by the service. |
| `PASSPORT_PUBLIC_PROOF_SERVER_URL` | `MN_PROOF_SERVER_URL` | Proof server URL advertised by the service. |
| `PASSPORT_PUBLIC_ZK_BASE_URL` | Service's own `/v1/zk/<bindingId>` | Optional dedicated key service URL. Must be the exact pinned `/v1/zk/<bindingId>` URL; the app independently pins it as `artefactUrl`. |
| `VITE_PASSPORT_ARTEFACT_URL` | Service's own `/v1/zk/<bindingId>` | Demo build-time pin when the dedicated key service supplies browser artefacts. |
| `MN_NODE_PORT`, `MN_INDEXER_PORT`, `MN_PROOF_PORT` | 19944, 18088, 16300 | The localnet's host ports (`infra/localnet/ports.env`); only the defaults of the URLs above.                |
| `PASSPORT_NETWORK_ID`      | `undeployed`                   | Build-time pin of the dapp (read by `vite build`/`dev`) and the e2e: the network the page is bound to. `prototype:up` sets it from `MN_NETWORK_ID`. A service on another network is refused (`NetworkMismatch`). |
| `VITE_PASSPORT_ARM`        | `p256`                         | Browser ACC authoriser arm, `p256` or `jubjub`. `pnpm demo up --arm jubjub` sets it for the dev page. Both modes expose create/open and reviewed sealed-key rotation. |
| `PASSPORT_SERVICE_HOST`    | `127.0.0.1`                    | Service bind address. A non-loopback host exposes the sponsor to whoever can reach it.                                   |
| `PASSPORT_SERVICE_PORT`    | `8787`                         | Service port. The dapp expects 8787 unless `VITE_PASSPORT_SERVICE_URL` says otherwise.                                   |
| `PASSPORT_MAX_DEPLOYS`     | `20`                           | Deploy cap per service process.                                                                                          |
| `PASSPORT_REGISTRY_FILE`   | `~/.midnight-passport/registry.json` | The passkey-to-account registry; the deployed set sits beside it as `registry.deployments.json`, and the v1 hint store is `registry.json.v1`. Kept outside the repository so accounts can be reopened later. Preserve them with their original chain; archive/reconcile unknown work before choosing fresh scoped state. |
| `PASSPORT_SPONSOR_SEED`    | the localnet genesis dev seed, on `undeployed` only | The sponsor wallet's seed. The default is public knowledge and funded on the localnet only; another network requires this or `PASSPORT_SPONSOR_SEED_FILE`. |
| `PASSPORT_SPONSOR_SEED_FILE` | unset | Path to a file containing the sponsor wallet's 32-byte lowercase hex seed. Preferred for the service image; mutually exclusive with `PASSPORT_SPONSOR_SEED`. |
| `PASSPORT_DEMO_FUNDING_ENABLED` | unset | Set to `1` by `demo up --funding`. Enables the localnet-only browser funding route on the Passport service; requires the token and asset policy files described in the funding service guide. |

The service validates its `MN_*` URLs at start-up and compares them with the reference client's
`CONFIG`. `GET /config` and `GET /v1/config` advertise the corresponding `PASSPORT_PUBLIC_*`
URLs when set, or the `MN_*` URLs otherwise. The browser must be able to reach the advertised
node and indexer URLs directly.

### The Midnight stack

One file per stack, `infra/networks/<name>.env`, holds the five `MN_*` values.
`infra/networks/undeployed.env` is the local Docker localnet, with the URLs written out in full
(a test keeps it in step with `ports.env`). `infra/networks/testnet.env.example` is a template
with placeholder URLs for a hosted stack; copy it to `testnet.env` and fill it in. Testnet is
not ready to run: it needs hosted artefacts, a reachable proof server and a real sponsor
(LW-15635). Select a stack with `MIDNIGHT_STACK=<name> pnpm prototype:up` (default `undeployed`).
The script sources the file, starts the Docker localnet only for `undeployed`, and exports
`PASSPORT_NETWORK_ID` for the dapp. The sponsor seed default is localnet-only: any other stack
needs `PASSPORT_SPONSOR_SEED_FILE` or `PASSPORT_SPONSOR_SEED`, or the service refuses to start.
`shared-ledger9` is an explicit, read-only attachment to the designated owner's
`midnight-network` project at `9944/8088/6300`. Before launching, the repo-owned
[`midnight-attach.sh`](../scripts/midnight-attach.sh) checks its node, indexer
and prover versions and indexed block agreement. The launcher neither starts
nor stops shared containers. With no explicit sponsor seed, it uses the local
development chain's public genesis wallet; coordinate exclusive use before
transactions. For other networks, supply a funded wallet through
`PASSPORT_SPONSOR_SEED` or `PASSPORT_SPONSOR_SEED_FILE`. See the [localnet guide](../infra/localnet/README.md)
for the required separate deployment registry, browser profile, pinned Compose
profile and isolated test projects. A successful attach
does not establish that this ACC/prover combination passes a native transaction.
The shared demo watches both its service and page children. If either exits, it
stops the other owned child; it releases the sponsor lease only after a successful
service drain, quiet app ports and a verified final chain anchor. An abnormal
service exit retains the original lease for reconciliation.

The reference client must read the same stack. `experiments/acc-0.35/patch-endpoints.sh <dir>`
(run by `fetch-acc.sh`) rewrites `CONFIG.local` in its `wallet.ts` and the indexer fallback in
`capture.ts` to read the `MN_*` variables, falling back to the ports. Rerun it on an already
patched tree to upgrade an older patch; it is idempotent.

## Running

```sh
PASSPORT_REPO=/path/to/passport nix develop -c pnpm demo up  # pinned export, build, then all services
pnpm demo check          # preflight only
pnpm demo setup          # prepare the ACC without starting services
pnpm prototype:up        # localnet, then service, then dapp; Ctrl-C stops the service and the localnet
pnpm prototype:service   # the service alone (localnet already up)
pnpm prototype:dapp      # the dapp alone, at http://localhost:5173
pnpm prototype:e2e       # in another shell: the automated MVP run with a software passkey
```

`pnpm demo up` is the presenter entry point. It uses the ACC revision and compiler-manifest SHA-256
from the released contract binding, exports the reference source, compiles the keys on first use,
verifies or restores missing keys, installs and builds dependencies, and launches `prototype:up` plus the standalone key service at
`127.0.0.1:8788`. It reuses a compiled tree on later runs. The browser still reads its artefacts
through the Passport service on 8787; the separate key service is available to backend consumers.
Pass `--contract-dir` to reuse a prepared export, `--no-key-service` to skip that service,
`--mock-passkey` for the dev-only mock URL, or `--open` to open the page. The key service verifies
the whole key cache before it reports ready, so even a rerun may pause there. The CLI refuses busy
ports without stopping their occupants. See [AGENTS.md](../AGENTS.md) for prerequisites and the
manual setup path.

`demo up --funding` also starts the separate funding wallet. Supply
`PASSPORT_FUNDING_TOKEN_FILE`, `PASSPORT_FUNDING_ASSETS_FILE`, and
`PASSPORT_FUNDING_SEED_FILE` as in the
[funding service guide](passport-funding-service/README.md), with NIGHT and/or another unshielded
asset held by that separately funded wallet. The concurrent demo refuses the
genesis seed for funding because the ACC fee sponsor already uses it. The page then
shows **Fund Passport account** and an asset selector;
open an ACC before clicking it. The Passport service forwards a fixed deposit of up to 10 smallest
units of the selected asset while keeping its bearer token out of the browser.
The account card reads unshielded NIGHT and test-token balances separately. The button shows the
confirmed balance and keeps a separate request ID per asset across retries.
The launcher starts the owned stack and page, then waits for funding health
before declaring the demo ready. An early read or temporary backend outage
returns a retryable `503` on account balance reads;
**Refresh availability** checks again without starting another deposit.
With funding enabled, **Withdraw from Passport account** uses the account SDK's owner-authorised
unshielded flow. Enter a positive smallest-unit amount and a full `mn_addr_…` user address for the
current network. The page fetches the live ACC balance, rejects an amount above it, then displays
the network, ACC, asset, amount and destination for explicit confirmation before asking for passkey
consent. It logs the confirmed transaction and rereads the ACC balance. The built-in wallet only
reads addresses and balances; receiving an asset there does not give this demo wallet a send button.
After an indeterminate submit error, inspect the live ACC and recipient before trying again.
The signed-out entry offers **Sign up** and **Log in**. There is no Overview
navigation item. Home returns an already-open account to **Balances** without
requesting credentials or resetting its state; in a fresh document it opens login.
If the activation submission loses its response, account creation checks the
original ACC for a confirmed device before reporting failure. A failed setup
after deployment keeps its passkey, ACC address and activation salt; **Log in**
with that passkey reads the same account and finishes confirmed activation or
sealed-key publication. A durable activation-attempt marker prevents a second
submit while the original is unconfirmed; **Log in** keeps checking that original.
Do not select **Sign up** to repair that account.
All four multi-page workspaces use consistent page links in a persistent left rail.
Midnight wallet separates Built-in wallet and Lace Wallet. Audit separates Event log,
Requests & responses and Export JSON. Content and navigation scroll independently;
on compact screens use Menu to open the navigation drawer. Settings uses submenu
pages rather than top-level accordions. **Quick actions**
uses the reviewed login lease or an explicit unlock for 10/15/30 minutes, derives
JubJub grant children without repeated PRF prompts, and keeps critical owner
operations on the fresh-passkey path. A grant still needs separate owner approval;
unlocking alone does not authorize transfers. See [the guide](../docs/site/quick-actions.md).
Activity starts collapsed; its button sits beside the workspace title.
Below the entry actions, expand **Log in with an account address**: paste the public 64-character lowercase ACC address and
choose an already-enrolled passkey. This verifies its live device entry and sealed viewing key
without relying on the local directory hint. It cannot discover an unknown address or recover a
lost passkey. The requested and verified addresses appear in the operation trace.
**Read shielded holdings** opens the ACC's sealed inbox with the active routine reader
(or an explicitly reviewed fresh PRF request) and compares each
coin with the indexer's successful output event, exact Merkle index, and recorded ACC spend events.
Only still-unspent coins appear with public color, value and inbox position; the page and exported
log omit the viewing secret and coin nonce. This is separate from the unshielded balance shown in
the account card. A localnet shielded deposit is needed to populate the panel; the funding button
deposits unshielded assets. The panel clears after a later account action and requires a fresh read.
**Refresh ACC state** rereads live account counters and, with funding enabled, unshielded ACC
balances without another passkey prompt.
**Read grant roster** shows the live grant generation, nonce, public IDs and active/revoked status
from one ACC chain snapshot. **Recover pending grants** checks encrypted openings staged in this
browser against live commitments and resumes their sealed publication; unsettled IDs remain in
the operation log. Recovery/publication and sensitive opening export are critical
operations requiring fresh passkey approval, even under an unlocked full owner.
Public roster reads need no passkey. These actions do not create a grant or authorize
a grantee spend.

To add a second sealed device, open the demo in another browser profile at the same `localhost`
origin. Put the owner ACC address in **Open by ACC address** and select **Prepare joining device**.
That browser creates a new passkey and displays public handoff JSON plus its SHA-256 fingerprint.
Copy the JSON to **Joining device public handoff JSON** on the owner browser. Select **Read device
roster**, then **Enroll joining device**. Compare the fingerprint on both screens before consenting
with the owner passkey. The page confirms the enrollment transaction and checks the new commitment
in the live ACC roster. On the joining browser, use **Open by ACC address** with its new passkey.
The handoff contains only ACC address, network, binding, public reader/authoriser keys and the P-256
WebAuthn policy. If delivery is interrupted, reread the roster and reopen with the joiner; a
confirmed entry is authoritative. Retry enrollment only if the entry is absent, using the same
joiner public handoff. This browser retains openings for grants it issued in an encrypted local
journal bound to its passkey PRF. An active read grant whose opening is absent in this browser
blocks enrollment. For removal, copy the full target commitment from **Read device roster** into
**Device commitment to remove**, compare the displayed epoch and roster in the confirmation, then
sign. The SDK verifies and reseals every surviving reader and active read grantee before it removes
the target. If any opening or holding cannot be verified, removal stops. The operation spans
multiple transactions; after an uncertain result, inspect the live roster and inbox before
retrying. Clearing browser storage loses the local grant openings.

Choose **Audit → Requests & responses** to inspect the chronological public-field
trace. **Event log** and **Export JSON** have their own Audit pages. **Copy full log** includes that trace, Passport events (including deploy waves), account
state and built-in wallet addresses and balances; raw transaction bodies and secret material are
excluded. Start a fresh page session before create/open if you need the complete sequence.

The standalone key service defaults to all 52 circuits. For a smaller JubJub owner cache, set
`PASSPORT_KEY_PROFILE=jubjub-owner-v1`; its `/v1/profile` endpoint lists the ten available circuits.
Set `PASSPORT_KEY_CORS_ORIGINS` to comma-separated browser origins when serving an application such
as Lace. The [key service guide](passport-key-service/README.md) describes the cache and HTTP paths.

`prototype:up` checks, in order: the Nix toolchain, the two required variables (and that the hash
matches the manifest on disk), Docker memory, and that ports 19944, 18088, 16300, 8787 and 5173 are
free (for another stack, only 8787 and 5173, and no Docker). If one is taken it names the occupant (container or process) and exits; it never stops
anything for you. `bash scripts/prototype-up.sh --check` runs only the port check. It then starts
the node and proof server, waits for block 2 (the indexer's SPO client fails on a chain still at
genesis), starts the indexer, then the service, then the dapp. On exit it stops only the containers
it started and leaves their volumes, so a rerun resumes the same chain. For a fresh
disposable environment, select a new owned project and scoped state. Preserve the old
volumes, registries and original unknown intents; do not delete them to repair an error.

Open `http://localhost:5173` in a browser with a platform passkey. `prototype:e2e` writes its
evidence to `experiments/acc-0.35/results/x8-dapp-e2e.json`.

**No authenticator?** Under `pnpm prototype:dapp` (Vite dev only), open
`http://localhost:5173/?mockPasskey`. A dev-only mock (`src/dev/mock-passkey.ts`) replaces
`navigator.credentials` before the app loads, so the real UI path runs end to end: a WebCrypto
P-256 key, `wa-json134` assertions (37-byte authenticator data, flags UP+UV) and PRF as
HMAC-SHA256 under a random per-credential secret. The default fixture returns both
PRF results at create, so P-256 setup needs registration, its compatibility probe
and the two actual publication signatures, without another PRF request.
`?mockPasskey=noprf-results` returns only `prf.enabled` and adds one PRF request.
These are mock API-call budgets, not measured Google/iCloud sheet counts.
Its credentials, private keys and PRF secrets
included, are kept in `localStorage` (`passport-dev:mock-passkey:v1`) so that "Open with passkey"
works after a reload; a discoverable prompt picks the newest one. The page shows a "MOCK PASSKEY —
dev only" banner and the evidence records `"passkey": "MOCK …"`. Production builds do not contain
the mock. `pnpm --filter passport-dapp test` checks it against `browserPasskey`'s enrolment probe
and `assertionMaterial`.

## What to know

- **Save the passkey in a PRF-capable provider: Google Password Manager or iCloud Keychain.**
  The account and the built-in wallet need the WebAuthn PRF extension. When Chrome asks where to
  save the passkey, do not pick the "Chrome profile" store: it has no PRF, and neither do some
  security keys. Create asks for PRF and refuses, right after the first prompt and before
  anything is deployed, any provider that does not confirm it (`UnsupportedAuthenticator`, "choose
  a PRF-capable provider").
- **Passkey prompts vary by provider and account state.** Create first makes a credential and
  checks its signing profile, then obtains a PRF reader key and publishes two sealed entries with
  P-256 signatures. Open starts with a discoverable passkey picker, then uses the PRF to open the
  live ACC envelope. A resumed create may need more signing prompts to publish missing entries.
  Subsequent prompts are pinned to the account credential (`allowCredentials`). The enrolment
  probe checks the `wa-json134` material; PRF cannot share that assertion because its extension
  data would change the signed profile. PRF outputs remain in memory only and are zeroed after use.
- **No PRF at a later prompt.** If the wallet's PRF ceremony gets no output, the error says the
  passkey has no PRF, or is a different passkey from the account's: choose the account's own
  passkey, saved in Google Password Manager or iCloud Keychain.
- **Reopening checks the directory.** The directory is only a hint. `openAccount` uses a record only
  when the passkey you picked owns the record's key, a contract exists at its address, and that
  contract holds the passkey as a device. Anything else is `AccountNotFound`, which after a chain
  reset usually means a stale directory (see Troubleshooting). The demo can discover an old
  deterministic-key hint, but the current sealed-key browser composition refuses it until a
  migration path exists. For disposable localnet accounts, create a fresh passkey and account.
- **The ACC secret is random and sealed.** The passkey PRF root derives a network-specific X25519
  reader key under `lace-passport:reader:v1`, while the ACC's random viewing secret determines
  `enc_key`. The browser publishes a type `0xd1` device envelope and P-256 type `0xd5`
  registration with the passkey's WebAuthn policy. The wallet seed remains independent. The account
  API can rotate this secret or remove an enrolled passkey with live-reader, chain-backed holding
  and grant-target checks. The page supplies those sources and asks for a live-roster review before
  rotation. A missing device registration or read-grant recipient stops rotation before the key
  changes. See
  [`docs/prototype/keys.md`](../docs/prototype/keys.md).
- **Shielded holdings reads use a chain-backed source.** The browser checks the ACC output event,
  exact Merkle index and successful ACC input nullifiers before displaying an opened coin. If the
  indexer cannot provide any of these, the read fails closed. An already-spent output is omitted.
- **P-256 enrollment needs host discovery.** The account API can deliver a sealed key and add a
  second live P-256 device. If read grants are active, the host must supply verified holdings and
  complete grant targets so the account rotates its viewing and roster keys and reseals every
  grantee before giving the joiner a fresh key. The joining host can call
  `openAccountAt(address)` with its enrolled passkey. The demo exposes **Open by ACC address**;
  the cold-first path verifies the authentic sealed registration and live device before opening.
  It does not recover a lost passkey or discover an unknown address.
- **The service binds loopback** (`127.0.0.1`). CORS lets only the dapp origin read its answers,
  which on its own does not stop a cross-site page from sending a request. So the service also
  answers `415` to any POST or PUT whose `content-type` is not `application/json` (that forces a
  CORS preflight, which only the dapp origin passes) and `421` to any `Host` other than
  `127.0.0.1`, `localhost` or `[::1]` at its port, or `PASSPORT_SERVICE_HOST` when set (DNS
  rebinding).
- **Sponsor policy** (spec section 4.3):
  - _Calls only._ `/sponsor/balance` balances only a standard transaction whose every contract
    action is a call.
  - _Deployed accounts only._ Each call must target a Passport account this service deployed and
    that is registered on its network in the v1 directory or legacy registry. Deploy and maintenance actions are refused.
  - _Fee-only._ No unshielded offer, no Dust action and no shielded offer, and no non-Dust
    imbalance in any segment.
  - _Deploy cap._ At most `PASSPORT_MAX_DEPLOYS` requests through `/deploy` and `/v1/deploy`
    combined per service process, failures counted, then `429`. The count resets on restart.
  - _First arm._ `/deploy` accepts `firstArm: "p256" | "jubjub"` and installs that arm's verifier keys
    first. Omitted `firstArm` retains the prototype's P-256 behavior. The browser selects P-256
    by default or JubJub through the CLI's `--arm jubjub` option.
  - _Grant publication._ Both account arms can issue and recover staged grants through host ports,
    settling sealed bookkeeping and read seals. The demo supplies a browser-local encrypted
    journal and live commitment readers. It exposes reviewed fixed-recipient unshielded spend
    grants, opening export/import, grantee spending, roster reads and recovery. The journal has
    authenticated pending/published status; legacy records are rechecked during recovery and upgraded
    on confirmed publication. It has no backup or cross-device synchronization; exported openings contain grant capability data
    and must be shared only with the intended holder.
  - _Grant revocation._ The page exposes selective revocation and revoke-all, with live roster
    confirmation. Read grants require rotation and complete surviving reader/grantee openings;
    unavailable openings refuse the operation. The page does not exercise Lace's hosted signer.
  - _Viewing-key rotation._ **Rotate sealed viewing key** reviews the live device count, verified
    holdings and active read grants before confirmation. The connector supplies chain-backed
    holding and grant sources and checks settlement. An empty inbox batch cannot validate the
    viewing key, so account opening requests an actual sealed entry.
  - _Read-grant delivery._ The reusable package can issue read grants and reseal their viewing
    capability during rotation. The demo's grant-issue form creates spend-only grants. Existing
    read grants can be preserved only when their complete openings are available to the host;
    otherwise rotation refuses before submission.
- **Manifest pin (R18).** The dapp bakes `PASSPORT_MANIFEST_SHA256` in when Vite starts and checks
  the service's `/v1/config` against it, refusing a mismatch (`ArtefactIntegrity`). It is never read
  from the service, which could otherwise vouch for its own tampered artefacts. The service
  verifies the same hash and every listed file at start-up. Changing the artefacts means
  restarting both.
- **Built-in wallet.** The browser's owned Worker hosts `HDWallet.fromSeed`, wallet
  subscriptions and synchronization. The page exposes its read-only descriptor as
  `window.midnight.devwallet`; Node probes use the direct runtime. The seed is derived
  from the passkey's root output, separately from the random sealed ACC viewing secret.
  Matching reviewed routine access can supply the seed without a new PRF request.
  This is the demo's evaluation wallet with a read-only public connector and
  a separate internal guarded NIGHT deposit path, with external-wallet
  provider selection and qualification. Without PRF it fails with
  `UnsupportedAuthenticator`: there is no fallback seed, so it never opens a different, empty
  wallet, and the web app never carries the genesis (sponsor) seed. The ACC flows do not depend
  on the wallet: fees are sponsored.

## Production requirements (not built)

Authenticated sessions (a signed-in passkey or a dApp credential) on `/v1/prove-tx`, `/v1/sponsor/*` and
`/v1/deploy`; per-client rate limits; spending caps per client and per day on the sponsor; proof of
possession on `PUT /v1/accounts`; a per-job timeout on the proof queue; durable deploy counters (the
cap resets on restart); TLS in front of the service; and the indexer and node endpoints pinned at
build time, like the manifest. Today the browser takes them from the service's `/v1/config`, so a
compromised service could fake the ledger that `openAccount`'s checks read.

## Troubleshooting

The packaged JubJub grant source is `createMidnightGrantSource` in
`mn-passport-adapter-midnight-js`. A host supplies the pinned ACC binding, same-network public-data
provider, and durable read-key openings. It reads the live grant map and checks opening hashes for
viewing-key rotation. The standalone demo wires a browser-local encrypted opening store
and reviewed grant issue/export/import/spend/revoke/recovery controls in Settings → Permissions.
An opening created elsewhere remains unavailable unless explicitly imported or reconstructed
through the supported verified bookkeeping path.
Grant issue also reads the roster's auth nonce and refuses a change after signing, before it
stages an opening or submits the circuit.
The owner flow now names the creation lock choice and full grant context in its key-session
descriptor for hosted signers; the demo's local passkey authoriser ignores that display metadata.

- **A port is taken.** The preflight names the container or process. The Passport localnet
  publishes the node, indexer and proof server on host ports 19944, 18088 and 16300
  (`infra/localnet/ports.env`), so it runs beside another localnet on the Midnight defaults
  (9944/8088/6300). Identify the owner before acting: reuse a healthy intended stack or
  select free ports for your own. Never stop an unrelated session. To move your stack, edit `ports.env` and the URLs in `infra/networks/undeployed.env` together.
- **`localhost` or `127.0.0.1`.** Open the dapp at exactly `http://localhost:5173`: the passkey's
  relying party and the ACC's origin binding are tied to that origin, and `127.0.0.1` will not
  work. The service listens on `127.0.0.1` only. If the browser or Node resolves `localhost` to
  `::1` first and fetches to `http://localhost:8787` are refused, start the dapp with
  `VITE_PASSPORT_SERVICE_URL=http://127.0.0.1:8787`.
- **`guard:` errors.** You are outside the Nix shell. Run `nix develop`.
- **`two compact-runtime copies are loaded`.** The dapp imports the generated `acc-s3r1.1`
  module through `#acc` from `mn-passport-contract`. That package pins the same
  `compact-runtime` peer used by midnight-js. Run `pnpm --filter passport-dapp test` to check
  runtime identity offline. The service still reads its contract artefacts from
  `PASSPORT_CONTRACT_DIR`.
- **`ProverUnavailable` after about 10 minutes.** The dapp gives up on `/prove` after 10 minutes,
  but proofs and deployments share one queue on the service. A rotation queued behind a `/deploy`
  (10 waves) can time out while the service keeps proving it. Inspect the original operation
  stage, request/job ID and service logs, then reconcile the same intent. A client timeout does
  not prove that no transaction was sent and must not trigger a replacement send.
- **Indexer requests fail in the browser.** The page queries the localnet indexer at
  `http://localhost:18088` from `http://localhost:5173`. Whether the indexer sends CORS headers has
  not been checked yet; look for a CORS error in the browser console before suspecting the
  connector.
- **Docker has too little memory.** Reserve at least 24 GiB before starting new proof work. Coordinate any engine restart with other stack owners; do not restart Docker as routine test cleanup. `/prove` otherwise
  reports `ProverUnavailable`.
- **Manifest hash does not match.** Compare the selected binding, compiler and artifact bytes with the independently trusted
  manifest pin. Do not change the trusted pin to match unexpected output. Restore the matching
  verified cache or use the canonical `compile.sh` invocation in a separate fresh build.
- **The service exits at start-up.** Its first line says why: usually missing artefacts or a
  hash mismatch.
- **Stale directory after an intentional chain reset.** Hint stores describe their original chain. Ordinary restarts preserve the chain volumes and accounts. After a deliberate fresh-chain reset, archive and reconcile the old registry, `registry.json.v1`, deployment log and transaction evidence before selecting fresh state. Do not delete registries, journals or unknown IDs to repair failed authentication or a timeout.

### Local durability milestone

The browser demo now falls back from its encrypted local grant journal to complete
published grant/object records using the selected original reader. It checks the
trusted origin and live commitments; missing, conflicting or inaccessible openings
remain refused. Another enrolled device need not possess the issuing reader's
grant opening. Full staged-opening export still requires the original journal.

Owner buttons continue to use the default account API. After an interrupted owner
mutation, reconcile the original transactions before retrying. Hosts can integrate
the new opt-in durable API, protected storage and authoritative/fenced submission
receipts using [the durability guide](../docs/site/durability.md). A browser reload
is not proof that a pending transaction failed. No remote deployment receipt service
or new backup/import UI is implied.

### Opt-in durable host RPC (RC7 preview)

The Node service can enable an authenticated host mutation route with
`PASSPORT_HOST_MUTATION_DIR`, `PASSPORT_HOST_MUTATION_KEY_FILE` and
`PASSPORT_HOST_MUTATION_TOKEN_FILE`. All three are required; use independent private
32-byte hex key/token files and retain the private journal mount across restarts.
The token belongs in the trusted wallet/host, never in a public `VITE_*` setting or
operation log. No existing sponsor/funding keys are reused or replaced.

The new `remoteHostMutationPorts` opt-in composition resumes the original saved
deployment and wave bytes. Default demo owner buttons are not migrated. Unknown
submissions, expired dispatches, missing constructor outputs and mismatched state
remain refused. See the [engineer guide](../docs/site/host-durability.md) for setup,
RPC, composition and offline-versus-live qualification limits.

### Built-in wallet lifecycle qualification

A stopped built-in wallet rejects existing API handles, late balance results and
new connections. Reconnect by creating a new instance with the existing approved
key source; stopping does not change the derivation recipe. Logical connection
status does not prove a fresh indexer connection. The opt-in `pnpm qualify run
wallet-reconnect` diagnostic and `survivor-reconnect` lifecycle suite check the actual
wallet composition against an owned standalone indexer outage and a fresh incoming
NIGHT credit. See the [live runbook](../docs/site/live-qualification.md#enrolled-survivor-and-wallet-reconnect).
These Node/software-fixture cases do not qualify real passkeys or seed-loss recovery.


### Opt-in durable host jobs (RC7 preview)

On top of the three host-mutation settings above, set `PASSPORT_HOST_JOB_DIR`,
`PASSPORT_HOST_JOB_KEY_FILE` and `PASSPORT_HOST_JOB_TOKEN_FILE`. Use distinct,
non-nested private journals and four independent private key/token values, separate
from the sponsor seed. Optional bounds are `PASSPORT_HOST_JOB_MAX_JOBS` (128),
`PASSPORT_HOST_JOB_MAX_ACTIVE` (8), `PASSPORT_HOST_JOB_EVENT_LIMIT` (32), and
`PASSPORT_HOST_JOB_COMPLETED_TTL_MS` (600000). Partial configuration fails startup.
`/healthz` advertises `hostJobs`; no token or private path is returned. The default
demo keeps its existing owner ports.

Jobs and direct host RPC share one executor, sponsor queue and process-local
deployment budget. Legacy/v1 sponsor balance/submit calls also use that queue.
SIGINT/SIGTERM drains HTTP, accepted jobs and queued wallet work; a 30-second
deadline exits nonzero with original-ID/journal retention guidance. The deployment
cap resets on restart; unknown work is never automatically replaced. For images,
retain both writable journals and mount four independent private files read-only
for the service UID. Published RC5 lacks this source feature.

[Engineer runbook](../docs/site/service-jobs.md) covers the low-level client,
`remoteHostJobPorts` owner composition, explicit recovery, resource bounds and
real HTTP/killed-process E2E commands. These tests use synthetic chain drivers,
not native proofs or real passkey providers. Legacy callback jobs remain volatile.

The opt-in public signer qualification harness is documented in
[`consumer-integration`](../docs/site/consumer-integration.md#public-source-signer-handlers).
It does not change the demo's default signer or enable unsupported hosted withdrawal/rotation
consent. An authorising-only new device still needs a separately supported reader-delivery flow
before it can view shielded holdings. Native acceptance requires an exact-source receipt.

Shielded deposit recovery is a next-candidate library composition with protected host storage and
read-only original sender/finality evidence. The demo funding service still exposes unshielded
deposits. No new service, wallet, token, policy or environment variable is enabled by that library
change; see [the recovery contract](../docs/site/shielded-deposit-recovery.md).

### Redacted HTTP diagnostics

The shared server exposes the optional `onRouteError({ status, headersSent })` configuration
callback (synchronous or async; failures are isolated and never awaited). Unexpected failures return generic `500` JSON; no raw exception is exported. After
headers are sent the response is destroyed, so clients reconcile uncertain original mutation IDs
rather than interpreting an incomplete stream as proof that nothing was sent. See the service
engineer guide for origin-form request-target rules.

## Source demo increment: consented JubJub sessions

After opening/funding an ACC, set the withdrawal asset and recipient. Under
**Settings → Sessions → Configure a new session**, choose 10/15/30 minutes and caps, then approve the
exact scope and fresh owner passkey ceremonies. Matching unshielded withdrawals
use the PRF-derived child without another credential access. Owner administration
and outside-scope spending still require fresh passkey consent. Hiding the tab,
reload, expiry and local lock dispose the signer; only chain expiry/revocation
ends copied authority. Public checkpoint metadata retains unknown submission
fences across reloads; never clear it to replay a transfer. No session private
key or grant opening is persisted.

The **Current session** card reports retained scope separately from draft target
and limit inputs. Exact public IDs and the recorded UTC deadline stay under
details; unknown outcomes still require reconciliation. Separate local Lock and
on-chain Revoke cards explain their different effects. Settings action cards,
capability/name form fields and external Lace balance facts use the same readable
spacing; no credential count, signer policy or SDK package export changes.

See [session setup and threat model](../docs/site/jubjub-sessions.md). The feature
is a source preview after RC7, not a change to published RC7 artifacts. Browser
journeys cover software credentials, actual session signing and synthetic chain
effects; native proof/provider qualification remains separate.

Session-enabled authenticated/value actions require browser Web Locks and serialize
same-origin tabs in one browser profile. Public reads and immediate local Lock
remain available. Unknown issue/spend/revocation records have independent public
operation UUIDs; stale display writes cannot erase them, and settled records stop
old tabs reopening completed fences. Never clear these records to retry an effect.
Cross-device coordination and durable operator reconciliation remain host concerns.

### Isolated native session qualification

`pnpm qualify plan consented-sessions-native` documents the opt-in session lane.
See [the review map](../docs/review/native-sessions/README.md) for the exact command,
source/key/readiness guards, private evidence and owned cleanup. It allocates fresh
ports 19964/18108/16320 and preserves retained/default localnets. Do not replay a
failed/unknown run. Source `b5eeff8` passes the declared both-arm software/native
profile; see its receipt for exact cases and observation recovery counts. Browser
consent, real providers and released artifacts remain separate tiers.


### Optional external Lace Wallet (local source)

See [the source connector guide](../docs/site/lace-wallet.md). Settings → Wallet
connections explicitly discovers/selects/reviews a public connector advertisement.
Only address/unshielded balances are read, in a separate external-wallet card.
No ACC permission, recipient autofill, signing or transfer follows connection.
Forget invalidates locally; extension permissions must be managed in the wallet.
The new adapter-browser/wallet subpath is absent from published RC7. Both-arm
synthetic browser cases qualify UI refusals, not an installed Lace extension.


### Authenticated full owner (local source)

Open the ACC, then Settings → Quick actions → **Unlock account**. Approve the pinned
PRF unlock and, on first P-256 use, explicit companion-owner enrollment. The stable
JubJub key uses Lace PRF output one and has full on-chain owner authority. The demo
requires fresh, credential-pinned PRF approval before each critical reviewed
operation, matching both owner and reader against the captured lease. This includes
owner transfers, administration, permission changes and sensitive opening recovery
or export. Multiple internal calls in the same operation share that approval; it
neither renews the lease nor permits fallback after expiry. Exact operation reviews
remain. This host rule supersedes the earlier all-owner-operations reuse policy; it
does not constrain a copied full-owner key on-chain.
**Unlock reading only** retains the earlier limited cache/grant behavior described
above. Local timeout is not removal of the durable full owner; a connected built-in
wallet also has a separate lifetime. Preserve pending enrollment markers and original
Audit IDs; no automatic replay after uncertainty. See
[owner authentication](../docs/site/authenticated-owner.md). Source-only preview;
no new provider/native/full Lace or published-package acceptance.

## Local-source package quality increment

The built-in wallet runs its SDK, HD derivation, indexer subscriptions and dust
sync in a dedicated browser worker. The page owns passkeys, consent and UI state;
stop terminates only its worker and rejects late reads. Node wallet probes use the
same runtime directly. No owner-key persistence or wallet spending is added.

Run `nix develop -c pnpm run test:background` for isolated Chromium worker and real
IndexedDB contract checks. Wallet CPU/balances are synthetic; a separate case
imports the actual SDK in a worker without opening a network wallet. This lane
never contacts a running demo. Full UI journeys remain `test:demo-browser`.
See [quality strategy](../docs/site/quality.md), [secret custody](../docs/site/secret-storage.md)
and the [local backlog](../docs/review/sdk-quality/README.md).

NIGHT readiness is independent of shielded/DUST progress. A pending DUST read no
longer holds the wallet action open: it has a separate status and timestamp, with
shared in-flight reads and stale-result fences across refresh/reconnect. DUST
failure does not hide a ready NIGHT balance. The browser journey deliberately
holds DUST pending and checks NIGHT plus usable wallet controls before releasing it.

The local named NIGHT preview uses the selected device wallet to pay the Dust fee
for an ACC withdrawal. A wallet-held NIGHT output must first be registered for
DUST generation: connect the built-in wallet, fund its displayed unshielded
address with enough NIGHT for the local network's fee model, then choose **Enable
DUST generation**. That action shows a separate review, saves the original
registration identifiers before dispatch, and checks finalized-chain inclusion.
If its outcome is uncertain, the saved original blocks another registration until
it is reconciled. Wait for a positive DUST balance before starting a named send.
The ordinary fee-only sponsor still refuses value-bearing unshielded offers.

### Opt-in job transport source follow-up

The default demo continues to use its existing transport. Hosts explicitly using
`remoteHostJobs` get bounded native JSON replies, discarded-body cleanup and
`void | Promise<void>` snapshot observers supervised by the caller's existing
deadline. A failed observer stops observation, not accepted durable work. Retain
original IDs and use explicit same-intent recovery. The service-owned queue now
matches its active capacity; injected shared queues keep host-owned backpressure.
Read the [job contract](../docs/site/service-jobs.md#source-preview-bounded-observation-and-admission).

### Source-only isolated lifecycle qualification

The opt-in `host-job-lifecycle-isolated-native` lane uses fresh owned containers and
state on ports 19964/18108/16320 with service 18798, independently of the running demo.
Its closed descriptor and stable native lease refuse endpoint/fixture substitutions
and concurrent qualification. Read the [qualification runbook](../docs/site/qualification.md#source-preview-isolated-populated-host-job-lifecycle)
for fresh-root requirements, signed frozen source/dependencies/key hashes, work and
cleanup deadlines, exact-owned cleanup and retained failure/unknown evidence.
Fake-stack tests are cheap guard coverage; they do not constitute a native run.
Never restart the user's stack or delete archived volumes/leases to run this lane.

For reusable contracts, start with [Library integration](../docs/site/library-guide.md)
and [Account keys and recovery](../docs/site/account-keys.md). For this application's
consent, worker and memory-lease choices, use [Demo composition](../docs/site/demo-guide.md).
Public circuit artifacts and their HTTP cache are documented in the separate
[proving-artifact guide](../docs/site/keys.md).


### Source hardening: request and holding identity

Reusable durable APIs pin the original invocation ID, signal/callback and explicit
cancelled-resume choice across asynchronous work; a different journal document
refuses before approval or writes. The Midnight holding source keeps owned coin
bytes from commitment through qualification, with isolated callback/return copies.
See [durability](../docs/site/durability.md#source-preview-pin-one-invocation) and
[holding ports](../docs/site/api.md#ports). The demo's default buttons still use its
existing account/consent composition; these library changes do not silently enable
durable mode, reconnect wallets or change approval policy. Native runs require a
matching frozen source receipt; synthetic tests alone do not qualify them.


### Library hardening versus demo composition — local source

Read the separate library and demo entry guides. Versioned proof/deploy clients
now bound total observation, and raw durable ports retain original-ID uncertainty
without POST replay. These are library transport contracts; they do not make the
default owner buttons durable or install a login/session policy. Generic V1 result
size and legacy synchronous sponsor behavior remain separate limits. P-256 grant
revocation uses typed internal phases with unchanged live checks/fresh approval.
The later extraction is not qualified by an earlier frozen native receipt.
Examples are strict-checked; the worker entry also has an exact-source execution
regression. Preserve all pending journals, account records and user service state.


### Library transport and installation checks (source after RC7)

The reusable V1 sponsor now bounds the whole observation only when an explicit
valid timeout is configured; the unset branch and legacy clients retain their
existing behavior. No POST is automatically retried. A timeout does not prove
that a value transaction was not submitted. Read the library HTTP client map in
`docs/site/service.md`; these are adapter contracts, not a change to demo wallet
or account authority. `docs/site/library-guide.md` identifies each persistence
owner separately from demo memory leases and journals.

After preparing all nine matching local tarballs in a fresh external application,
`scripts/consumer/installed-quality.mjs` checks installed declarations, actual
public-module imports and input hashes. It does not install or publish; follow
`docs/site/quality.md` for the required bundle/lock pins and output path. Keep
local installed-source results separate from released RC7 and native/provider
evidence. The demo remains one composition of these libraries.


### Funding-client intent ownership and browser timing (local source)

`remoteFaucet` now validates and captures the original deposit request before fresh
credentials, keeps its original ID for the wire and confirmation, and returns owned
validated receipt fields. Only an explicit timeout bounds credentials through body
observation; it never retries or invents an ID. See the library funding contract in
`docs/site/service.md`. An observation failure still needs original-ID
reconciliation. After an operator verifies an uncredited local request and
tombstones it, the proxy forwards only the exact reconciliation receipt. The
browser clears that old ID on the next click; another click starts a new deposit.

Synthetic browser receipts now include monotonic setup, per-arm, checkpoint and
cleanup timings, plus owned page/context counts. Checkpoint intervals include
intervening UI setup and actions; they are not isolated test durations. All cases
and consent assertions still run by default. Scheduling changes require measured
groups and exact coverage inventory; timing data alone is not a CI speedup.


### Library hardening and demo qualification (local source)

The reusable background port now observes failed async teardown without delaying
pending read rejection; the demo still owns its worker and UI lifecycle. Library
contracts live in `docs/site/background.md`; demo wiring is in the demo guide.
Grant bookkeeping now rejects missing required JubJub seal pairs before signing;
publication recovery keeps the original staged grant, never a replacement issue.
Read the API/grant-recovery guides before implementing a custom sealing adapter.

The opt-in installed-crypto tool checks six software/generated-contract cases on
an already prepared nine-package consumer. Follow `docs/site/quality.md` for exact
manifest/lock pins and fresh retained output. It does not start this demo, a wallet
or a proof stack; source tests, installed bytes and native/provider evidence remain
separate. No new release or deployed documentation is implied by local checks.


### Next-preview owner approval and duration

The shared routine/full-owner unlock control defaults to **10 minutes**; 15 and
30 minutes require selection. The separate scoped-transfer grant retains its own
expiry control. Full-owner unlock uses the existing blocking review to disclose
that code with page-memory access could copy the owner key and bypass UI approval;
local lock/expiry does not revoke copied authority. Login remains owner-free.
Fresh critical approval uses the RP scope captured by the original lease; expiry,
renewal, changed credential or replaced review refuses without another signer.
The reference connector remains localhost-pinned; real providers and deployment
origins require their own acceptance. See the authenticated-owner and consent guides.

<span id="source-preview-funding-inventory-after-rc8"></span>

### RC9: funding inventory

The reference funding service checks its existing wallet's spendable unshielded inventory
before any preparation/deposit, allowing up to five seconds for unshielded catch-up after
a confirmed deposit. It never retries a transfer or substitutes a stale balance while waiting.
Both services must run matching source and the same asset policy; restarting only the page does
not update a backend. Its private `/v1/faucet/assets` read is proxied to the demo with a
seven-second deadline to cover the wallet wait and transport. It exposes neither the bearer
token nor wallet balances. Empty or unsynchronized inventory disables deposits;
configured assets remain usable for ACC balance reads and withdrawals. Refresh ACC state updates
availability, and the backend checks it again inside the deposit queue. Provision custom tokens
on the current chain; a policy entry alone does not mint them. See the
[funding application's source-preview contract](passport-funding-service/README.md#source-preview-funding-inventory-admission-after-rc8).

Only a durably tombstoned no-submit refusal can clear that exact browser request ID and allow a
new explicit intent. Legacy pending/unknown requests stay intact. No automatic retry or token
mint occurs. These changes are included in RC9 and require matching reference services and
asset policy; RC8 packages/images retain their original behavior. Do not restart a user's existing stack merely
to update the UI or erase its funding records.

The RC9 reference policy admits 1–64 distinct assets consistently in both services
and the browser. Older balance responses, including failures, cannot overwrite a newer read
or a reopened account’s availability. Inventory reads remain bounded even when subscription
teardown throws.

An unavailable selected deposit asset stays selected with funding disabled; refresh never
switches it to another asset. A current availability-read failure also disables deposits
until a successful refresh, preserving the asset list and withdrawal choices.

<span id="source-preview-owner-signing-comparison-after-rc8"></span>

### RC9: owner signing comparison

Choose `VITE_PASSPORT_SIGNING_MODE=passkey|jubjub`, or open the canonical demo with
`?signing=passkey` / `?signing=jubjub`. Passkey remains the default; the existing
`VITE_PASSPORT_ARM=p256|jubjub` is accepted, but conflicting build settings refuse.
Repeated/invalid query modes also refuse. The mode is fixed for that document.
**Settings → Developer tools → Owner signing demo** shows the mode and new-page links.
These select the primary owner for account creation/opening, not an implicit conversion
of an existing ACC or a change to independent scoped grants.

JubJub mode uses the opt-in WebAuthn `jubjub-prf` registration profile. It derives the
same Lace output-1 signing key and registers it as the initial owner, sharing one PRF
scope across activation and sealed publications. Both outputs returned at registration
need only one credential `create`; otherwise one pinned PRF `get` is added. The strict
P-256 profile, probe and real setup signatures remain intact in passkey mode. API counts
are not provider sheet/touch measurements.

Sign-up reviews the selected owner and a bounded routine reader/wallet lease. Confirmed
creation invokes the opt-in `onAccountCreated` handoff inside its setup scope; the demo
adopts only derived reader/wallet material. No owner key/raw PRF is retained by this handoff,
no wallet connects automatically, and later critical operations still require fresh passkey
approval. Failed adoption does not undo creation: retain records and reopen/reconcile the
original account instead of creating a replacement. Tracked in
[#304](https://github.com/input-output-hk/midnight-passport-sdk/issues/304).

<span id="source-preview-consecutive-deposits-and-availability-recovery-after-rc8"></span>

## RC9: consecutive deposits and availability recovery

A confirmed deposit may temporarily put the funding wallet behind the indexer. The
browser re-observes a valid `unavailable` inventory at most twice after the first
GET, with one- and two-second pauses. Each observation has a 45-second deadline
through JSON decoding. This is read-only recovery: it never repeats a deposit POST,
changes a pending request ID or clears an unknown outcome. Insufficient stock is
not polled, and transport/malformed-response failures refuse immediately.

**Passport account → Deposit → Refresh availability** runs the existing public ACC
refresh action, without a passkey or page reload. It remains available after the
bounded checks end or a read fails. The selected token stays selected; an unavailable
selection is disabled rather than replaced with NIGHT. Superseded reads and page
exit cancel owned requests/waits, and account-identity/generation checks fence late
results. The backend still performs its queued inventory preflight before a send.

The synthetic Playwright funding recovery journeys exercise consecutive NIGHT and
custom deposits, separate balances, finite catch-up, mobile manual refresh, read
outages/insufficient stock and retained unknown IDs in both signing arms. Unit
contracts additionally cover stopped/late reads and a stalled response decoder.
These are UI/software evidence, not fresh native funds or provider qualification.

### Source-preview backend quality boundaries

Backend app TypeScript/JavaScript is included in the AST quality inventory. The
typed native ledger driver and loader now meet normal defaults, as do their new
operation modules. Funding/value policies reject oversized decimal
text before conversion. Host finality reads bound headers/body observations and
JSON bytes, validate successful records and retain unknown outcomes on refusal.
Neither a failed read nor a local timeout proves that a mutation did not submit.
These source checks do not qualify a new Docker image or native/provider flow.

## Reference host code structure

The demo composes typed action controllers and per-instance presentation models;
`app.ts` retains consent, receipt and lifecycle wiring. The Node service separates
reference module admission, typed v9 contracts, mutation preparation and retained
plan continuation. No runtime ledger constructor is replaced by a workspace import,
and a recovered plan retains its original key, bytes and waves. The
[quality review map](../docs/review/quality-debt-2026-11-10.md) distinguishes source,
offline-ledger, browser and native/image qualification.

## Wallet ownership when funding is enabled

The CLI forwards `PASSPORT_FUNDING_SEED_FILE` to the funding process. For a
concurrent demo, point it at a distinct, already-funded wallet and keep that
wallet’s persistent state separate from the sponsor. Both unset defaults select
the public standalone genesis seed; use that shared default only in sequential
single-wallet qualification with the other wallet process confirmed stopped.
There is no cross-process wallet lock. Configuring a token color does not mint it.
See the [funding image and operator guide](passport-funding-service/README.md).

## Midnames lookup source preview

The demo's optional Midnames reader uses the existing **Name service** panel.
For an external provider result, **Open this Passport account** re-reads the
exact name as a contract-call target and requires the address, provider and
namespace to match the displayed result. It then enters the existing **Open by
ACC address** consent and enrolled-passkey flow with that exact address. A
changed, missing or unavailable name leaves login untouched and requires a
new lookup. The mock provider never offers this button; no name lookup grants
account control or changes a transfer recipient.
Set the base build inputs in the [naming adapter guide](../docs/site/names.md#source-preview-midnames-210).
A configured lookup reads the registry's contract target and verifies the
deployed ACC binding at the same indexer block before displaying it. The
indexer is still trusted for contract-state bytes. With a configured node pin,
the lookup first checks that the selected indexer block is canonical and
finalized on that node. Configure `VITE_MIDNAMES_NODE_URL` and the recorded
`VITE_MIDNAMES_CHAIN_ANCHOR_HEIGHT` and `VITE_MIDNAMES_CHAIN_ANCHOR_HASH`
together. The local launcher supplies the shipped claim block; online profiles
require a separately configured node origin and an independently confirmed
non-genesis chain block. A
non-`undeployed` network or non-loopback indexer also requires an independently
observed, public known-name and ACC pin plus a second, distinct-origin indexer
endpoint pair. Each two-provider lookup first requires both indexers to select
the same canonical finalized block, then reads both registry and target ACC
at that block. A lagging or divergent indexer refuses before target display.
The two-provider profile requires the separate node pin even on loopback.
When a known mapping pin is configured, its recheck and the requested name
share that selected block for one resolution. An absent, changed or divergent
binding refuses. Configure `VITE_MIDNAMES_VERIFICATION_INDEXER_URL` and
`VITE_MIDNAMES_VERIFICATION_INDEXER_WS_URL` together. Distinct origins do not
prove independent chain state or state-byte authenticity; online qualification still needs a verified live
mapping and authenticated host-controlled provider where required. Claim
finality continues to use the primary path.
For a repeatable **local** second read path, the
[indexer-only witness](../infra/localnet/README.md#independent-local-indexer-api-v4-read-witness)
attaches to the existing shared node with its own credentials and volume. The
[read-only comparison](../examples/midnames-local/README.md#check-an-independent-indexer-read-path)
checks one exact registry/ACC block state on both indexers and exercises this
dual-provider resolver. The witness does not start another node or prover, and
two indexers on one node do not qualify online provider independence.
The [matched-tip local receipt](../examples/midnames-local/evidence/independent-indexer-matched-tip-20261122.json)
exercises the configured app resolver at signed source `3a860393`, from Node
without a browser credential or transaction.
The default remains the mock.

The provisional `acc-s3r1.1-zkir036` profile is available only through the
explicit local [Midnames launcher](../examples/midnames-local/README.md#provisional-acc-local-demo-profile).
It requires a separately verified `PASSPORT_ARTEFACT_DIR`,
`PASSPORT_CANDIDATE_LOCAL=1`, the exact candidate manifest pin, the
`undeployed` network and the standalone registry with loopback Indexer API v4
endpoints. Vite checks the candidate manifest and generated module before
building; the service checks the full asset tree at startup. The public SDK
binding remains provisional, and the ordinary demo keeps `acc-s3r1.1`.
The candidate account API allows local account creation/opening, read-only
account views, and unshielded NIGHT withdrawal for the named payment. It
refuses non-NIGHT withdrawals, device enrollment, viewing-key rotation,
device removal and shielded holdings before a key session. Shielded spending
and grant mutations also remain unsupported on this binding. Its 52 packaged
verifier keys do not grant application support for all 52 operations.
Candidate funding is separately provisioned. Candidate named NIGHT sending
requires the local launcher's explicit `--night-send` with `--claim --funding`;
it does not activate for an ordinary demo or online binding.
The candidate page hides the generic wallet-address withdrawal because its
dedicated funding backend refuses candidate value calls. The named NIGHT route
retains its own reviewed two-leg withdrawal and deposit when enabled.
The named NIGHT Playwright fixture runs two separate headless Chrome processes
with distinct development mock passkeys and ACC scopes. It checks that a saved
payment original in one browser does not block the other, and that each browser
recovers only its own original after reload. The account connector, registry and
payment legs are synthetic in this fast test; a funded local-chain payment is a
separate native acceptance.
For a candidate source and an older `acc-s3r1.1` named recipient on the same
local chain, add `--mixed-recipient`. This starts a separate old-binding proof
service on loopback port 8788. The page independently checks each ACC's full
on-chain verifier assignment, displays both bindings at review, saves the
recipient binding in the original intent and selects that binding's proof
artifacts for deposit and recovery. A missing or differently configured old
service refuses before owner signing. A
[connected shared-chain browser run](../examples/midnames-local/evidence/candidate-to-old-connected-browser-night-20261123.json)
finalized one mixed payment and recovered a second after its deposit proof was
interrupted. This remains a provisional local route; fresh candidate funding,
physical passkey, online and installed-package support remain open.
The candidate ACC and claim sponsor wallet use the shared Ledger 9 release
prover on port 6300 by default. The name owner's proof runs in its browser
worker. With `--dedicated-release-prover`,
the launcher owns a digest-pinned release prover on loopback port 16320 and
points the ACC service, claim sponsor and funding service to
that endpoint after loading the shared profile. The ACC service refuses to
start if its internal and browser proof URLs differ in this mode. It still
attaches to the shared node and API v4 indexer and
stops only its recorded prover container on exit. This avoids an occupied
shared proof queue; it does not recover an ACC deployment wave whose result is
already uncertain ([#391](https://github.com/input-output-hk/midnight-passport-sdk/issues/391)).
When moving the demo to a different worktree with the same private state, the
launcher may restart the exact stopped prover only after its recorded container
IDs match and both worktrees' Compose templates have identical bytes. A running
prover, missing old template, or changed template still refuses; do not edit the
private marker to bypass that check.
When `/v1/deploy` receives an explicit proof-server capacity refusal, its
public job reports `MutationUnsettled` and the page asks the owner to retain
the original passkey and site data. A generic deploy failure still has its
existing sponsor error; neither result proves that no wave was submitted.
Stable and candidate ACC deployment waves use the same two-slot proving provider
as direct proofs and durable host mutations. An explicit `JobQueueFull` or 429
admission refusal retries that wave's proof at most twice before any submission;
an uncertain submission is never retried as a new deployment.
The stable local demo also places its owned Compact 0.35 prover on loopback
port 16321 behind the two-slot queue at 16320. This bounds wallet balancing
proofs as well as ACC circuit proofs; the page and service both use the queue.
The [shared Ledger 9 native receipt](../examples/midnames-local/evidence/stable-proof-queue-native-20261204.json)
records one fresh mock-passkey ACC activation through all ten waves and a
same-credential reopen without another deployment. Partial-wave recovery after
a failed or unknown submit still belongs to [#391](https://github.com/input-output-hk/midnight-passport-sdk/issues/391).
The owner-proof bundle uses the pinned Rolldown WASI binding in a separate
process, avoiding a macOS native-loader stall without changing the sponsor's
native wallet process. With the dedicated prover option, the demo launcher
also sets that binding only for the Vite page process, leaving the ACC service
and funded wallets on their normal runtime.
The name owner's `create_domain` proof runs in a browser worker. The worker
fetches hash-checked public circuit keys and parameters from the local claim
host; the naming PRF witness and serialized proof preimage stay in the browser.
The host caches the public parameters after their first verified download.
This changes the name-claim proof boundary only: ACC deployment and funding
continue to use their configured prover and wallet processes.
The [source-bound shared-chain receipt](../examples/midnames-local/evidence/shared-ledger9-browser-local-owner-proof-20261204.json)
records two paid names registered to separate mock-passkey ACCs, followed by
read-only original recovery and a node-finalized owner/target check. It does
not qualify physical passkeys or online proving.
On a macOS host where `tsx`/`esbuild` or Vite's native Rolldown loader stalls
before the service or page listens, set `PASSPORT_NODE_SOURCE_LOADER=1` and
`PASSPORT_VITE_WASI=1` for the local demo. The first flag runs the pinned Node
TypeScript transformer with the repository's source-specifier loader; the second
selects Rolldown WASI only in Vite. Neither flag changes the wallet runtime,
proof URL, shared-stack ownership, or sponsor lease checks.
The source-loader flag also covers the Midnames launcher's read-only live-profile
check, both claim hosts, the lane router and the optional funding service.
An interrupt during their startup
drains recorded children and the owned prover before releasing the launcher lock;
an unconfirmed child shutdown retains that lock for exact reconciliation.
Candidate mode does not start or reconcile the
stable demo's separate Compact 0.35 compatibility prover on port 16320; its
recorded container and the shared stack's volumes stay untouched.
For two overlapping local registrations, the source preview accepts
`--claim-lanes 2` after provisioning two separate candidate claim sponsors.
The localhost router binds each account to one funded wallet, private journal
and public owner-bundle host. Its HttpOnly browser cookie is required for subsequent
claim and recovery requests; losing it does not select a new wallet. A lost
first-quote response can release its lane after every quote expires, only if
the private sponsor journal proves no preparation or dispatch began. A prepared
or uncertain original keeps its lane for reconciliation. A two-Chrome synthetic
browser check covers isolated cookies and restart routing. A separate shared
Ledger 9 run activated two ACCs, registered distinct `.night` names through the
two funded lanes, funded both ACCs and finalized a three-unit named NIGHT send
between them. A later [Chromium/WebKit native journey](../examples/midnames-local/evidence/shared-ledger9-chromium-webkit-named-night-20261205.json)
repeated activation, overlapping claims, separate UI deposits and a named send
of one smallest NIGHT unit with persistent Playwright profiles and mock passkeys.
Reopened balances were 10/10 → 9/11 smallest NIGHT units. Neither run qualifies physical Safari passkeys or
an online provider. Parallel registry
proofs raced on one root and charged one failed claim's sponsor fee, so the
native gate serializes claim preparation and dispatch while leaving both
browsers open; see [#389](https://github.com/input-output-hk/midnight-passport-sdk/issues/389) and the
[operator setup](../examples/midnames-local/README.md#register-a-name-and-fund-a-passport-account).
The follow-up [native overlap run](../examples/midnames-local/evidence/registry-turn-two-browser-native-20261203-e37b9f8.json)
confirmed that a second browser waits before owner proof, then both original
claims finalize without a duplicate dispatch or a charged failed claim. This
is a local router guarantee; independent online writers need shared admission.
When both lanes are occupied, the router asks each sponsor to check its exact
fenced original. A lane becomes available to another ACC only after an indexed
success is archived; the earlier browser keeps read-only access to that original
after a restart. Pending and failed claims keep their lane.
The [local candidate claim receipt](../examples/midnames-local/evidence/candidate-acc-combined-local-claim-20261122.json)
records a same-profile synthetic account creation and paid name claim across
signed heads, followed by a read-only final-head registration check. It does
not qualify a real passkey provider or a single-head named payment journey.

The separate [named shielded deposit sender](../examples/midnames-local/README.md#review-the-named-deposit-in-the-sender-browser)
can display a localhost browser review before preparing and dispatching its
payment. Its automated isolated `undeployed` run passed at signed source
`b87ed6c` and the recipient verified the held coin. This is an example process
with its own wallet; the Passport demo's Name service panel remains lookup and
claim controls, not a sender payment form. Visible manual review is opt-in
and has no qualified human/provider acceptance yet.

The separate [named NIGHT owner payment](../examples/midnames-local/README.md#review-the-two-leg-night-payment-in-the-owner-browser)
can also review both ACC operations in a localhost browser before its
synthetic owner signature. Its automated isolated `undeployed` run passed at
signed source `ec83ce9`: one withdrawal, an interrupted deposit, recovery of
the original wallet output and one recipient deposit. This example remains
separate from the Passport demo's opt-in local owner control below.
The separate signed `a20a9b9` native decline run left 10/0 ACC balances with
zero owner signatures, payment-leg dispatches and admitted payment journals.
Timeout and page close fail the fixture rather than count as a Decline click.
The separate signed `e8fd610` native run changed `alice.night` on-chain after
the automated owner-browser approval. Fresh resolution saw the replacement
ACC, while the original intent kept the reviewed recipient. It refused before
any owner payment signature or payment-leg dispatch; source, old recipient and
new recipient balances stayed 10/0/0. This remains a standalone fixture with
no qualified online provider.

The source-only browser NIGHT journal now provides an IndexedDB host port for
one active payment per network and source ACC on this origin. It retains the
reviewed intent and exact withdrawal/deposit identifiers across reloads,
fences each leg transactionally across tabs, and refuses another credential or
request until the original is reconciled. Archiving requires both original
legs to pass the caller's finality check and preserves their audit record.
The opt-in local named NIGHT control below uses this journal and a device-held
bridge. Same-origin storage does not coordinate other sites.
Current source also adds an opt-in pre-submit fence to the standard Midnight
adapter's unshielded owner withdrawal. It passes the finalized transaction hash
and watch IDs to a caller callback before dispatch; a failed callback stops the
send. The account flow rejects an unsupported adapter before owner signing.
The opt-in local named NIGHT page uses this seam through its two-leg host.

A bounded source-only finality reader now checks the exact transaction hash,
ordered watch IDs, successful Ledger 9 result, decoded raw transaction and the
node's canonical finalized block before a host may advance either payment leg.
It returns unknown on malformed or unavailable evidence. The opt-in local
named NIGHT page uses this reader for both original legs.
For an indexer-reported `FAILURE` in a node-canonical finalized block, the page identifies the failed original
leg and keeps the saved intent and IDs. It neither labels that leg pending nor
automatically dispatches a replacement. The source now offers a separate
reviewed repair for a canonically failed **deposit**: it retains that deposit ID,
reuses the exact saved withdrawal output, checks the original recipient ACC,
and fences one new deposit under the same unique approval ID in the journal
and wallet worker. It never repeats the owner withdrawal. This repair
has local journal/core/worker checks but no live Ledger 9 failure-to-success
qualification yet. `PARTIAL_SUCCESS` and unavailable evidence
still stay unresolved. Reopening the account checks the exact originals
read-only and restores the failed-leg label when the configured local chain
readers are available.
The pinned candidate ACC's `deposit_unshielded` call uses a guaranteed
transcript. In the isolated stale-state probe, a competing deposit finalized
first and the saved original returned a submission error without an exact
finalized result. This is **unresolved**, not the `FAILURE` needed for the
reviewed repair. Its bridge output remains fenced; a future recovery path
must prove terminal non-inclusion after the original's validity window before
reuse. The current source offers a separately reviewed replacement after a
bounded terminal scan, but has no native failure-to-success qualification.
It captures a node-canonical
finalized block before deposit preparation and sealing the exact signed
deposit transaction under a purpose-separated key derived inside the passkey
wallet worker. The browser fences only the encrypted bytes, original IDs and
anchor in one IndexedDB transaction. The worker checks that same ciphertext
before dispatch, and a reviewed failed-deposit replacement keeps the prior
encrypted evidence in its history. Terminal non-inclusion alone does not
authorize retry: the selected wallet independently rescans the same finalized
block, verifies the exact prior ID and output, then releases an attempted
local reservation before preparing a distinct replacement.
The selected wallet worker can reopen and decrypt this evidence for a bounded
read-only terminal scan. Its page reply contains only the status, block bounds,
TTL and count; the signed bytes stay in the worker. Even an
`ABSENT_AFTER_TTL` reply has `releaseAuthorized: false` and does not change the
saved payment or wallet reservation. On **Resume original NIGHT payment**, an
eligible saved deposit follows a separate consent step naming the original
recipient, current name observation, saved IDs and finalized scan block. The
journal atomically fences one replacement and retains the original encrypted
evidence. The source path has focused worker, journal and page checks; a native
Ledger 9 failure-to-success demonstration remains open.
[Issue #401](https://github.com/input-output-hk/midnight-passport-sdk/issues/401)
tracks the required terminal-reconciliation path.
If two tabs race after preparing a repair, the losing tab cannot submit its
unfenced deposit. Its worker releases that exact unattempted reservation only
after the shared journal proves a competing review or fence won. Reopen and
reconcile the winning journal ID before another action. If release cannot be
proved, reopen the account/wallet session; never retry the withdrawal or
discard original IDs. [Issue #398](https://github.com/input-output-hk/midnight-passport-sdk/issues/398)
remains open for native failure-to-success qualification.
The candidate two-tab Chromium gate checks the real IndexedDB race and device
deposit guard with a synthetic wallet facade: the losing reservation is
reverted, and only the winning fenced original reaches one mocked submit. It
does not invoke the host-to-worker RPC or transfer value.
If wallet reservation cleanup fails, the page reports it as unconfirmed and
requires that same reopen and original-ID reconciliation; it does not label
the pre-dispatch failure as an unknown deposit outcome.

The source-only named NIGHT orchestrator can now accept an owner adapter that
passes the account API's `beforeSubmit` callback through. Immediately before the
owner dispatch, it checks the finalized network, source ACC and JubJub withdrawal
circuit, re-resolves the reviewed name, then transactionally fences the original
hash and watch IDs in the browser journal. A lost submit response retains those
IDs. A name recheck that refuses before the owner API starts can atomically
retire the unsubmitted intent with an audit record. Once the owner API starts,
a durable marker keeps any no-ID outcome blocked, including a callback refusal.
A separate source helper maps the reviewed amount and bridge address to
the selected JubJub account's unshielded NIGHT withdrawal. The reference demo
now has an opt-in local named-send page and connected bridge/finality adapter.
The [connected browser receipt](../examples/midnames-local/evidence/candidate-connected-browser-night-send-20261122.json)
qualifies one local candidate payment across signed heads. Physical-provider
and online qualification remain open.
The [one-head local receipt](../examples/midnames-local/evidence/candidate-onehead-create-claim-pay-20261122.json)
adds fresh ACC creation, post-activation name claim, and a named NIGHT payment
in one persistent synthetic-passkey profile. Its first payment needed one
original-only finality check after the chain completed. The page now waits for
finality when both payment legs are fenced; a separate native follow-up
completed automatically and archived those exact IDs without another click.

The source-only owner review model can now stage a named NIGHT route for the
actual credential ceremony. It shows the exact name, pinned registry, full
recipient ACC, bridge wallet, amount and both ACC operations. At the finalized
withdrawal callback, an opt-in host check requires that same named intent to
remain approved before the journal fence. The ACC signature itself authorizes
the withdrawal to the bridge; the name and destination ACC are checked by the
host and are not fields signed by this ACC circuit. The opt-in local send
control now stages this review for the actual owner credential call. The local
candidate run exercised a synthetic passkey; physical-provider and online
acceptance remain open.

The local NIGHT deposit recipe and browser wallet share a source bridge guard
for the decoded fenced withdrawal. It requires one exact controlled NIGHT
output, checks that output in the wallet view, and rejects a balanced deposit
using another or additional unshielded input. The browser worker can now
balance, sign and dispatch one prepared `deposit_unshielded` original after the
host journals it. The worker independently reads the exact committed IndexedDB
fence before dispatch. It refuses another ACC action, unshielded change, a different
original or a second dispatch. The opt-in demo send control uses this worker.
The local candidate browser deposit finalized with the exact original
withdrawal output; physical-provider and online qualification remain open.

The built-in wallet now offers a separate internal NIGHT bridge observation port
for the demo host. It returns the device-held wallet's raw bridge address and
reports whether the exact original output is present in a strictly synced wallet
snapshot. The worker rejects a different owner or malformed output request.
It also exposes the guarded internal deposit methods; the public DApp Connector
remains read-only. Wallet connection now checks the pinned v1 service binding,
manifest and artefact URL before using its proof-server endpoint.

The source-only host composition joins that worker to the selected JubJub
account, configured name resolver, original-only browser journal and finality
reader. It prepares an unbound `deposit_unshielded` call for the device wallet to
balance and sign, then fences the original before dispatch. Each attempt opens a
fresh journal handle, retaining the withdrawal through proof failure and later
resume. The opt-in demo button uses this host. The connected local candidate
payment finalized across signed heads; real-provider acceptance remains open.

The retained Compact 0.35 `deposit_unshielded` call can misstate deletion
credit against the current Ledger 9 cost model. A shared-chain predecessor was
rejected before inclusion with node error 104 and a gas-budget log. The source
adapter now measures the earned deleted bytes against the same indexed state
used to construct the one guaranteed ACC call, rebuilds it, and proves it again.
The standalone NIGHT fixture uses the same bounded correction. Its generated
ACC replay test checks that both the original overclaim and zero credit fail,
while measured credit executes. The connected recipient call declared 171 bytes
where the live model measured 180; the same rebuild corrected that underclaim.

### Source preview: opt-in local named NIGHT send

With a configured local Midnames 2.1.0 reader, the pinned `standalone-0.35`
registry profile, `?signing=jubjub` and the owned `undeployed` demo stack,
set `VITE_MIDNAMES_NIGHT_SEND=1` when building the page. The Passport service,
Midnames HTTP/WS indexer and service-discovered chain endpoints must be on
loopback. The configured Midnames primary HTTP/WS indexer URLs must exactly
match the service-discovered indexer pair; a separate verification reader may
remain distinct. Configure the complete local node URL and finalized chain
anchor; the named send control stays unavailable without them. Before review,
the page requires node-matched state bytes for its recipient-binding and
source-balance reads at a selected finalized indexer block. An unavailable or
divergent node read refuses the payment. Open a JubJub ACC, connect the
built-in wallet and use **Passport
account → Withdraw → Send NIGHT to a Passport name**. Enter a canonical `.night`
name and a positive amount in NIGHT smallest units. The page checks a deployed
compatible recipient and source balance, then shows the full route, registry,
target, bridge and both ACC operations before the owner's combined credential
review. A declined or changed route does not start the payment.
Before that review, the page explains an absent name, self-recipient, unsupported
ACC or insufficient balance separately. A naming provider outage is not treated
as an absent name. These refusals start no owner ceremony or transaction.
If the name resolves to a different supported ACC after the route review, the
page archives the unsubmitted attempt, explains that the named destination
changed, and asks for a fresh review. It does not reuse the earlier approval
or start an owner withdrawal.
If the withdrawal already finalized before the name moves, the browser keeps
that exact withdrawal and offers a separate review to deposit its output into
the **originally reviewed ACC**. The review shows both ACC addresses, the
amount and saved withdrawal ID. Declining leaves the original pending; approval
does not withdraw again or redirect to the newly named ACC. The original ACC
binding is checked again before the deposit is fenced. A changed registry or
provider does not use this recovery path. The name is re-resolved just before
the deposit fence; another repoint requires another review. If the current
name is absent, invalid/non-contract, expired, unsupported or unavailable,
the page offers a distinct direct-ACC repair review for the **saved output and
originally reviewed ACC only**. It states that the name cannot authorize the
destination and shows the reason. The original ACC binding and observed name
status are checked again before the deposit fence; a changed observation
requires another review. An [isolated non-contract name repair](../examples/midnames-local/evidence/compact0361-native-unresolved-name-original-repair-20261123.json)
passed in a connected mock-passkey browser at signed source `9a8fb50`; the
later [self-target repair](../examples/midnames-local/evidence/compact0361-native-selftarget-original-repair-20261123.json)
passed at signed source `f788c47` after the name was repointed to the sending
ACC. Both finalized only the saved output at the original ACC. Absent, expired
and unavailable observations still need native qualification.
Each approved observation (name, network, registry/provider, original ACC,
current ACC or unresolved status, withdrawal ID and time) is durably appended
to the browser intent before deposit
proof and retained in its archived history. This is a local audit record, not an
ACC-signed name field or a cryptographic state proof.

The selected account's original intent and each transaction ID stay in the
browser journal. A pending withdrawal or deposit is displayed under the same
control and resumes only those original legs. If deposit preparation stops
after a finalized withdrawal but before any deposit transaction is fenced, the
page reports the saved withdrawal and offers **Resume original NIGHT payment**.
It does not repeat the owner withdrawal. An existing deposit ID remains in
original-only finality reconciliation. If the selected owner call settles
before the pinned adapter's durable submission callback, the app archives that
exact pre-submit refusal and allows a new payment after fresh review. Another
tab cannot archive the in-flight call. An owner attempt with no saved withdrawal
ID and no such proven refusal blocks automatic retry; inspect Audit and chain
state before another send. Preserve this site's data. A connected local Ledger 9 browser run
finalized one original 4-unit named payment and recovered its withdrawal and
deposit IDs after reload without a second dispatch. It used a local mock JubJub
credential and a funded device wallet. Real passkey/provider and online profiles
remain unqualified. The configured indexer is trusted for
transaction inclusion; the finalized block check does not prove inclusion.

For fee preparation failures, the device wallet reports only a fixed stage and
whether its DUST reservation was explicitly reverted. A balance call that fails
without returning a recipe has **unknown** cleanup, and a worker timeout or
disconnect may return no stage. Inspect or reconnect that wallet before another
payment. This fee diagnostic does not retroactively release a no-ID original;
only the current journal's proven pre-submission refusal can do that.
The proven refusal status shows the fixed fee stage and cleanup result when
available, without projecting the wallet's underlying exception text.

An [isolated post-withdrawal repoint recovery](../examples/midnames-local/evidence/compact0361-native-postwithdraw-repoint-recovery-20261123.json)
at signed source `a215ba3` finalized one withdrawal, repointed the name to a
second supported ACC, and then deposited the saved output into the originally
reviewed ACC after a separate browser review. The browser archive retained the
review after reload. Its first run stopped at a read-only preflight error; the
successful payment run's supervisor then failed on an obsolete balance assertion.
Both attempts were exactly reconciled, and the original was never resubmitted.

The isolated `nix develop -c pnpm --filter passport-dapp test:midnames-night-page`
browser check covers control visibility, reloaded withdrawal and deposit IDs,
and the no-ID recovery refusal with a synthetic connector and registry; it does
not perform a payment. A saved deposit ID stays in original-only finality
reconciliation and is never described as an unsent deposit.
The separately isolated `standalone-0.36.1` profile also requires
`VITE_MIDNAMES_0361_ISOLATED=1`, `MIDNIGHT_STACK=isolated-ledger9`, and the
exact `acc-s3r1.1-zkir036` candidate binding. Its native
[named-payment receipt](../examples/midnames-local/evidence/compact0361-paid-name-night-send-20261123.json)
shows one withdrawal, interruption recovery, and one deposit to a previously
paid name. That sender was a Node JubJub fixture. A later
[connected browser payment](../examples/midnames-local/evidence/compact0361-connected-browser-night-send-20261123.json)
reviewed and finalized both legs from the Passport page with a development
mock passkey. The [fresh-process recovery run](../examples/midnames-local/evidence/compact0361-connected-browser-night-recovery-20261123.json)
then interrupted deposit proving after a finalized 1 NIGHT withdrawal,
reopened the same synthetic ACC and journal in another Chrome process, and
completed that original payment without another withdrawal. Canonical
transaction checks and node-finalized snapshots confirmed one recipient
deposit and balances 9/5 → 8/6. Physical passkeys, online providers and the
broader native refusal matrix remain unqualified.

### Standalone Midnames claim recovery

After a reload, the landing controls become available only when the account
actions are ready. Open with the same passkey to inspect a retained claim; this
does not prepare or send another claim.

Standalone claim reconciliation requires an explicit
`VITE_MIDNAMES_CLAIM_PROTOCOL_VERSION` alongside the Indexer API v4 URLs.
The shared Ledger 9 demo launcher pins the observed transaction protocol
`2001100`; an older isolated fixture uses `2001000`, while the current isolated
0.36.1 chain also uses `2001100`. The values identify transaction
formats, not GraphQL API revisions. A missing or unsupported pin disables the
claim profile instead of misclassifying a finalized original as unavailable.
Receipt reconciliation reads the registry owner and target, and the target ACC,
at one selected finalized block. With a configured node pin, it verifies the
block and both contract states against the node before reporting registration;
an unavailable check leaves the original unresolved.
Resolver-only standalone configurations can omit the pin; they keep name
lookup but expose neither claim recovery nor the named NIGHT send control.

The rebuilt `standalone-0.36.1` registry enables claim preparation and recovery
only for the isolated Ledger 9 qualification profile. That profile requires the
candidate ACC's exact asset manifest, loopback Indexer API v4 endpoints, and
both `PASSPORT_MIDNAMES_0361_ISOLATED=1` and
`VITE_MIDNAMES_0361_ISOLATED=1` with `MIDNIGHT_STACK=isolated-ledger9`.
The ordinary shared demo keeps its 0.35 registry and compatibility prover.
In the opt-in two-sponsor local candidate, separate wallets do not make
`create_domain` proofs independent: the registry increments one domain-ID
counter. A local registry turn is durably admitted before the owner's proof.
Another browser may review a quote while it waits, but it does not invoke its
passkey or start a fee-bearing claim until the prior turn settles. If the quote
expires while waiting, the page asks for fresh review. A fenced unknown original
keeps the turn across restart; do not clear its journal to free capacity.
The [connected local receipt](../examples/midnames-local/evidence/compact0361-page-claim-20261123.json)
records a Passport page, sponsor, release-prover proof, one paid claim and
same-profile recovery on an isolated Ledger 9 chain. The account login
connector and passkey were synthetic; the shared demo is not switched to this
registry profile.

The [later real-connector receipt](../examples/midnames-local/evidence/compact0361-real-connector-onboarding-20261123.json)
uses the actual Passport connector to create and activate a new candidate ACC,
claim a user-owned `.night` name, and reopen the same ACC and registered name
after reload. Its corrected synthetic-browser run sent one reviewed original;
an independent native audit matched the finalized registry target to that new
ACC. The first run's browser reopen driver timed out after a successful claim;
its saved original was audited without redispatch. Both runs used one isolated
Ledger 9 node/indexer and a virtual credential. They do not qualify physical
passkey custody or the online registry.

An opt-in host can supply the demo's preparation adapter. The user reviews the
exact sponsor quote and explicitly approves preparation. The form saves the
quote and owner commitment before the sponsor request and accepts only a receipt
bound to both. After a lost response the original credential can recover or
import that receipt. A known sponsor refusal before any balance intent releases
the rejected quote for fresh review; an uncertain response retains it. Imported
receipts without a matching saved quote are reconciliation-only. A send first
shows the saved price, payee, fee ceiling and expiry without submitting, then
requires **Confirm payment and register**. The page checks the sponsor's
dispatch fence and indexer after sending: an unfenced receipt is displayed as
prepared but unsent. **Continue registration** reconciles and safely retires an
expired unsent preparation before offering a new quote. Raw receipts and manual
checks sit under **Receipt and recovery details**.
The local sponsor balances the transaction to the displayed quote expiry, so
the reviewed deadline also governs the prepared transaction. If confirmation
returns an unknown outcome, the page checks the original and sponsor fence; an
unfenced transaction remains retained until its first intent TTL passes with a
safety margin or its quote expires, and the sponsor verifies safe retirement.
Do not submit another claim while it is retained.
The reference sponsor journal holds one original at a time. While an unresolved
preparation occupies it, a different account's quote request returns a distinct
busy result **before** naming proof or preparation. The page explains that no new
claim was started by that request; reconcile or retire the original through its
own browser flow before another account asks for a quote. A busy refusal does not
authorize clearing the sponsor journal or the other browser's site data.
After a claim is confirmed, an operator can launch a separate local candidate
claim with `--claim-journal-id LABEL`. It retains the previous journal and
selects another private directory under the same demo state. Reuse the label
to recover that exact original; do not choose a different label to retry an
uncertain claim. Only one claim host and sponsor wallet may run at a time.

For online Preprod reads, the optional
[host-controlled indexer proxy](../examples/midnames-online/README.md) keeps a
Blockfrost project ID out of the browser's `VITE_` inputs. The online profile
still requires an independently known name-to-ACC mapping and a second,
independent indexer; the proxy alone does not enable online naming.
If an older quote was proved while another original held the sponsor,
**Recover prepared receipt** obtains an exact pre-intent refusal and releases
only that browser's unprepared reservation. The occupying original remains.
The quote pins the sponsor payment wallet; NIGHT inputs and change must use
that wallet. It also pins the registered domain's future subdomain payment
address. The sponsor HTTP route requires a prepared, quote-bound receipt.
The opt-in local demo loads an owner-side proving bundle
on the same localhost origin. It requests PRF from the open account's passkey
after quote approval and sends only proved bytes to the sponsor. See the
[owner and sponsor setup](../examples/midnames-local/README.md#send-an-acknowledged-receipt-from-the-browser).

On the pinned `standalone-0.35` registry with namespace `night`, the demo
shows **Register a .night name** on the Passport account's Balances page after
creation or passkey-based opening. Reviewing a valid quote for the already
deployed ACC retains the selected `.night` name per registry, ACC, and
credential. It restores that choice after reopening with the same credential
and reconciles a retained original receipt. Two browser sessions may stay open,
but the local single-wallet sponsor admits
one prepared claim at a time. A second account's quote is refused without
sending or preparing anything while the original is live. The next quote request
can safely archive an expired unsent original or a canonically confirmed success;
an uncertain original keeps its lane. Independent funded lanes for overlapping
preparations are tracked in issue #381. If the user has not chosen a name,
**Suggest a local .night name** or **Continue registration** with the field empty
fills a random `demo-<24 hex characters>.night` candidate only
after checking for an earlier selection under that credential. It does not
reserve, claim, fund or send; choose **Continue registration** again to check the
registry and see the quote before owner approval and payment confirmation.
Availability and imported-receipt
checks leave the name unselected; enter it again after a reload. A pending claim stays visibly
pending until the original transaction and current registry binding agree.
On reopen, a retained original also checks the sponsor's dispatch fence: if it is
still prepared and unsent while the registry shows the name available, the panel
says so instead of implying a transaction was sent.
An unavailable indexer stays an unavailable check rather than a pending claim;
the original receipt remains available for reconciliation. If neither preparation nor
sponsor dispatch is configured, the panel labels itself as read-only receipt
inspection and does not offer a claim action.
An original retained under another credential is reported as a claim conflict,
not a provider outage; reopening this ACC with that credential can inspect it.
After building the workspace, `nix develop -c pnpm --filter passport-dapp
test:midnames-handoff` checks the full demo create/open navigation with a
synthetic connector and naming reader. It verifies the panel, receipt scope,
one stub `createAccount` invocation, and failed-original release with archived
history after reload. A conflicting status never shows the release action;
an unavailable recheck hides it until the user checks the original again.
An isolated profile checks that the full app obtains a quote through the actual
same-origin HTTP sponsor handler before any owner proving or preparation; one
explicit approval then calls each once. Reopening a pending original shows the
synthetic sponsor's prepared-but-unsent status before a later registered check.
The fixture does not deploy an ACC, use a real passkey or funded sponsor, send
a claim, or qualify a chain/provider.
Another isolated profile refuses an unavailable or wrong-ACC quote before proof,
clears review after the name changes, and checks that a synthetic pre-intent
sponsor refusal needs a fresh quote. A successful retry keeps the same ACC and
saves one original receipt. These checks do not establish native sponsor
failure, real passkey consent, or transaction finality.
The separate native `midnames-claim-preproof-` lane uses the deployed ACC and
registry with a fixture-issued quote. Owner Chromium displays the quote and
uses an automated approve click before naming PRF and proof; the resulting
receipt has that quote's digest and one browser claim dispatch. Fresh signed
`e456638` run `20261116b` passed its source and owned-resource checks. This is
not the full demo's sponsor HTTP quote or real-provider create/open ceremony.
An exact indexed `FAILURE`, or an exact `PARTIAL_SUCCESS` whose only failed
segment is the standalone registration claim while the sponsor's DUST fee
succeeds, can be released when the registry record is absent. The fee is not
refunded. The local sponsor now checks the exact indexed failure, prepared
bytes, dispatch fence, canonical finalized block, free registry name and
supported ACC before archiving its entire private journal. The browser releases
its own record only after that confirmation, then requires a new quote and
operation ID. Other partial outcomes, uncertain results or an unavailable
registry cannot release the original. Quotes issued before an earlier journal
was archived remain recoverable through an exact bounded archive lookup; an
unrelated occupying original never becomes their prepared receipt. Unit, HTTP
and synthetic Chromium checks cover this path; a fresh native sponsor-side
failed-original retirement is still a separate gate.
If such a quote never entered balance, the sponsor refuses it without assigning
its owner to the first lookup caller. The browser releases only its own saved
quote and owner commitment; a recorded sponsor owner decision remains bound.
The choice and public receipt live in this browser's IndexedDB, so a different
device needs the original receipt and credential to recover it. This source
preview does not establish name-owner recovery after total credential loss.
It also checks availability against the configured registry and verifies the
open ACC's binding. A retained receipt takes precedence over availability.
The sponsor prepares the claim separately. The opt-in loopback fixture lets
the user acknowledge a saved receipt with **Review terms before send**, then
**Confirm reviewed terms and send**. See the
[receipt and recovery flow](../docs/site/names.md#recover-the-sponsors-original-claim-in-the-demo).
The shared Ledger 9 claim host pins a higher DUST fee margin for its
provisioned local wallet. Its tested claim selected two fee inputs where the
ordinary margin selected one. The quote caps the charge at
`2_000_000_000_000_000_000` DUST units; native admission checks the exact two
spends and charged amount. Other sponsor coin profiles still need qualification;
this is a local demo policy, not an SDK default.
The [headless acceptance check](../docs/agent-runbook.md#headless-midnames-claim-acceptance)
uses a virtual passkey and stops after preparation. Restart the dedicated
claim sponsor after its unsent test original is retired so the wallet releases
its locally pending DUST inputs.

### Standalone shielded deposit by name

The independent Node sender example exercises the Midnames resolver and the
shielded ACC deposit through a funded wallet. Its fixtures show the exact
reviewed destination and verify the recipient holding. Follow the
[standalone recipe](../examples/midnames-local/README.md#run-the-shielded-deposit-by-name).
The [shared-chain recipe](../examples/midnames-local/README.md#deposit-to-an-existing-named-acc-on-shared-ledger-9)
reuses an already claimed local `.night` name and activated ACC. Its sender
uses the public local genesis wallet for a synthetic asset; the owner reopens
the ACC with its saved development passkey and reads the held output. On the
shared profile, the demo wrapper lets its service drain before releasing the
genesis sponsor lease. Check the lease and chain anchor after stopping it.

### Standalone ACC-to-ACC payment by name

The Node fixture demonstrates a named NIGHT payment using a controlled wallet
and a durable two-leg journal. The reference browser withdrawal remains a
separate wallet-address flow. See the
[standalone recipe](../examples/midnames-local/README.md#run-the-named-acc-to-acc-night-payment).

The provisional `acc-s3r1.1-zkir036` candidate has a source-only browser
admission path pinned to the local manifest, standalone registry, loopback
service and Indexer API v4. Its payment journal refuses a receipt from a
different binding. The local demo launcher defaults to
`VITE_MIDNAMES_NIGHT_SEND=0` for candidate assets and sets it to `1` only with
explicit `--night-send --claim --funding` and `--candidate-assets`. The headless
page check covers visibility and retained no-ID refusal; it does not establish an actual
connected candidate payment. A fresh isolated
[native run](../examples/midnames-local/evidence/candidate-acc-adapter-named-night-send-20261122.json)
settled both legs at one signed head, using the exported deposit adapter for
the recipient. It did not exercise the connected browser host, passkey consent
or IndexedDB payment recovery at that head.
The candidate device deposit request now carries the binding and manifest pin
through the wallet worker's parser and IndexedDB fence. A synthetic headless
browser check covers that boundary and its saved-original refusal; it does not
qualify a native connected payment.
The funding service has a separate source-only candidate NIGHT deposit path
with a verified generated module and loopback API v4 guards. The demo launcher
now selects its dedicated candidate funding seed, policy, reservations and
deployment log when `--candidate-assets --funding` is explicit. Its funding
wallet uses loopback port 18789, so a stable demo on 8789 can stay running. A
[shared-chain native run](../examples/midnames-local/evidence/candidate-funding-native-20261122.json)
confirmed a 10-unit deposit, indexed finality and same-ID replay. A
[headless Passport page run](../examples/midnames-local/evidence/candidate-funding-browser-20261122.json)
then confirmed another 10-unit NIGHT deposit, finalized Indexer API v4 action
and reload without resubmission. It used an existing-account connector fixture;
the full passkey/worker path and named payment were separate acceptance work at
that head.
The source-only funding flow now accepts a durable asynchronous original and
reads its status through the loopback Passport service. **Continue funding**
checks that original after a page reload or inventory outage; it never issues a
second POST for the saved request ID. A separate fresh candidate attempt remains
pending after its earlier 180-second proxy timeout. This change does not resolve
or release that original, nor does a simulated browser path establish a fresh
native funding pass at this head.

A later [isolated native browser run](../examples/midnames-local/evidence/candidate-virtual-prf-funded-named-night-20261124.json)
at signed `1a54b95a` exercised that combined local path with a fresh virtual
PRF credential and JubJub-first candidate ACC. One durable funding request
credited 10 NIGHT, the separate device wallet funded and registered DUST, and
one reviewed payment to `v36claim23.night` finalized its withdrawal and
deposit. The ACC moved 10 → 9 NIGHT and the named recipient 6 → 7; the browser
archived one intent without an active payment. Its exact containers stopped
and native lease released. The earlier pending funding original was neither
cleared nor retried. This run does not qualify a physical passkey, online
provider, or browser-process recovery of that payment.

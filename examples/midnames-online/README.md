# Optional Preprod indexer proxy

The Passport demo's Midnames reader accepts explicit Indexer API v4 HTTP and
WebSocket URLs. It rejects query parameters so a Blockfrost project ID cannot
enter the browser bundle. Midnight's [network guide](https://docs.midnight.network/guides/networks-and-environments#blockfrost-the-mainnet-indexer-and-rpc-provider)
places Preprod's public indexer at Blockfrost's `/api/v0` endpoint and requires
a network-specific project ID. This Caddy example maps the demo's v4 paths to
that endpoint and adds the ID as an upstream header.

Install Caddy 2, set a Midnight **Preprod** project ID in the host environment,
and run the proxy from the SDK root:

```sh
export BLOCKFROST_PROJECT_ID=<your-nightpreprod-project-id>
nix develop -c bash examples/midnames-online/preprod-indexer-proxy.sh
```

The proxy listens only on `127.0.0.1:18088`, disables Caddy's admin endpoint,
and forwards only `/api/v4/graphql` and `/api/v4/graphql/ws`. It accepts HTTP
and WebSocket requests only with an exact `Origin` of `http://localhost:5173`
or `http://127.0.0.1:5173` (the local demo); missing and other origins receive
HTTP 403. It handles the browser's GraphQL preflight locally and replaces any
upstream wildcard CORS header with the accepted origin. Other app origins need
their own reviewed allowlist before using this example. The browser-facing pair
is:

```text
http://127.0.0.1:18088/api/v4/graphql
ws://127.0.0.1:18088/api/v4/graphql/ws
```

Keep the project ID out of `VITE_` inputs, URL query strings, committed files,
and logs. This loopback example is for a trusted local operator; production
hosts must authenticate and restrict their own proxy. A second Caddy instance
pointing to the same Blockfrost service is **not** an independent verifier.

The SDK still refuses an online naming profile without a second indexer on a
distinct origin and an independently observed, dated name-to-deployed-ACC
mapping. The operator must verify that both readers use the same Preprod chain,
the configured registry is deployed and pinned, and the known name resolves to
the expected ACC before enabling `VITE_MIDNAMES_*`. This example does not supply
that mapping or qualify an online claim, deposit, or NIGHT send. The current
[Midnight Domains site](https://midnight.domains/) says registration is paused
during its Ledger 9 migration.

A [dated, single-provider mainnet observation](evidence/mainnet-passport-name-v4-observation-20261122.json)
found the published Midnames registry through the explicitly configured
`api.midnames.com` Indexer API v4 endpoint. At the indexer's selected block,
`passport.night` resolved through `@midnames/sdk@2.1.0` with a **shielded
primary target**. This establishes neither Passport ownership of that name
nor a contract-call target, delegated subdomain policy, or a known ACC mapping.
It has no independent node-finality or second-provider check. Keep the
online Passport profile disabled; the mainnet observation cannot substitute
for the Preprod profile or the qualification above.

## Read-only Mainnet registry target scan

The pinned transitional Mainnet registry can be inspected without a wallet.
The [Midnight-hosted Mainnet RPC was retired](https://docs.midnight.network/relnotes/network),
so this diagnostic requires a Midnight **Mainnet** Blockfrost project ID on the
host. It compares the registry bytes returned by the explicit Midnames Indexer
API v4 reader with `midnight_contractState` from Blockfrost's Mainnet node at
the **same node-canonical finalized block**. It counts target classes in the
registry; it does not discover ownership or prove that an address is a deployed
Passport ACC. Keep the ID out of the command line, URL, logs and receipt. Use a
fresh receipt path:

```sh
export BLOCKFROST_PROJECT_ID=<your-nightmainnet-project-id>
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  ../../examples/midnames-online/scan-mainnet-registry.mjs \
  /private/fresh-mainnet-registry-scan.json
```

The [23 November receipt](evidence/mainnet-registry-contract-target-scan-20261123.json)
reports 151 zone records: an all-zero root tagged `ContractAddr` and 150
shielded targets, with **zero non-root contract targets**. It also reports
matching indexer and node bytes through the old Midnight-hosted RPC. However,
the [official network guide](https://docs.midnight.network/relnotes/network)
says that RPC shut down on 18 November, before the receipt timestamp. This
conflict leaves the node-read provenance unresolved. Treat the count as a
historical diagnostic, not independently verified node agreement; a fresh
Blockfrost-backed scan is required. [MIP-0007](https://github.com/midnightntwrk/midnight-improvement-proposals/blob/main/mips/mip-0007-name-service-registry-and-resolver.md)
routes a contract call through a `ContractAddr` primary
target; a default/profile field or wallet target cannot fill that class. This
is a dated, single-indexer observation, not a claim that no
contract name exists on any later block or in another registry. It cannot
provide the independently known name-to-deployed-ACC mapping, independent
indexer operators, or public `passport.night` control required for online
Passport admission. Keep the online profile disabled.

A [fresh 3 December Blockfrost-backed receipt](evidence/mainnet-registry-contract-target-scan-blockfrost-20261203.json)
used the updated scanner at source `b6ba074e` and a host-held Mainnet project
ID. At node-finalized block 3,717,563, the Midnames v4 indexer and Blockfrost
node returned identical pinned registry bytes. The 151 zone records again
contained one all-zero root tagged `ContractAddr` and 150 shielded targets:
**zero non-root contract targets** at that block. The receipt contains public
origins and block pins, with no project ID. This is one Midnames-hosted
indexer plus one node, not two independent indexer operators or a state
inclusion proof. It does not identify a deployed Passport ACC, establish
`passport.night` control, or qualify an online name-to-ACC mapping. Later
blocks or another registry can differ; online admission remains disabled.

For a second read path, compare that fresh scan's exact block through the
Midnames-hosted v4 indexer and Blockfrost's Mainnet indexer, then check both
registry states against the canonical finalized Blockfrost node. The same
host-held Mainnet project ID is used only for the Blockfrost endpoints:

```sh
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  ../../examples/midnames-online/compare-mainnet-indexers.mjs \
  /private/fresh-mainnet-registry-scan.json \
  /private/fresh-two-indexer-comparison.json
```

The [3 December two-indexer receipt](evidence/mainnet-registry-two-indexer-comparison-20261203.json)
records matching 107,554-byte registry state hashes from both indexer origins
and the node at block 3,717,563. The script refuses an old-RPC scan, wrong
Mainnet token, noncanonical or unfinalized block, missing state, and indexer
disagreement. Distinct origins alone do not prove separate backend ownership
or cryptographic state inclusion. This read still finds no known Passport ACC
mapping and cannot enable the online profile.

The Caddyfile was checked with Caddy 2.9.1. A local synthetic upstream check
verified HTTP and WebSocket path rewrites, upstream header injection, local
preflight, rejection of untrusted and missing origins, replacement of an
upstream wildcard CORS header, an off-scope 404, and absence of the test ID
from client URLs and process logs.
That check does not establish a live Blockfrost response or provider agreement.

## Check one known mapping at a finalized block

Before considering an online profile, obtain a dated name-to-deployed-ACC
mapping from an independent source and two indexers operated by genuinely
different providers. Save a private profile with the exact chain, public
registry, node and tokenless indexer endpoints:

```json
{
  "schemaVersion": 1,
  "networkId": "preprod",
  "nodeRpcUrl": "https://rpc.midnight-preprod.blockfrost.io/",
  "registryProfile": "midnames-2.1.0",
  "registryAddress": "<64 lowercase hex characters>",
  "bindingId": "acc-s3r1.1",
  "namespace": "night",
  "knownName": "<independently observed name>.night",
  "knownAcc": "<64 lowercase hex characters>",
  "observationDate": "<YYYY-MM-DD>",
  "primaryIndexer": {
    "http": "https://<operator-controlled-host>/api/v4/graphql",
    "ws": "wss://<operator-controlled-host>/api/v4/graphql/ws"
  },
  "witnessIndexer": {
    "http": "https://<independent-host>/api/v4/graphql",
    "ws": "wss://<independent-host>/api/v4/graphql/ws"
  }
}
```

Run the read-only check with two independent readers available. The browser
proxy above intentionally requires a browser Origin and refuses this Node CLI;
do not weaken that gate. Point the CLI at separately provisioned tokenless
Indexer API v4 endpoints or operator-controlled host proxies that admit its
requests. The Blockfrost project ID stays in the host environment; it is sent
as a header only when the node URL is the exact official Blockfrost host for
that network.
Other node hosts receive no project ID. Use new absolute paths for the private
profile and receipt:

```sh
export BLOCKFROST_PROJECT_ID=<your-nightpreprod-project-id>
nix develop -c pnpm --filter passport-dapp exec node --import tsx \
  ../../examples/midnames-online/check-known-mapping.mjs \
  /private/online-profile.json /private/online-check.json
```

The script verifies the node's chain ID and finalized block, waits for both
indexers to expose that exact block hash and height, and compares each reader's
serialized registry **and activated ACC** state with the node's
`midnight_contractState` bytes at that block before admitting the known mapping.
It refuses a missing, moved or unsupported contract target, a wrong chain,
lagging or disagreeing indexer, mismatched contract bytes, and a block no
longer canonical on the node. The receipt records the two verified state
hashes; it is created once with private file permissions and contains public
pins, origins and limits, never the project ID. The witness URL must use a
separate backend:
two origins that proxy the same provider are not independent.

This checks one operator-supplied known mapping against a configured node.
Matching bytes are not a cryptographic state-inclusion proof. The check cannot
prove that the mapping was independently observed, that the readers are
separately operated, or that future online lookups remain fresh. Keep the
browser online profile disabled until those provider and ownership gates are
evidenced separately.

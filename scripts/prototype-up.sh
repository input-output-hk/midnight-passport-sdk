#!/usr/bin/env bash
# Starts the Passport prototype in order: localnet (node, proof server, then the indexer)
# -> service -> dapp, inside the Nix shell.
#
#   PASSPORT_CONTRACT_DIR=<fetch-acc.sh output> PASSPORT_MANIFEST_SHA256=<hash> pnpm prototype:up
#   bash scripts/prototype-up.sh --check      # read-only preflight; starts nothing
#
# The Midnight stack comes from infra/networks/$MIDNIGHT_STACK.env (default `undeployed`, the local
# Docker localnet). The localnet is started only for `undeployed`; any other stack is used as the
# file describes it, and needs a separately funded PASSPORT_SPONSOR_SEED_FILE
# (or PASSPORT_SPONSOR_SEED; see infra/networks/testnet.env.example).
#
# The script never stops anything it did not start: a port that is taken is reported with its
# occupant and the script exits, leaving you to stop it.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
# Host ports of the Passport localnet (non-default, so another localnet can keep running).
set -a
# shellcheck source=../infra/localnet/ports.env
. "$root/infra/localnet/ports.env"
set +a

# The Midnight stack: MN_NETWORK_ID and the four MN_*_URL variables, which the service and the
# reference client read, and PASSPORT_NETWORK_ID, which pins the dapp build and the e2e.
stack="${MIDNIGHT_STACK:-undeployed}"
[[ "$stack" =~ ^[a-z0-9][a-z0-9-]*$ ]] || {
  echo "prototype-up: MIDNIGHT_STACK must be lower-case letters, digits and hyphens, got \"$stack\"." >&2
  exit 2
}
stack_file="$root/infra/networks/$stack.env"
[ -f "$stack_file" ] || {
  echo "prototype-up: $stack_file not found (stacks: $(cd "$root/infra/networks" && ls -- *.env 2>/dev/null | sed 's/\.env$//' | paste -sd, -))." >&2
  exit 2
}
set -a
# shellcheck source=/dev/null
. "$stack_file"
set +a
if [ "${PASSPORT_COMPAT_PROVER:-0}" != 0 ]; then
  [ "${PASSPORT_COMPAT_PROVER:-}" = 1 ] && [ "$stack" = shared-ledger9 ] || {
    echo "prototype-up: PASSPORT_COMPAT_PROVER=1 applies only to shared-ledger9." >&2
    exit 2
  }
  compat_port="${PASSPORT_COMPAT_PROVER_PORT:-16301}"
  [[ "$compat_port" =~ ^[1-9][0-9]{3,4}$ ]] && [ "$compat_port" -le 65535 ] || {
    echo "prototype-up: PASSPORT_COMPAT_PROVER_PORT must be a loopback port from 1000 to 65535." >&2
    exit 2
  }
  compat_url="http://127.0.0.1:$compat_port"
  compat_version=$(curl --noproxy '*' --fail --silent --show-error --max-time 4 "$compat_url/version") || {
    echo "prototype-up: isolated Compact 0.35 proof server is unavailable." >&2
    exit 1
  }
  [ "$compat_version" = 9.0.0-rc.8 ] || {
    echo "prototype-up: isolated proof server must be pinned 9.0.0-rc.8; got $compat_version." >&2
    exit 1
  }
  if [ -n "${PASSPORT_PUBLIC_PROOF_SERVER_URL:-}" ] && [ "$PASSPORT_PUBLIC_PROOF_SERVER_URL" != "$compat_url" ]; then
    echo "prototype-up: PASSPORT_PUBLIC_PROOF_SERVER_URL must match the isolated prover in compat mode." >&2
    exit 1
  fi
  export MN_PROOF_SERVER_URL="$compat_url"
  export PASSPORT_PUBLIC_PROOF_SERVER_URL="$compat_url"
  echo "prototype-up: using isolated Compact 0.35 prover at $compat_url; shared node and v4 indexer remain attached."
fi
if [ "${PASSPORT_DEDICATED_RELEASE_PROVER:-0}" != 0 ]; then
  [ "${PASSPORT_DEDICATED_RELEASE_PROVER:-}" = 1 ] && [ "$stack" = shared-ledger9 ] &&
    [ "${PASSPORT_CANDIDATE_LOCAL:-0}" = 1 ] && [ "${PASSPORT_COMPAT_PROVER:-0}" = 0 ] || {
    echo "prototype-up: the dedicated release prover needs the shared Ledger 9 candidate profile." >&2
    exit 2
  }
  release_url=http://127.0.0.1:16320
  release_version=$(curl --noproxy '*' --fail --silent --show-error --max-time 4 "$release_url/version") || {
    echo "prototype-up: dedicated release proof server is unavailable." >&2
    exit 1
  }
  [ "$release_version" = 9.0.2 ] || {
    echo "prototype-up: dedicated release proof server must be pinned 9.0.2; got $release_version." >&2
    exit 1
  }
  if [ -n "${PASSPORT_PUBLIC_PROOF_SERVER_URL:-}" ] && [ "$PASSPORT_PUBLIC_PROOF_SERVER_URL" != "$release_url" ]; then
    echo "prototype-up: PASSPORT_PUBLIC_PROOF_SERVER_URL must match the dedicated release prover." >&2
    exit 1
  fi
  # The shared profile is sourced above and sets port 6300. Override both the
  # service's internal endpoint and the browser endpoint after that source.
  export MN_PROOF_SERVER_URL="$release_url"
  export PASSPORT_PUBLIC_PROOF_SERVER_URL="$release_url"
  echo "prototype-up: using dedicated release prover at $release_url; shared node and v4 indexer remain attached."
fi
for var in MN_NETWORK_ID MN_NODE_URL MN_INDEXER_URL MN_INDEXER_WS_URL MN_PROOF_SERVER_URL; do
  [ -n "${!var:-}" ] || {
    echo "prototype-up: $stack_file does not set $var." >&2
    exit 2
  }
done
export PASSPORT_NETWORK_ID="$MN_NETWORK_ID"
if [ "$stack" = undeployed ]; then
  local_stack=1
  ports=("$MN_NODE_PORT" "$MN_INDEXER_PORT" "$MN_PROOF_PORT" 8787 5173)
else
  local_stack=0
  ports=(8787 5173)
fi

# R23: every port the stack binds must be free before anything starts.
check_ports() {
  command -v lsof >/dev/null 2>&1 || {
    echo "prototype-up: lsof is needed for the port preflight." >&2
    return 1
  }
  local busy=0 port containers listener
  for port in "${ports[@]}"; do
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 || continue
    busy=1
    # A published Docker port is held by Docker's proxy process, so name the container first.
    containers=$(docker ps --filter "publish=$port" --format '{{.Names}} ({{.Image}})' 2>/dev/null || true)
    if [ -n "$containers" ]; then
      while IFS= read -r c; do
        echo "prototype-up: port $port is taken by the docker container $c" >&2
      done <<<"$containers"
    else
      listener=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | awk 'NR > 1 {print $1 " (pid " $2 ")"}' | sort -u | paste -sd, - || true)
      echo "prototype-up: port $port is taken by the process ${listener:-unknown}" >&2
    fi
  done
  if [ "$busy" -ne 0 ]; then
    echo "prototype-up: stop the occupants listed above (docker stop <container>, or quit the process), then retry." >&2
    echo "prototype-up: this script never stops them for you." >&2
    return 1
  fi
  echo "prototype-up: ports ${ports[*]} are free"
}

check_shared_state() {
  [ "$stack" = shared-ledger9 ] || return 0
  if [ -n "${PASSPORT_SPONSOR_SEED:-}" ] && [ -n "${PASSPORT_SPONSOR_SEED_FILE:-}" ]; then
    echo "prototype-up: set only one sponsor seed source for shared-ledger9." >&2
    return 1
  fi
  if [ -n "${PASSPORT_SPONSOR_SEED_FILE:-}" ]; then
    case "$PASSPORT_SPONSOR_SEED_FILE" in
      /*) ;;
      *) echo "prototype-up: PASSPORT_SPONSOR_SEED_FILE must be absolute for shared-ledger9." >&2; return 1 ;;
    esac
    [ -f "$PASSPORT_SPONSOR_SEED_FILE" ] || {
      echo "prototype-up: PASSPORT_SPONSOR_SEED_FILE does not exist." >&2
      return 1
    }
    seed=$(cat "$PASSPORT_SPONSOR_SEED_FILE")
  else
    seed="${PASSPORT_SPONSOR_SEED:-0000000000000000000000000000000000000000000000000000000000000001}"
  fi
  [[ "$seed" =~ ^[0-9a-f]{64}$ ]] || {
    echo "prototype-up: shared-ledger9 needs an exact 32-byte lowercase-hex sponsor seed." >&2
    return 1
  }
  shared_genesis=0
  if [ "$seed" = 0000000000000000000000000000000000000000000000000000000000000001 ]; then
    shared_genesis=1
  fi
  if [ -z "${PASSPORT_SPONSOR_SEED:-}" ] && [ -z "${PASSPORT_SPONSOR_SEED_FILE:-}" ]; then
    export PASSPORT_SPONSOR_SEED="$seed"
    echo "prototype-up: using the shared localnet's public genesis sponsor; use it exclusively."
  fi
}

if [ "${1:-}" = "--check" ]; then
  check_ports
  if [ "$stack" = shared-ledger9 ]; then
    check_shared_state
    if [ "$shared_genesis" -eq 1 ]; then
      node "$root/scripts/midnight-shared-sponsor-lease.mjs" --check "${PASSPORT_REGISTRY_FILE:-}"
    fi
    profile=$(bash "$root/scripts/midnight-attach.sh")
    printf '%s' "$profile" | node "$root/scripts/midnight-shared-state.mjs" --check "${PASSPORT_REGISTRY_FILE:-}"
  fi
  exit $?
fi
[ "$#" -eq 0 ] || {
  echo "usage: [MIDNIGHT_STACK=<name>] $0 [--check]" >&2
  exit 2
}

if [ "$stack" = shared-ledger9 ]; then
  # The service's registry writer inherits this mode for new state files.
  umask 077
  check_ports
  check_shared_state
  if [ "$shared_genesis" -eq 1 ]; then
    node "$root/scripts/midnight-shared-sponsor-lease.mjs" --check "${PASSPORT_REGISTRY_FILE:-}"
  fi
  profile=$(bash "$root/scripts/midnight-attach.sh")
  printf '%s' "$profile" | node "$root/scripts/midnight-shared-state.mjs" --check "${PASSPORT_REGISTRY_FILE:-}"
fi

bash "$root/experiments/acc-0.35/guard.sh"
node "$root/scripts/demo-artifact-pin.mjs"

# The service imports the reference client and its pinned midnight-js packages from the contract
# tree at run time, so that tree needs its own node_modules (no lifecycle scripts, as run.sh does).
if [ "$stack" = shared-ledger9 ]; then
  node "$root/experiments/acc-0.35/prepare-ledger9-client.mjs" "$PASSPORT_CONTRACT_DIR"
elif [ ! -d "$PASSPORT_CONTRACT_DIR/node_modules" ]; then
  echo "prototype-up: installing the contract tree's pinned dependencies (once)"
  (cd "$PASSPORT_CONTRACT_DIR" && npm ci --ignore-scripts --no-audit --no-fund)
fi
# The apps import the workspace packages from their dist/ output.
echo "prototype-up: building the workspace packages"
(cd "$root" && pnpm install --frozen-lockfile >/dev/null && pnpm run build >/dev/null)

if [ "$local_stack" -eq 1 ]; then
  # Docker reports slightly less than the Settings value (8 GB shows as 7.75 GiB), so round.
  min="${ACC_MIN_DOCKER_GIB:-24}"
  have=$(docker info --format '{{.MemTotal}}' | awk '{printf "%.0f", $1/1073741824}')
  if [ "$have" -lt "$min" ]; then
    echo "prototype-up: Docker has ${have} GiB; P-256 proofs need at least ${min} GiB." >&2
    echo "prototype-up: raise it in Docker Desktop -> Settings -> Resources -> Memory, then retry." >&2
    exit 1
  fi
else
  # Only the owned default stack may use the public genesis wallet automatically.
  if [ -n "${PASSPORT_SPONSOR_SEED:-}" ] && [ -n "${PASSPORT_SPONSOR_SEED_FILE:-}" ]; then
    echo "prototype-up: set only one of PASSPORT_SPONSOR_SEED_FILE and PASSPORT_SPONSOR_SEED." >&2
    exit 1
  fi
  if [ -z "${PASSPORT_SPONSOR_SEED:-}" ] && [ -z "${PASSPORT_SPONSOR_SEED_FILE:-}" ]; then
    echo "prototype-up: stack $stack needs a separately funded PASSPORT_SPONSOR_SEED_FILE or PASSPORT_SPONSOR_SEED." >&2
    exit 1
  fi
  if [ -n "${PASSPORT_SPONSOR_SEED_FILE:-}" ] && [ ! -f "$PASSPORT_SPONSOR_SEED_FILE" ]; then
    echo "prototype-up: PASSPORT_SPONSOR_SEED_FILE does not exist." >&2
    exit 1
  fi
fi

check_ports

# The reference client's CONFIG.local, which patch-endpoints.sh points at the MN_* variables.
export MIDNIGHT_NETWORK=local
compose=(docker compose -f "$root/infra/localnet/docker-compose.yml" -f "$root/infra/localnet/docker-compose.macos.yml")
service=""
dapp=""
shared_session=0
shared_genesis_lease=0
shared_service_finished=0
shared_service_status=1
# shellcheck source=midnight-service-drain.sh
. "$root/scripts/midnight-service-drain.sh"

# Kills a process and its descendants by PID (never by name pattern).
kill_tree() {
  local pid=$1 child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}
cleanup() {
  local drained=0
  trap - EXIT INT TERM
  if [ -n "$dapp" ]; then
    kill_tree "$dapp"
    wait "$dapp" 2>/dev/null || true
  fi
  if [ -z "$service" ] && [ "$shared_genesis_lease" -eq 1 ]; then
    # Startup failed before the service could open the wallet. Release only
    # this launcher's pinned sponsor lease; chain markers remain for audit.
    if node "$root/scripts/midnight-shared-sponsor-lease.mjs" --finish "$PASSPORT_REGISTRY_FILE"; then
      shared_genesis_lease=0
    else
      echo "prototype-up: pre-service sponsor lease remains retained; reconcile before reuse." >&2
    fi
  fi
  if [ -n "$service" ]; then
    if [ "$stack" = shared-ledger9 ]; then
      if [ "$shared_service_finished" -eq 1 ]; then
        # Only the direct service's successful shutdown is a drain receipt.
        [ "$shared_service_status" -eq 0 ] && drained=1
      elif drain_shared_service "$service"; then drained=1; fi
    else
      kill_tree "$service"
      wait "$service" 2>/dev/null || true
    fi
  fi
  if [ "$shared_session" -eq 1 ] && [ "$drained" -eq 1 ]; then
    # The sponsor lease must outlive every local entry point, even when a
    # wrapper's direct child exited while its service or Vite child survived.
    # Wait briefly for normal listener close before treating it as uncertain.
    quiet=0
    for _ in $(seq 1 5); do
      if passport_demo_ports_quiet 8787 5173; then quiet=1; break; fi
      sleep 1
    done
    [ "$quiet" -eq 1 ] || drained=0
  fi
  if [ "$shared_session" -eq 1 ] && [ "$drained" -eq 1 ]; then
    # The service is quiescent before the last indexed block becomes the new
    # durable anchor. If attach/finalization fails, retain the active marker.
    if profile=$(bash "$root/scripts/midnight-attach.sh") &&
      printf '%s' "$profile" | node "$root/scripts/midnight-shared-state.mjs" --finish "$PASSPORT_REGISTRY_FILE"; then
      if [ "$shared_genesis_lease" -eq 1 ]; then
        node "$root/scripts/midnight-shared-sponsor-lease.mjs" --finish "$PASSPORT_REGISTRY_FILE" ||
          echo "prototype-up: native sponsor lease remains retained; reconcile before reuse." >&2
      fi
    else
      echo "prototype-up: shared session and sponsor lease remain fenced; reconcile before reuse." >&2
    fi
  elif [ "$shared_session" -eq 1 ]; then
    echo "prototype-up: shared session remains fenced without a successful service drain." >&2
  fi
  # Only the containers this script started; the volumes stay, so a rerun resumes the same chain.
  if [ "$local_stack" -eq 1 ]; then "${compose[@]}" stop >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$local_stack" -eq 1 ]; then
  [ -f "$root/infra/localnet/.env" ] || printf 'APP__INFRA__SECRET=%s\n' "$(openssl rand -hex 32)" >"$root/infra/localnet/.env"

  echo "prototype-up: starting the node and the proof server"
  "${compose[@]}" up -d --wait node proof-server

  # The indexer's SPO client fails on a chain still at genesis ("block number 1 not found"):
  # start it only once the node has produced a couple of blocks.
  height=0
  for _ in $(seq 1 90); do
    height=$(curl -s -H 'content-type: application/json' \
      -d '{"id":1,"jsonrpc":"2.0","method":"chain_getHeader","params":[]}' "$MN_NODE_URL" |
      node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{console.log(parseInt(JSON.parse(s).result.number,16))}catch{console.log(0)}})' || echo 0)
    [ "${height:-0}" -ge 2 ] && break
    sleep 2
  done
  [ "${height:-0}" -ge 2 ] || {
    echo "prototype-up: the node did not reach block 2 within 3 minutes." >&2
    exit 1
  }
  echo "prototype-up: node at block $height; starting the indexer"
  "${compose[@]}" up -d --wait indexer
else
  echo "prototype-up: stack $stack: using the endpoints in $stack_file; no localnet is started"
fi

if [ "$stack" = shared-ledger9 ]; then
  # Recheck after the build/startup delay, then fence this session before
  # opening the sponsor wallet or service port.
  profile=$(bash "$root/scripts/midnight-attach.sh")
  if [ "$shared_genesis" -eq 1 ]; then
    node "$root/scripts/midnight-shared-sponsor-lease.mjs" --begin "$PASSPORT_REGISTRY_FILE"
    shared_genesis_lease=1
  fi
  printf '%s' "$profile" | node "$root/scripts/midnight-shared-state.mjs" --begin "$PASSPORT_REGISTRY_FILE"
  shared_session=1
fi

echo "prototype-up: starting the service"
if [ "$stack" = shared-ledger9 ]; then
  # Direct child preserves the service shutdown handler's exit status. pnpm's
  # wrapper can exit after forwarding SIGTERM without proving wallet drain.
  if [ "${PASSPORT_NODE_SOURCE_LOADER:-0}" = 1 ]; then
    # Pinned Node's transform-types avoids tsx/esbuild when macOS blocks its
    # native helper. Keep the service's wallet add-ons enabled.
    (cd "$root/apps/passport-service" && exec node --experimental-transform-types \
      --experimental-loader "$root/scripts/passport-source-loader.mjs" src/main.ts) &
  else
    (cd "$root/apps/passport-service" && exec node --import tsx src/main.ts) &
  fi
else
  (cd "$root" && exec pnpm prototype:service) &
fi
service=$!
echo "prototype-up: owned service child PID $service"
for _ in $(seq 1 90); do
  curl -sf http://127.0.0.1:8787/config >/dev/null 2>&1 && break
  kill -0 "$service" 2>/dev/null || {
    echo "prototype-up: the service exited before it was ready." >&2
    exit 1
  }
  sleep 2
done
curl -sf http://127.0.0.1:8787/config >/dev/null 2>&1 || {
  echo "prototype-up: the service did not answer /config within 3 minutes." >&2
  exit 1
}

echo "prototype-up: starting the dapp at http://localhost:5173 (Ctrl-C stops the dapp, the service and the localnet)"
cd "$root"
dapp_command=(node node_modules/vite/bin/vite.js)
if [ "${PASSPORT_DEDICATED_RELEASE_PROVER:-0}" = 1 ]; then
  [ "${PASSPORT_CANDIDATE_LOCAL:-0}" = 1 ] || {
    echo "prototype-up: the dedicated release prover needs the candidate local profile." >&2
    exit 2
  }
  # Vite/Rolldown is the only process that needs WASI. Keep the service's
  # native wallet add-ons and sponsor process on their normal runtime.
  dapp_command=(env NODE_OPTIONS=--no-addons NAPI_RS_FORCE_WASI=error node node_modules/vite/bin/vite.js)
elif [ "${PASSPORT_VITE_WASI:-0}" = 1 ]; then
  # Vite's native Rolldown binding can stall in macOS dyld on some hosts.
  # Its WASI binding changes only the page process, not the wallet service.
  dapp_command=(env NODE_OPTIONS=--no-addons NAPI_RS_FORCE_WASI=error node node_modules/vite/bin/vite.js)
fi
if [ "$stack" = shared-ledger9 ]; then
  # A signal to this launcher interrupts wait. An early service exit must also
  # stop the page and enter cleanup; waiting only for Vite leaves a live page.
  (cd "$root/apps/passport-dapp" && exec "${dapp_command[@]}") &
  dapp=$!
  echo "prototype-up: owned dapp child PID $dapp"
  wait_shared_demo_child "$service" "$dapp"
  if [ "$shared_finished_pid" = "$service" ]; then
    shared_service_finished=1
    shared_service_status=$shared_finished_status
    echo "prototype-up: owned service child exited ($shared_service_status); stopping the page." >&2
    # Even a clean, unexpected service exit makes this demo unavailable. The
    # cleanup trap may release the lease only after page/port/chain checks.
    exit 1
  fi
  [ "$shared_finished_pid" = "$dapp" ] || {
    echo 'prototype-up: child exit identity is unknown; retaining the sponsor lease.' >&2
    exit 1
  }
  exit "$shared_finished_status"
else
  (cd "$root/apps/passport-dapp" && exec "${dapp_command[@]}")
fi

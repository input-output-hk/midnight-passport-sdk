#!/usr/bin/env bash
# Source this from the launcher: wait can only observe its own direct child.

midnight_service_tree_pids() {
  local pid=$1 child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    midnight_service_tree_pids "$child"
  done
  printf '%s\n' "$pid"
}

drain_shared_service() {
  local pid=$1 observed deadline child quiet
  kill -0 "$pid" 2>/dev/null || return 1
  observed=$(midnight_service_tree_pids "$pid")
  kill -TERM "$pid" 2>/dev/null || return 1
  # passport-service exits 0 only after closing admission, host mutations and
  # wallet work. Its shutdown handler exits 1 on a failed or timed-out drain.
  wait "$pid" || return 1
  deadline=$((SECONDS + 15))
  while [ "$SECONDS" -lt "$deadline" ]; do
    quiet=1
    for child in $observed; do
      if kill -0 "$child" 2>/dev/null; then quiet=0; break; fi
    done
    [ "$quiet" -eq 1 ] && return 0
    sleep 1
  done
  return 1
}

# The direct child can exit while a wrapper or loader leaves its listener in
# this launcher's process group. A successful wait alone is not lease finality.
passport_demo_ports_quiet() {
  command -v lsof >/dev/null 2>&1 || {
    echo 'prototype-up: cannot verify demo listeners without lsof; retain lease.' >&2
    return 1
  }
  local port listeners output status busy=0
  for port in "$@"; do
    status=0
    output=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>&1) || status=$?
    if [ "$status" -gt 1 ] || { [ "$status" -eq 1 ] && [ -n "$output" ]; }; then
      echo "prototype-up: cannot verify port $port; retain lease." >&2
      return 1
    fi
    listeners=$(printf '%s\n' "$output" | awk 'NR > 1 {print $2}' | sort -u | paste -sd, -)
    if [ -n "$listeners" ]; then
      echo "prototype-up: port $port still has listener PID(s) $listeners; retain lease." >&2
      busy=1
    fi
  done
  [ "$busy" -eq 0 ]
}

# Wait for whichever direct child exits first. `wait "$dapp"` alone leaves the
# page alive if the sponsor service dies, so the wrapper never reaches cleanup.
# Called in the launcher's own shell: `wait` cannot observe its children from a
# command substitution or a subshell.
wait_shared_demo_child() {
  local service_pid=$1 dapp_pid=$2
  shared_finished_pid=''
  shared_finished_status=0
  if wait -n -p shared_finished_pid "$service_pid" "$dapp_pid"; then
    return 0
  else
    shared_finished_status=$?
  fi
  # A child can exit before wait -n registers it. In that case recover only
  # the saved exit status of an already-ended direct child; never wait forever
  # on the still-running sibling.
  if [ -z "$shared_finished_pid" ]; then
    if ! kill -0 "$service_pid" 2>/dev/null; then
      shared_finished_pid=$service_pid
    elif ! kill -0 "$dapp_pid" 2>/dev/null; then
      shared_finished_pid=$dapp_pid
    else
      echo 'prototype-up: cannot identify the exited child; retain the sponsor lease.' >&2
      return 1
    fi
    if wait "$shared_finished_pid"; then shared_finished_status=0
    else shared_finished_status=$?; fi
  fi
  return 0
}

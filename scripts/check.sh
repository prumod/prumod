#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/timing.sh

scope=${1:-full}
step=scope
child=
signal=
# Each step runs as its own process group, so an interrupt reaches the whole step and not just bash.
set -m

# The last line on every exit path, including failure and SIGINT/SIGTERM, so a log that ends here
# is a verdict and a log that does not was killed (SIGKILL cannot be trapped).
verdict() {
  local code=$? duration="$((SECONDS))s"
  trap - EXIT
  if [[ -n "$signal" ]]; then
    printf 'CHECK RESULT: interrupted at %s (%s, %s, exit %d, %s)\n' "$step" "$scope" "$signal" "$code" "$duration"
  elif ((code == 0)); then
    printf 'CHECK RESULT: pass (%s, %s)\n' "$scope" "$duration"
  else
    printf 'CHECK RESULT: fail at %s (%s, exit %d, %s)\n' "$step" "$scope" "$code" "$duration"
  fi
  exit "$code"
}

interrupt() {
  signal=$1
  # Let the whole step exit and clean up (the test wrapper tears down its containers) before the
  # verdict prints, so nothing writes after it. A step that ignores SIGTERM is killed after 2 minutes.
  if [[ -n "$child" ]]; then
    kill -TERM -- "-$child" 2>/dev/null || true
    for _ in $(seq 1 1200); do
      kill -0 -- "-$child" 2>/dev/null || break
      sleep 0.1
    done
    kill -KILL -- "-$child" 2>/dev/null || true
    wait "$child" 2>/dev/null || true
  fi
  exit $((128 + $2))
}

trap verdict EXIT
trap 'interrupt SIGINT 2' INT
trap 'interrupt SIGTERM 15' TERM

run() {
  printf '\nChecking: %s\n' "$*"
  local command="$*"
  step="${command#bun run }"
  timed "$step" "$@" &
  child=$!
  if wait "$child"; then
    child=
    return 0
  else
    status=$?
    child=
    printf 'FAILED (%s). Reproduce from the repository root: %s\n' "$status" "$*" >&2
    return "$status"
  fi
}

# Scopes route each check to the earliest layer that fits its cost:
# commit runs seconds-long checks, push adds the medium-cost compile checks,
# and full (required "Agent checks" CI and `bun run check`) runs everything.
# Tests stay in full only: CI repeats them authoritatively for every PR, and
# test-first work already runs the relevant tests while changing behaviour.
case "$scope" in
commit | push | full) ;;
*)
  printf 'Expected commit, push, or full check scope.\n' >&2
  exit 2
  ;;
esac

run bun run format:check
run bun run lint
run bun run lint:boundaries
[[ "$scope" == commit ]] && exit 0

run bun run typecheck
run bun run build
[[ "$scope" == push ]] && exit 0

# The hooks check links at commit and push; the snapshots they validate have no Git data.
run bun run check:links
# Proves the boundary rules themselves; they change rarely, so CI suffices.
run bun run test:boundaries
# Advisory data requires the network.
run bun run audit
run bun run test:fast:run
run bun run test:browser:run

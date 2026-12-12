#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/timing.sh

scope=${1:-full}
step=scope
signal=

# The last line check.sh itself prints, on every exit path. Steps run in the foreground, so bash
# runs this trap only after the step has returned and cleaned up. SIGKILL cannot be trapped: a log
# without this line did not finish and is not a pass.
verdict() {
  local code=$? duration="${SECONDS}s"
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

trap verdict EXIT
trap 'signal=SIGINT; exit 130' INT
trap 'signal=SIGTERM; exit 143' TERM

run() {
  printf '\nChecking: %s\n' "$*"
  local command="$*"
  step="${command#bun run }"
  if timed "$step" "$@"; then return 0; else
    status=$?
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
# Every repository pair has a contract test, and Vitest lists every test file; both read the tree and take seconds.
run bun run check:test-guards
# Proves the test guards' own rules on in-memory fixtures.
run bun run test:test-guards
# Proves the boundary rules themselves; they change rarely, so CI suffices.
run bun run test:boundaries
# Advisory data requires the network.
run bun run audit
run bun run test:fast:run
run bun run test:browser:run

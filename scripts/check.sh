#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/timing.sh

scope=${1:-full}
step=scope
signal=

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

case "$scope" in
commit | push | static | full) ;;
*)
  printf 'Expected commit, push, or full check scope.\n' >&2
  exit 2
  ;;
esac

run bun run format:check
run bun run lint
run bun run lint:comments
run bun run lint:boundaries
run bun run check:lifecycle-writes
[[ "$scope" == commit ]] && exit 0

run bun run typecheck
run bun run build
[[ "$scope" == push ]] && exit 0

run bun run check:links
run bun run check:test-guards
run bun run eval:assistant:check
run bun run test:test-guards
run bun run test:boundaries
run bun run audit
[[ "$scope" == static ]] && exit 0
run bun run test:unit
run bun run test:integration
run bun run test:system:run
run bun run test:e2e:run

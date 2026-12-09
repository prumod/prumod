#!/usr/bin/env bash
# Decides whether the Codex learning test (#272) may run: exit 0 when it may, exit 1 with one `SKIP ...` line
# on stdout when it may not. Called by run.sh, which sets LEARNING_CODEX=1 only on exit 0.
# Order matters: the operator's acknowledgement and CODEX_HOME are checked before any Codex call, so a
# machine that has not confirmed the free account never starts Codex, not even for `--version`.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../../../.." || exit 1

if [ -z "${CODEX_HOME:-}" ] || [ "${PRUMOD_EVAL_FREE_ACCOUNT:-}" != "confirmed" ]; then
  echo "SKIP codex learning test: set CODEX_HOME (the folder with the Codex login) and PRUMOD_EVAL_FREE_ACCOUNT=confirmed."
  exit 1
fi

# A home that cannot be listed is not an empty home: fail closed (harness/codexHarness.ts, launchProblem).
if ! ls -A "$CODEX_HOME" >/dev/null 2>&1; then
  echo "SKIP codex learning test: CODEX_HOME cannot be listed."
  exit 1
fi

# A global instruction or configuration file in the home changes what a trial reads (harness/codexHarness.ts, launchProblem).
for entry in AGENTS.md AGENTS.override.md config.toml hooks.json; do
  if [ -e "$CODEX_HOME/$entry" ]; then
    echo "SKIP codex learning test: CODEX_HOME holds $entry; use a folder with the login only."
    exit 1
  fi
done

if compgen -G "$CODEX_HOME/*.config.toml" >/dev/null; then
  echo "SKIP codex learning test: CODEX_HOME holds a configuration file; use a folder with the login only."
  exit 1
fi

CODEX_PINNED="$(sed -n 's/^export const CODEX_VERSION = "\([0-9.]*\)";$/\1/p' apps/web/evals/assistant/harness/codexHarness.ts)"
CODEX_FOUND="$(codex --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)"

if [ -z "$CODEX_FOUND" ]; then
  echo "SKIP codex learning test: the codex CLI is not installed on this machine."
  exit 1
fi

if [ "$CODEX_FOUND" != "$CODEX_PINNED" ]; then
  echo "SKIP codex learning test: the harness pins Codex $CODEX_PINNED, and this machine has $CODEX_FOUND."
  exit 1
fi

exit 0

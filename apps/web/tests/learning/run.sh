#!/usr/bin/env bash
# Runs the learning tests against the real systems they describe (issue #337). On demand only:
# `bun run test:learning`. They are not part of `bun run check`, `bun run test` or the Git hooks.
# A test whose tool or credential is missing skips with a message. The PostgreSQL container is removed on exit.
# The Codex test (#272) sends one real request to the Codex account: it needs Codex at the version the harness
# pins, CODEX_HOME with the login only (no AGENTS.md or configuration file), and PRUMOD_EVAL_FREE_ACCOUNT=confirmed
# (the operator says the account is free; the CLI does not show the plan). codexGate.sh decides, and the test checks again.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../../../.." || exit 1
status=0

IMAGE="$(sed -n 's/^ *image: *\(postgres:18\.6@sha256:[0-9a-f]*\)$/\1/p' compose.test.yaml)"
NAME="learning-pg18-$$"
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1; }
trap cleanup EXIT

if docker info >/dev/null 2>&1; then
  export LEARNING_OWNER_PW="$(openssl rand -hex 16)"
  export LEARNING_BACKUP_PW="$(openssl rand -hex 16)"
  export LEARNING_CONTAINER="$NAME"
  export POSTGRES_PASSWORD="$LEARNING_OWNER_PW"
  docker run -d --name "$NAME" -e POSTGRES_PASSWORD -p 127.0.0.1::5432 "$IMAGE" >/dev/null || exit 1
  export LEARNING_PG_HOST=127.0.0.1
  LEARNING_PG_PORT="$(docker port "$NAME" 5432/tcp | sed -n 1p | awk -F: '{print $NF}')"
  export LEARNING_PG_PORT
  # The official image starts a temporary server during initdb, then restarts; wait for the final one.
  for _ in $(seq 1 90); do
    pg_isready -h 127.0.0.1 -p "$LEARNING_PG_PORT" -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
  sleep 3
else
  echo "SKIP backup-pg learning tests: docker is not available, so no throwaway PostgreSQL 18.6 container starts."
fi

# An inherited LEARNING_CODEX=1 must not survive a skip: the gate sets it on its own pass only.
unset LEARNING_CODEX
if CODEX_GATE="$(bash "$HERE/codexGate.sh")"; then
  export LEARNING_CODEX=1
else
  echo "$CODEX_GATE"
fi

node node_modules/vitest/vitest.mjs run --reporter=verbose --config apps/web/tests/learning/vitest.learning.config.ts || status=1
exit "$status"

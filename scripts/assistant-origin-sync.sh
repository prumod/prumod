#!/usr/bin/env bash
# Keeps one stage's assistant origin listener on the revision that stage has deployed (#396).
#
# Usage: scripts/assistant-origin-sync.sh <testing|production>
#
# Each stage has its own checkout, ${ASSISTANT_ORIGIN_HOME:-$HOME/.local/share/assistant-origin}/<stage>,
# which the systemd user unit assistant-origin-<stage>.service runs from (WorkingDirectory=<checkout>/apps/assistant).
# The script reads the revision from the stage's /healthz, moves the checkout to that commit (detached),
# installs the locked dependencies and restarts the unit. When the checkout is already on that revision it
# changes nothing, so a timer can run it often. It never touches a work checkout.
#
# Exit status: 0 when the listener runs the deployed revision, 1 otherwise.

set -euo pipefail

stage="${1-}"
case "$stage" in
  testing) healthz="https://cairn-testing.prumod.eu/healthz" ;;
  production) healthz="https://cairn.prumod.eu/healthz" ;;
  *)
    echo "usage: $0 <testing|production>" >&2
    exit 1
    ;;
esac

repository="${ASSISTANT_ORIGIN_REPOSITORY:-https://github.com/prumod/prumod.git}"
checkout="${ASSISTANT_ORIGIN_HOME:-$HOME/.local/share/assistant-origin}/$stage"
unit="assistant-origin-$stage.service"
# Written only after the listener has restarted on a revision, so a fresh clone or a failed install
# never reads as synced.
stamp="$checkout/.git/assistant-origin-revision"

revision="$(curl -fsS -m 20 "$healthz" | jq -r '.revision // empty')"
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  echo "FAIL  $stage: $healthz did not name a revision" >&2
  exit 1
fi

if [[ ! -d "$checkout/.git" ]]; then
  mkdir -p "$(dirname "$checkout")"
  git clone --quiet --no-checkout "$repository" "$checkout"
fi

current="$(cat "$stamp" 2>/dev/null || true)"
if [[ "$current" == "$revision" ]] && systemctl --user is-active --quiet "$unit"; then
  echo "OK    $stage: already on ${revision:0:8}"
  exit 0
fi

git -C "$checkout" fetch --quiet origin "$revision"
git -C "$checkout" -c advice.detachedHead=false checkout --quiet --force --detach "$revision"
(cd "$checkout" && bun install --frozen-lockfile --ignore-scripts >/dev/null)

systemctl --user restart "$unit"
sleep 2
if ! systemctl --user is-active --quiet "$unit"; then
  echo "FAIL  $stage: $unit did not start on ${revision:0:8}" >&2
  exit 1
fi

printf '%s\n' "$revision" >"$stamp"
echo "OK    $stage: moved ${current:0:8} -> ${revision:0:8} and restarted $unit"

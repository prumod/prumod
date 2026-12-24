#!/usr/bin/env bash

set -euo pipefail

stage="${1-}"
case "$stage" in
  testing) healthz="https://testing.prumod.eu/healthz" ;;
  production) healthz="https://prumod.eu/healthz" ;;
  *)
    echo "usage: $0 <testing|production>" >&2
    exit 1
    ;;
esac

repository="${ASSISTANT_ORIGIN_REPOSITORY:-https://github.com/prumod/prumod.git}"
checkout="${ASSISTANT_ORIGIN_HOME:-$HOME/.local/share/assistant-origin}/$stage"
unit="assistant-origin-$stage.service"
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

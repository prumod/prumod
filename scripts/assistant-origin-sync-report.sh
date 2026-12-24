#!/usr/bin/env bash
# Records and reports how one stage's assistant-origin-sync run ended.
#
# Usage: assistant-origin-sync-report.sh <testing|production>
#
# assistant-origin-sync@<stage>.service runs it as ExecStopPost, so systemd starts it after every run,
# also one that failed, was killed at TimeoutStartSec or could not start its program, and names the
# result in SERVICE_RESULT. A good run saves its time in <stage>.last-success and pings its monitor
# (packages/infra/src/jobMonitors.ts); any other result pings the monitor's /fail.
#
# Exit status: 0 when the monitor got the ping, 1 otherwise, which leaves the unit failed.

set -euo pipefail

stage="${1-}"
case "$stage" in
  testing | production) ;;
  *)
    echo "usage: $0 <testing|production>" >&2
    exit 1
    ;;
esac

home="${ASSISTANT_ORIGIN_HOME:-$HOME/.local/share/assistant-origin}"
outcome="/fail"

if [[ "${SERVICE_RESULT:?systemd sets it for ExecStopPost}" == success ]]; then
  mkdir -p "$home"
  date -u +%Y-%m-%dT%H:%M:%SZ >"$home/$stage.last-success"
  outcome=""
fi

curl -fsS -m 10 --retry 3 -o /dev/null \
  "${HEALTHCHECKS_PING_URL:?set it in ~/.config/assistant-origin/sync.env}/assistant-origin-sync-$stage$outcome"

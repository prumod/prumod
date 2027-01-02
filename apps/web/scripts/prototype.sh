#!/usr/bin/env bash
# PROTOTYPE stack: writable development stage on 127.0.0.1 with fictional data.
#   bash apps/web/scripts/prototype.sh start|stop|restart|status
set -euo pipefail
cd "$(dirname "$0")/../../.."
run=proto-q6
port="${PRUMOD_VERIFY_PORT:-4876}"
verify=.agents/skills/verify-prumod/helpers/verify.mjs
export PRUMOD_VERIFY_STATE_ROOT="$HOME/.local/state/prumod-prototype"
export PRUMOD_PUBLIC_ORIGIN="https://dell-precision-5810.tail4aacd1.ts.net:4877"

start() {
  bun run build
  PRUMOD_VERIFY_PORT="$port" node "$verify" launch "$run" --stage=development
  state="$PRUMOD_VERIFY_STATE_ROOT/$run/state.json"
  read -r neon database < <(node -p "const s=require('$state'); s.neonPort+' '+s.databaseName")
  DATABASE_URL="postgres://postgres:local-test-only@db.localtest.me:$neon/$database" \
    bun apps/web/scripts/seedPrototypeDiscovery.ts
  echo "Open http://127.0.0.1:$port/prototype/entrar"
}

case "${1:-start}" in
  start) start ;;
  stop) node "$verify" cleanup "$run" ;;
  restart) node "$verify" cleanup "$run" || true; start ;;
  status) node "$verify" doctor "$run" ;;
  *) echo "usage: $0 start|stop|restart|status" >&2; exit 2 ;;
esac

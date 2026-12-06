#!/usr/bin/env bash
# Learning test for #272: can OpenCode call a local MCP tool in --standalone mode with a free model, in an empty
# working directory, and report it in --format json? Moved from the spike for issue #337. One trivial prompt on a
# free model. The token is generated per run, so the reply cannot be guessed.
# Exits 0 when verified or skipped (opencode is not installed, or is not the pinned version), and 1 when the tool output did not reach the run.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MODEL="${LEARNING_OC_MODEL:-opencode/deepseek-v4.1-flash-free}"

if ! command -v opencode >/dev/null 2>&1; then
  echo "SKIP opencode MCP learning test: the opencode CLI is not installed on this machine."
  exit 0
fi

# The findings hold for the version the spike tested; another version may behave differently.
PINNED_VERSION="2.4.5"
FOUND_VERSION="$(opencode --version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)"
if [ "$FOUND_VERSION" != "$PINNED_VERSION" ]; then
  echo "SKIP opencode MCP learning test: it pins opencode $PINNED_VERSION, and this machine has ${FOUND_VERSION:-an unknown version}."
  exit 0
fi

TOKEN="LEARNING-$(openssl rand -hex 6)"
RUN_DIR="$(mktemp -d /tmp/learning-oc-mcp-XXXX)"
trap 'rm -rf "$RUN_DIR"' EXIT

echo "opencode version: $FOUND_VERSION"
echo "model: $MODEL"
MODELS="$(opencode models 2>/dev/null)"
if ! grep -qx "$MODEL" <<< "$MODELS"; then
  echo "FAIL: model $MODEL is not in 'opencode models'"
  exit 1
fi

cat > "$RUN_DIR/opencode.json" <<JSON
{
  "\$schema": "https://opencode.ai/config.json",
  "mcp": {
    "learning": {
      "type": "local",
      "command": ["node", "$HERE/mcp-echo-server.mjs"],
      "enabled": true
    }
  }
}
JSON

cd "$RUN_DIR" && LEARNING_ECHO_TOKEN="$TOKEN" timeout 170 opencode run --standalone --format json --model "$MODEL" \
  "Call the learning_fact tool, then reply with the exact token it returns and nothing else." \
  > "$RUN_DIR/events.jsonl" 2> "$RUN_DIR/stderr.txt"
echo "exit: $?"

echo "tool events mentioning learning_fact: $(grep -c 'learning_fact' "$RUN_DIR/events.jsonl")"
echo "token returned by the tool appears in the run: $(grep -c "$TOKEN" "$RUN_DIR/events.jsonl")"
grep -o '"cost":[0-9.]*' "$RUN_DIR/events.jsonl" | sort | uniq -c
if grep -q "$TOKEN" "$RUN_DIR/events.jsonl" && grep -q 'learning_fact' "$RUN_DIR/events.jsonl"; then
  echo "RESULT: verified (MCP tool called and its output reached the run)"
else
  echo "RESULT: not verified (the events and stderr were in the temporary directory, removed on exit)"
  head -c 800 "$RUN_DIR/stderr.txt"
  exit 1
fi

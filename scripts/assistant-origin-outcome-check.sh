#!/usr/bin/env bash
# Outcome check for the assistant origin tunnel (goal 337-assistant-origin-e2e).
#
# The service tokens are read from Alchemy's local state of the tunnel stack (git-ignored), unless the
# environment already sets them. Values are held in shell variables only and never printed:
#   ASSISTANT_ORIGIN_TESTING_CLIENT_ID, ASSISTANT_ORIGIN_TESTING_CLIENT_SECRET
#   ASSISTANT_ORIGIN_PRODUCTION_CLIENT_ID, ASSISTANT_ORIGIN_PRODUCTION_CLIENT_SECRET
# The state directory defaults to the stack's state in this checkout (the one that deployed the stack holds it);
# override with ASSISTANT_ORIGIN_STATE_DIR.
#
# Positive check, per stage: a request with that stage's service token, sent to its hostname with no
# assertion, must get the listener's own refusal: status 401 and the JSON body {"error":"unauthorized"}.
# Access also answers 401 to an invalid token, so the body is what proves the listener answered.
#
# Negative checks: no token gets Access's 403; each stage's token is refused on the other hostname (403).
#
# Exit status: 0 when every check passes, 1 otherwise.

set -uo pipefail

probe_path="/v1/conversations/00000000-0000-4000-8000-000000000000"
state_dir="${ASSISTANT_ORIGIN_STATE_DIR:-$(cd "$(dirname "$0")/.." && pwd)/packages/infra/.alchemy/state/assistant-origin/assistant-origin}"
failures=0

# Reads one stage's token from its state file into the named variables, without echoing them.
load_stage_token() {
  local stage="$1" id_var="$2" secret_var="$3"
  local file="${state_dir}/worker-token-${stage}.json"
  if [[ ! -f "$file" ]]; then
    echo "MISSING  state file for $stage: $file" >&2
    return 1
  fi
  printf -v "$id_var" '%s' "$(jq -r '.attr.clientId // empty' "$file")"
  printf -v "$secret_var" '%s' "$(jq -r '.attr.clientSecret.__redacted__ // empty' "$file")"
  if [[ -z "${!id_var}" || -z "${!secret_var}" ]]; then
    echo "MISSING  client id or secret for $stage in $file" >&2
    return 1
  fi
}

for stage in testing production; do
  upper="$(tr '[:lower:]' '[:upper:]' <<<"$stage")"
  id_var="ASSISTANT_ORIGIN_${upper}_CLIENT_ID"
  secret_var="ASSISTANT_ORIGIN_${upper}_CLIENT_SECRET"
  if [[ -z "${!id_var-}" || -z "${!secret_var-}" ]]; then
    load_stage_token "$stage" "$id_var" "$secret_var" || exit 1
  fi
done

# Sets FETCH_STATUS, FETCH_BODY, FETCH_ACCESS_DOMAIN for one request. Headers go through a curl config on
# stdin, so token values never appear in the process list.
# Usage: fetch <host> [<client-id> <client-secret>]
fetch() {
  local host="$1" client_id="${2-}" client_secret="${3-}"
  local tmp_body tmp_headers
  tmp_body="$(mktemp)"
  tmp_headers="$(mktemp)"

  {
    echo "url = \"https://${host}${probe_path}\""
    echo "max-time = 20"
    echo "silent"
    echo "output = \"${tmp_body}\""
    echo "dump-header = \"${tmp_headers}\""
    if [[ -n "$client_id" ]]; then
      echo "header = \"CF-Access-Client-Id: ${client_id}\""
      echo "header = \"CF-Access-Client-Secret: ${client_secret}\""
    fi
  } | curl -K - >/dev/null 2>&1

  FETCH_STATUS="$(awk 'toupper($1) ~ /^HTTP\// { code = $2 } END { print code }' "$tmp_headers")"
  FETCH_ACCESS_DOMAIN="$(awk -F': ' 'tolower($1) == "cf-access-domain" { print $2 }' "$tmp_headers" | tr -d '\r')"
  FETCH_BODY="$(cat "$tmp_body")"

  rm -f "$tmp_body" "$tmp_headers"
  FETCH_STATUS="${FETCH_STATUS:-000}"
}

check() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    echo "PASS  $name"
  else
    echo "FAIL  $name (expected: $expected; got: $actual)"
    failures=$((failures + 1))
  fi
}

is_listener_refusal() {
  jq -e '.error == "unauthorized"' <<<"$1" >/dev/null 2>&1 && echo true || echo false
}

stages=(testing production)
hosts=(assistant-origin-testing.prumod.eu assistant-origin.prumod.eu)

for index in 0 1; do
  stage="${stages[$index]}"
  host="${hosts[$index]}"
  upper="$(tr '[:lower:]' '[:upper:]' <<<"$stage")"
  id_var="ASSISTANT_ORIGIN_${upper}_CLIENT_ID"
  secret_var="ASSISTANT_ORIGIN_${upper}_CLIENT_SECRET"

  fetch "$host" "${!id_var}" "${!secret_var}"
  check "$stage: service token reaches the listener, which answers 401" "401" "$FETCH_STATUS"
  check "$stage: the 401 body is the listener's own refusal" "true" "$(is_listener_refusal "$FETCH_BODY")"
done

fetch "assistant-origin-testing.prumod.eu"
check "testing: no token is refused by Access (403)" "403" "$FETCH_STATUS"

fetch "assistant-origin.prumod.eu" "$ASSISTANT_ORIGIN_TESTING_CLIENT_ID" "$ASSISTANT_ORIGIN_TESTING_CLIENT_SECRET"
check "testing token refused on production host (403)" "403" "$FETCH_STATUS"

fetch "assistant-origin-testing.prumod.eu" "$ASSISTANT_ORIGIN_PRODUCTION_CLIENT_ID" "$ASSISTANT_ORIGIN_PRODUCTION_CLIENT_SECRET"
check "production token refused on testing host (403)" "403" "$FETCH_STATUS"

if [[ "$failures" -eq 0 ]]; then
  echo "All checks passed."
  exit 0
fi

echo "$failures check(s) failed."
exit 1

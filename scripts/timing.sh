#!/usr/bin/env bash

timed() {
  local name=$1 start=$EPOCHREALTIME status=0
  shift
  "$@" || status=$?
  if [[ -n "${CHECK_TIMINGS_FILE:-}" ]]; then
    printf '{"group":"%s","step":"%s","start":%s,"end":%s,"status":%d}\n' \
      "${CHECK_TIMINGS_GROUP:-}" "$name" "$start" "$EPOCHREALTIME" "$status" >>"$CHECK_TIMINGS_FILE"
  fi
  return "$status"
}

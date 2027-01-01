#!/usr/bin/env bash
set -euo pipefail

export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
export AWS_MAX_ATTEMPTS=2 AWS_RETRY_MODE=standard

aws_r2() {
  aws --endpoint-url "$R2_ENDPOINT" "$@" --cli-connect-timeout 10 --cli-read-timeout 30
}

keep_daily=30
keep_monthly=12
max_stored_bytes=9000000000

s3() { aws_r2 s3 "$@" --only-show-errors; }

files_in() {
  aws_r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$1/" \
    --query 'Contents[].[Key]' --output text | awk -F / -v kind="$1" '$1 == kind'
}

folders_in() { files_in "$1" | awk -F / '{ print $2 }' | sort -u; }

complete_in() {
  files_in "$1" | awk -F / '
    $3 == "manifest.json" { manifest[$2] }
    $3 == "database.dump.age" { dump[$2] }
    END { for (name in manifest) if (name in dump) print name }' | sort
}

assert_free() {
  local uploads=$1 stored new
  if ((uploads == 0)); then return; fi
  stored=$(aws_r2 s3api list-objects-v2 --bucket "$R2_BUCKET" \
    --query 'Contents[].[Size]' --output text | awk '{ total += $1 } END { printf "%.0f", total }')
  new=$(wc -c < "$folder/database.dump.age")
  if ((stored + uploads * new > max_stored_bytes)); then
    echo "The bucket holds $stored bytes and this backup has $new: over the free limit of $max_stored_bytes. Nothing was uploaded." >&2
    exit 1
  fi
}

upload() {
  local target="s3://$R2_BUCKET/$1"
  s3 cp "$folder/database.dump.age" "$target/database.dump.age"
  s3 cp "$target/database.dump.age" "$folder/read-back.age"
  cmp "$folder/database.dump.age" "$folder/read-back.age"
  rm "$folder/read-back.age"
  s3 cp "$folder/manifest.json" "$target/manifest.json"
}

store_if_missing() {
  local kind=$1 name=$2 complete=$3
  if ((complete)); then
    echo "Kept $kind/$name, which is already complete."
    return
  fi
  upload "$kind/$name"
  echo "Stored $kind/$name."
}

prune() {
  local complete oldest_kept name
  complete=$(complete_in "$1")
  if (($(wc -l <<< "$complete") <= $2)); then return; fi
  oldest_kept=$(tail -n "$2" <<< "$complete" | head -n 1)
  for name in $(folders_in "$1"); do
    if [[ "$name" < "$oldest_kept" ]]; then
      s3 rm "s3://$R2_BUCKET/$1/$name/" --recursive
      echo "Deleted $1/$name."
    fi
  done
}

case "${1:-}" in
  previous)
    newest=$(complete_in daily | tail -n 1)
    if [[ -z "$newest" ]]; then
      echo "No earlier backup; the counts are not compared."
    else
      s3 cp "s3://$R2_BUCKET/daily/$newest/manifest.json" "$2"
      echo "Comparing the counts with $newest."
    fi
    ;;
  save)
    folder=$2
    day=$3
    [[ "$day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "Not a day: $day" >&2; exit 1; }
    age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$folder/database.dump.age" "$folder/database.dump"
    daily_list=$(complete_in daily)
    monthly_list=$(complete_in monthly)
    daily_complete=0
    monthly_complete=0
    uploads=0
    if grep -qx "$day" <<< "$daily_list"; then daily_complete=1; else uploads=$((uploads + 1)); fi
    if grep -qx "${day%-*}" <<< "$monthly_list"; then monthly_complete=1; else uploads=$((uploads + 1)); fi
    assert_free "$uploads"
    store_if_missing daily "$day" "$daily_complete"
    store_if_missing monthly "${day%-*}" "$monthly_complete"
    prune daily "$keep_daily"
    prune monthly "$keep_monthly"
    ;;
  *)
    echo "Usage: store.sh previous <file> | save <folder> <YYYY-MM-DD>" >&2
    exit 1
    ;;
esac

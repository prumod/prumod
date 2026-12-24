#!/usr/bin/env bash
# Keeps the backups in the private Cloudflare R2 bucket.
#
#   store.sh previous <file>            writes the newest stored manifest to <file>; no file when none exists
#   store.sh save <folder> <YYYY-MM-DD> encrypts and uploads the backup, then deletes the copies past the limits
#
# Layout: daily/<YYYY-MM-DD>/ and monthly/<YYYY-MM>/, each with database.dump.age and manifest.json. The
# manifest goes up last, after the uploaded dump was read back, so a folder without one is not a backup.
# Only the encrypted dump leaves the machine. The manifest holds row counts and a checksum, no row.
#
# Environment: R2_BUCKET, R2_ENDPOINT, the AWS_* access key, and for `save` BACKUP_AGE_RECIPIENT, the
# public key. The private key is the owner's and is never stored here or in GitHub.
set -euo pipefail

# R2 does not accept every checksum that newer AWS clients add on their own; `upload` compares the bytes.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

keep_daily=30
keep_monthly=12
# R2 is free up to 10 GB a month, and the owner does not want to pay. This stays below it.
max_stored_bytes=9000000000

s3() { aws --endpoint-url "$R2_ENDPOINT" s3 "$@" --only-show-errors; }

# The names of the folders under $1 (daily or monthly) that hold the file $2, oldest first.
folders_with() {
  aws --endpoint-url "$R2_ENDPOINT" s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$1/" \
    --query 'Contents[].[Key]' --output text \
    | awk -F / -v kind="$1" -v file="$2" '$1 == kind && $3 ~ file { print $2 }' | sort -u
}

# Fails before an upload that could take the bucket past the limit. Counts the new dump twice: day and month.
assert_free() {
  local stored new
  stored=$(aws --endpoint-url "$R2_ENDPOINT" s3api list-objects-v2 --bucket "$R2_BUCKET" \
    --query 'Contents[].[Size]' --output text | awk '{ total += $1 } END { printf "%.0f", total }')
  new=$(wc -c < "$folder/database.dump.age")
  if ((stored + 2 * new > max_stored_bytes)); then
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

# Deletes the folders of $1 that are older than its newest $2 complete backups.
prune() {
  local complete oldest_kept name
  complete=$(folders_with "$1" '^manifest[.]json$')
  if (($(wc -l <<< "$complete") <= $2)); then return; fi
  oldest_kept=$(tail -n "$2" <<< "$complete" | head -n 1)
  for name in $(folders_with "$1" .); do
    if [[ "$name" < "$oldest_kept" ]]; then
      s3 rm "s3://$R2_BUCKET/$1/$name/" --recursive
      echo "Deleted $1/$name."
    fi
  done
}

case "${1:-}" in
  previous)
    newest=$(folders_with daily '^manifest[.]json$' | tail -n 1)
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
    assert_free
    upload "daily/$day"
    echo "Stored daily/$day."
    month=${day%-*}
    months=$(folders_with monthly '^manifest[.]json$')
    if ! grep -qx "$month" <<< "$months"; then
      upload "monthly/$month"
      echo "Stored monthly/$month."
    fi
    prune daily "$keep_daily"
    prune monthly "$keep_monthly"
    ;;
  *)
    echo "Usage: store.sh previous <file> | save <folder> <YYYY-MM-DD>" >&2
    exit 1
    ;;
esac

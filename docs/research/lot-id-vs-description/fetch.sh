#!/bin/sh
# usage: fetch.sh OUTDIR IDINCM URL ; downloads the DR PDF, keeps only its pdftotext -layout text
out="$1"; id="$2"; url="$3"
[ -s "$out/$id.txt" ] && exit 0
tmp="$out/$id.pdf"
if curl -sS -L -m 90 --retry 3 --retry-delay 2 -f -o "$tmp" "$url"; then
  pdftotext -layout "$tmp" "$out/$id.txt" 2>/dev/null || echo "$id pdftotext-fail" >> "$out/_errors.log"
else echo "$id $url download-fail" >> "$out/_errors.log"; fi
rm -f "$tmp"

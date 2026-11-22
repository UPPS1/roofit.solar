#!/bin/sh
# Imports the Land Board LOD2 3D building models of all of Estonia into lod2_buildings (INT-5.2).
# Runs as the Azure Container Apps job roofit-lod2-import (API image), or anywhere with the API
# image and DATABASE_URL. Idempotent: re-running refreshes the buildings (upsert by building id).
#
# The file list is read from the Land Board download page, so new or renamed municipalities are
# picked up. If the page offers a single all-Estonia file, only that one is used. Each zip is
# streamed through unzip, so the disk only holds one zip at a time.
# Data: Maa- ja Ruumiamet, "Ehitiste 3D-mudelid", open data licence (credit the Land Board).
set -eu

PAGE="${LOD2_PAGE_URL:-https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html}"
DL="${LOD2_DOWNLOAD_URL:-https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing&andmetyyp=hooned_lod2&dl=1&page_id=837&f=}"
WORK="${TMPDIR:-/tmp}/lod2"
cd /repo/apps/api
mkdir -p "$WORK"

echo "lod2: reading the file list from $PAGE"
curl -fsSL --retry 3 "$PAGE" \
  | grep -oE 'hooned_lod2-[^"&<> ]*-citygml\.zip' | sort -u > "$WORK/all.txt" || true
total=$(wc -l < "$WORK/all.txt")
if [ "$total" -eq 0 ]; then
  echo "lod2: no hooned_lod2-*-citygml.zip links found on the page" >&2
  exit 1
fi
if grep -iqE 'eesti|estonia|koik|kogu' "$WORK/all.txt"; then
  grep -iE 'eesti|estonia|koik|kogu' "$WORK/all.txt" > "$WORK/files.txt"
  echo "lod2: using the all-Estonia file"
else
  cp "$WORK/all.txt" "$WORK/files.txt"
fi
echo "lod2: $(wc -l < "$WORK/files.txt") files"

failed=0
while IFS= read -r name; do
  # the page may list names raw or percent-encoded: encode once, never twice
  enc=$(python3 -c 'import sys, urllib.parse as u; print(u.quote(u.unquote(sys.argv[1])))' "$name")
  name=$(python3 -c 'import sys, urllib.parse as u; print(u.unquote(sys.argv[1]))' "$name")
  zip="$WORK/current.zip"
  echo "lod2: $name"
  if ! curl -fsSL --retry 3 --retry-delay 10 -o "$zip" "$DL$enc"; then
    echo "lod2: download failed: $name" >&2; failed=$((failed + 1)); continue
  fi
  entries=$(unzip -Z1 "$zip" | grep -iE '\.(gml|xml)$' || true)
  if [ -z "$entries" ]; then
    echo "lod2: no CityGML in $name" >&2; failed=$((failed + 1)); rm -f "$zip"; continue
  fi
  # shellcheck disable=SC2086
  if ! unzip -p "$zip" $entries | ./node_modules/.bin/tsx .deploy/import-lod2-stdin.ts "$name"; then
    echo "lod2: import failed: $name" >&2; failed=$((failed + 1))
  fi
  rm -f "$zip"
done < "$WORK/files.txt"

echo "lod2: finished, $failed failed"
[ "$failed" -eq 0 ]

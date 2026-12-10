#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# dc (night review 2026-12-08): which package files does scripts/gc.sh list as merged, and which does the
# pipeline's id_merged (scripts/pipeline-lib.sh:767-773) count as merged? A file merged only through a FIX
# (`: <id>f<k> (pipeline run`) is counted by id_merged but missed by gc.sh:130 (`": " id " "`).
# Read-only: git log and ls-files on the given checkout. Usage: dc-gc-fixbase.sh <repo dir> [ref]
set -euo pipefail
repo="${1:?repo dir}"; ref="${2:-HEAD}"
merges="$(git -C "$repo" log "$ref" --merges --format='%h %s' | grep -E '^[0-9a-f]+ Merge p1/[^:]*: ' || true)"
subjects="$(git -C "$repo" log "$ref" --format=%s)"
while IFS= read -r f; do
  pid="$(basename "$f" .md)"
  gc="$(awk -v id="$pid" 'index($0, ": " id " ") { print $1; exit }' <<<"$merges")"
  pl="$(grep -oE ": ${pid}(f[0-9]+)? \(pipeline run [0-9]+" <<<"$subjects" | head -1 || true)"
  if [[ -n "$pl" || -n "$gc" ]]; then
    echo "$f | gc.sh lists it: ${gc:-no} | pipeline counts it merged: ${pl:-no}"
  fi
done < <(git -C "$repo" ls-files -- 'docs/shifts/packages/*.md' | sort)

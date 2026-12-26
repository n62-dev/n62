#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A250: the branch weight guard of the pipeline's two merge sites (a package run, an Opus pass), sourced by scripts/pipeline.sh.
# The allow-list and the owner's Weight line are read from phase-1's commit, never from the branch that is measured.

# weight_owner_bytes <id>: the line `**Weight:** 3 MB, owner <date>` of phase-1's package file (a FIX id without its own file: its
# package's), in bytes; fails when there is none.
weight_owner_bytes() {
  local f l
  [[ -n "$1" ]] || return 1
  for f in "$1" "${1%f[0-9]*}"; do
    l="$(git show "phase-1:docs/shifts/packages/$f.md" 2>/dev/null \
      | sed -nE 's/^([-*] |[0-9]+\. )?\*\*Weight:\*\* ([0-9]+(\.[0-9]+)?) ?(kB|MB), owner [0-9]{4}-[0-9]{2}-[0-9]{2}.*/\2 \4/p' || true)"
    [[ -z "$l" ]] || { awk 'NR == 1 { printf "%d\n", $1 * ($2 == "MB" ? 1048576 : 1024) }' <<<"$l"; return 0; }
  done
  return 1
}

# weight_check <tip> <id, or "">: measures <tip> over phase-1 with tools/repo-weight.sh. Sets weight_line (its WEIGHT line) and weight_why
# (that line and the files it names, one line); returns 0 when the branch may merge, 1 when it is refused or could not be measured.
weight_line=""; weight_why=""
weight_check() {
  local allow out rc=0 bytes files opts=()
  allow="$(mktemp)"
  git show phase-1:tools/weight-allow.txt > "$allow" 2>/dev/null || true  # none on phase-1: nothing is allowed
  if bytes="$(weight_owner_bytes "$2")"; then opts=(--limit "$bytes" --binaries-ok); fi
  out="$("$self_dir/../tools/repo-weight.sh" --allow "$allow" ${opts[@]+"${opts[@]}"} "$1" phase-1 2>&1)" || rc=$?
  rm -f "$allow"
  weight_line="$(grep -m1 '^WEIGHT ' <<<"$out" || true)"
  if [[ -z "$weight_line" || $rc -gt 1 ]]; then
    weight_line="WEIGHT not measured (exit $rc: $(tail -n 1 <<<"$out" | cut -c1-160))"; weight_why="$weight_line"; return 1
  fi
  files="$(sed -n 's/^WEIGHT   outside the allow-list: //p' <<<"$out" | head -n 3 | paste -sd';' - | cut -c1-240)"
  weight_why="$weight_line${files:+; outside the allow-list: $files}"
  [[ ${#opts[@]} -eq 0 ]] || weight_why+="; the owner's Weight line allows $((bytes / 1024)) kB"
  return $rc
}

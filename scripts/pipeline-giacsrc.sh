#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Sourced by scripts/pipeline.sh, never run alone.
# A315: a gorge package that names engine/giac/patches gets the patched Giac source (engine/giac/src-view.sh) in .tasks/giac-src, where
# .claude/settings.json does not deny Read. giac_src_wanted <agent> <spec file>; giac_src_note <path or "-"> <why not>: the bundle's lines.
giac_src_wanted() { [[ "$1" == gorge ]] && grep -q 'engine/giac/patches' "$2"; }
giac_src_note() {
  echo
  if [[ "$1" != - ]]; then
    echo "Giac source, patched: $1"
    echo "(every patch of engine/giac/patches applied; read it there, never in engine/giac/_build or _downloads, which you may not read. Write your patch against it with diff -u from a copy: cp -a that directory to a scratch copy, edit the copy, diff -u a/<file> b/<file> from the two roots; the patch is applied with patch -p1 -F0)"
  else echo "Giac source, patched: not available ($2); say so in your report if the patch needs it"; fi
}
# giac_src_lines: for a gorge package naming the patches, makes the view of $wt's patches in .tasks/giac-src (no lock: an unpack, seconds) and
# prints the bundle's lines; nothing otherwise. Called once $wt holds what its agent works on: after a resumed branch got phase-1 (worker
# runs, appended to the bundle), and at each fix round of a --no-worker run (the branch got phase-1 in the queue; the same patches: a stamp).
giac_src_lines() {
  giac_src_wanted "$agent" "$spec_file" || return 0
  local path why
  if [[ ! -x "$wt/engine/giac/src-view.sh" ]]; then
    runlog "giac source: no src-view.sh in $wt"; giac_src_note - "engine/giac/src-view.sh is not on this branch"
  elif path="$(cd "$wt" && timeout -k 30 600 engine/giac/src-view.sh "$tasks/giac-src" 2> "$run/giac-src.log")" && [[ -d "$path" ]]; then
    runlog "giac source: $path"; giac_src_note "$path"
  else
    why="src-view.sh failed: $(tail -n 1 "$run/giac-src.log" 2>/dev/null | cut -c1-160)"
    log "pipeline #$n $id: WARN $why"; giac_src_note - "$why"
  fi
}

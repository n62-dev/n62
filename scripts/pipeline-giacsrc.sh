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

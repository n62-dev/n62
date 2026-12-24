#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# The pinned Giac source with every patch of patches/ applied, in a directory a worker may read (A315).
#
#   engine/giac/src-view.sh <out>          make <out>/giac-<version>-p<last patch number>/ and print its path
#   engine/giac/src-view.sh --path <out>   print that path only; make nothing
#
# .claude/settings.json denies Read of engine/*/_build, _work, _out and _downloads (context hygiene), so a patch package cannot read the
# source there; scripts/pipeline.sh makes .tasks/giac-src (untracked, no deny rule) before a gorge worker whose package names
# engine/giac/patches. The tree is the one build-wasm.sh's giac stage patches: the same pin, unpack and patch loop (giac_tree).
# A second call with the same patches does nothing (the stamp file .n62-src-view holds the pin and the patches' hashes); a new patch gives
# a fresh directory and the old one is removed; a patch that does not apply exits non-zero naming it and leaves nothing half made.
# Needs the tarball in the download cache (N62_DL_DIR, default engine/giac/_downloads; `build-wasm.sh --fetch-only` puts it there).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=engine/giac/build-wasm.sh
source "$HERE/build-wasm.sh"   # the pin, DL, giac_tree; runs nothing when sourced

mode="make"
[[ "${1:-}" != --path ]] || { mode="path"; shift; }
[[ $# -eq 1 && -n "$1" ]] || { echo "usage: src-view.sh [--path] <out dir>" >&2; exit 2; }
[[ "$GIAC_PATCHES" == all ]] || { echo "src-view.sh: GIAC_PATCHES=$GIAC_PATCHES: it shows the patched source only" >&2; exit 1; }
out="$1"; [[ "$out" == /* ]] || out="$PWD/$out"

last=0000
for p in "$HERE"/patches/*.patch; do
  [[ -e "$p" ]] || continue
  b="${p##*/}"; [[ "${b%%-*}" =~ ^[0-9]+$ ]] && last="${b%%-*}"
done
dir="$out/giac-$GIAC_VERSION-p$last"
if [[ $mode == path ]]; then echo "$dir"; exit 0; fi

mkdir -p "$out"
exec 9> "$out/.lock"; flock 9    # two runs at once make it once
stamp="$({ echo "$GIAC_SHA256"; (cd "$HERE/patches" && sha256sum -- *.patch 2>/dev/null) || true; } | sha256sum | cut -d' ' -f1)"
if [[ -f "$dir/.n62-src-view" && "$(cat "$dir/.n62-src-view")" == "$stamp" ]]; then echo "$dir"; exit 0; fi

[[ -f "$DL/$GIAC_TARBALL" ]] || fetch_giac >&2
tmp="$out/.tmp-$$"; trap 'rm -rf "$tmp"' EXIT
rm -rf "$tmp"; mkdir -p "$tmp"
giac_tree "$tmp/giac-$GIAC_VERSION" >&2   # a failing patch names itself and stops here, before anything old is touched
echo "$stamp" > "$tmp/giac-$GIAC_VERSION/.n62-src-view"
find "$out" -mindepth 1 -maxdepth 1 -name 'giac-*' -exec rm -rf {} +
mv "$tmp/giac-$GIAC_VERSION" "$dir"
echo "$dir"

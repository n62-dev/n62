#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# tools/repo-weight.sh [--limit <bytes>] [--allow <file>] [--binaries-ok] <tip> <base>...
# A250: what <tip> adds to the history that <base>... hold, which every clone (F-Droid's too) then fetches. Bases are refs or
# --remotes=<name> (every ref of that remote). Refused: a pack over --limit (default 1 MB), or a new blob that is binary (a NUL in its
# first 8 kB) or over 1 MB raw at a path outside --allow (default: weight-allow.txt beside this script). Every commit counts, so a file
# added and deleted again weighs too. --binaries-ok (the owner's Weight line): such blobs are printed and do not refuse.
# First line: `WEIGHT <n> kB over <bases>: ok|refused`, then one line per such blob. Exit 0 ok, 1 refused, 2 not measured.
set -uo pipefail

fail() { echo "repo-weight: $*" >&2; exit 2; }
usage="usage: repo-weight.sh [--limit <bytes>] [--allow <file>] [--binaries-ok] <tip> <base>..."
limit=1048576; big=1048576; binaries_ok=0
allow="$(dirname "${BASH_SOURCE[0]}")/weight-allow.txt"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --limit) [[ "${2:-}" =~ ^[0-9]+$ ]] || fail "--limit needs a number of bytes"; limit="$2"; shift 2;;
    --allow) [[ -n "${2:-}" && -r "$2" ]] || fail "--allow needs a readable file"; allow="$2"; shift 2;;
    --binaries-ok) binaries_ok=1; shift;;
    --remotes=*) break;;
    -*) fail "unknown option $1; $usage";;
    *) break;;
  esac
done
[[ $# -ge 2 ]] || fail "$usage"

# the tip as given (an annotated tag's own object goes with it), but it must lead to a commit
tip="$(git rev-parse -q --verify "$1")" && git rev-parse -q --verify "$tip^{commit}" >/dev/null || fail "unknown tip $1"
shift
names="$*"; bases=()
for b in "$@"; do
  case "$b" in
    --remotes=?*)
      refs="$(git for-each-ref --format='%(objectname)' "refs/remotes/${b#--remotes=}/")" || fail "git for-each-ref failed for $b"
      [[ -n "$refs" ]] || fail "unknown base $b (no refs)"
      while IFS= read -r s; do bases+=("$s"); done <<<"$refs";;
    *) s="$(git rev-parse -q --verify "$b^{commit}")" || fail "unknown base $b"; bases+=("$s");;
  esac
done

bytes="$({ printf '%s\n' "$tip"; printf '^%s\n' "${bases[@]}"; } | git pack-objects --revs --thin --stdout -q | wc -c)" \
  || fail "git pack-objects failed"

globs=()
if [[ -r "$allow" ]]; then
  while read -r g _ || [[ -n "$g" ]]; do [[ -z "$g" || "$g" == \#* ]] || globs+=("$g"); done < "$allow"
fi
allowed() {
  local g
  # shellcheck disable=SC2053  # the right side is a glob
  for g in ${globs[@]+"${globs[@]}"}; do [[ "$1" != $g ]] || return 0; done
  return 1
}

objects="$(git rev-list --objects "$tip" --not "${bases[@]}" \
  | git cat-file --batch-check='%(objecttype) %(objectsize) %(objectname) %(rest)')" || fail "listing the new objects failed"
found=()
while read -r type size sha path; do
  [[ "$type" == blob ]] || continue
  ! allowed "$path" || continue
  if (( size > big )); then what="over 1 MB raw"
  else
    # head ends early on a large blob, so no pipefail here
    nuls="$(set +o pipefail; git cat-file blob "$sha" | head -c 8192 | tr -dc '\000' | wc -c)"
    (( nuls > 0 )) || continue
    what="binary"
  fi
  found+=("$path ($(( (size + 1023) / 1024 )) kB, $what)")
done <<<"$objects"

verdict=ok
(( bytes <= limit )) || verdict=refused
(( ${#found[@]} == 0 || binaries_ok == 1 )) || verdict=refused
echo "WEIGHT $(( (bytes + 1023) / 1024 )) kB over $names: $verdict"
for f in ${found[@]+"${found[@]}"}; do echo "WEIGHT   outside the allow-list: $f"; done
[[ $verdict == ok ]]

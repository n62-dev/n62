#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# dc hunter's scans (night review 2026-12-04), read-only, no node. Usage: bash dc-scan.sh <section>
# R = the review worktree at 47fe12289. Sections: probes | testonly | unplaced | notes | merged <ID...>
R=$(readlink -f "$(dirname "$0")/../../..")
B=47fe12289
T=$(mktemp -d)
git -C $R log --merges --first-parent --format='%s' $B > $T/merges.txt
merged() { # an id is merged when its package file is gone and a first-parent merge names it (or its f1), or the file was deleted "merged with the package"
  [ -f $R/docs/shifts/packages/$1.md ] && return 1
  grep -qE "^Merge [^:]*: ([^(]*[ ,])?$1f[0-9]( |,|\)|$)" $T/merges.txt && return 0
  grep -qE "^Merge [^:]*: ([^(]*[ ,])?$1( |,|\)|$)" $T/merges.txt && return 0
  [ ! -f $R/docs/shifts/packages/$1.md ] && git -C $R log -1 --format=%s $B -- docs/shifts/packages/$1.md | grep -q 'merged with the package'
}
case "$1" in
probes) # probe files with no README row
  for p in $(ls $R/tools/probes | grep -v README.md); do grep -q "$p" $R/tools/probes/README.md || echo "NO README ROW: $p"; done ;;
testonly) # app/src exports read only by tests and used once in their own file
  for f in $(git -C $R ls-files 'app/src/*.ts' | grep -v '\.test\.ts$'); do
    grep -oE '^export (async )?(const|function) [A-Za-z_$][A-Za-z0-9_$]*' "$R/$f" | awk '{print $NF}' | while read n; do
      [ "$(grep -cw -- "$n" "$R/$f")" -le 1 ] || continue
      prod=$(git -C $R grep -lw -- "$n" $B -- app/src ':!*.test.ts' | grep -v ":$f$" | wc -l)
      [ "$prod" -eq 0 ] && echo "$f $n"
    done
  done ;;
unplaced) # package files the brief, release-0.1.0.md and must-have.md never name (ranges "X1 to X2" counted)
  for f in $R/docs/shifts/packages/*.md; do id=$(basename $f .md)
    grep -qwE "$id" $R/docs/shifts/brief.md $R/docs/release-0.1.0.md $R/docs/must-have.md && continue
    p=${id:0:1}; n=$(echo $id | grep -oE '[0-9]+' | head -1)
    grep -oE "\b$p[0-9]+ (to|–) $p?[0-9]+\b" $R/docs/shifts/brief.md | awk -v n=$n '{a=$1; b=$3; gsub(/[^0-9]/,"",a); gsub(/[^0-9]/,"",b); if (n+0>=a+0 && n+0<=b+0) f=1} END {exit !f}' && continue
    echo $id
  done | tr '\n' ' '; echo ;;
notes) # research notes: size and status line
  for f in $R/docs/research/*.md; do printf '%6d %s | %s\n' $(wc -c <$f) $(basename $f) "$(grep -m1 -i 'status' $f | cut -c1-120)"; done ;;
merged) shift; for id in "$@"; do merged $id && echo "$id merged" || echo "$id not merged$([ -f $R/docs/shifts/packages/$id.md ] && echo ', package file')"; done ;;
esac
rm -rf $T

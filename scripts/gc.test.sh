#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for scripts/gc.sh (A27): a scratch git repo with its own .tasks/ and .coord/ (N62_COORD); nothing real is touched.
#   scripts/gc.test.sh [path/to/gc.sh]
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
gc="${1:-$here/gc.sh}"; lib="$(dirname "$gc")/pipeline-lib.sh"
fails=0
fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }
ok() { [[ "$2" == "$3" ]] || fail "$1: got '$2', wanted '$3'"; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
r="$tmp/repo"; mkdir -p "$r/scripts" "$r/engine/giac/patches" "$r/docs/research"; cd "$r"
cp "$gc" scripts/gc.sh; cp "$lib" scripts/pipeline-lib.sh; cp "$(dirname "$lib")/pipeline-ports.sh" scripts/  # A316: the lib sources it
git init -q -b phase-1 . ; git config user.email t@t; git config user.name t
echo b > engine/giac/build-wasm.sh; echo "# c" > CLAUDE.md; echo "# d" > docs/README.md
printf '# n\n**Status (2026-10-20): decided.** x\n' > docs/research/done.md
printf '# n\n**Status (2026-10-20): open.** x\n' > docs/research/open.md
git add -A; git commit -qm init
# A75: reports age by their last commit, not their mtime (a fresh worktree's checkout time); merged package files are listed
mkdir -p docs/shifts/packages
dated() { GIT_AUTHOR_DATE="$(date -d "$1" -R)" GIT_COMMITTER_DATE="$(date -d "$1" -R)" git commit -qm "$2"; }
echo r > docs/shifts/2026-01-01-night-report.md; echo r > docs/shifts/2026-01-02-check-report-2.md; git add docs/shifts; dated '8 days ago' old-reports
echo r > docs/shifts/2026-01-03-night-report.md; git add docs/shifts; dated '6 days ago' new-report
touch docs/shifts/2026-01-01-night-report.md docs/shifts/2026-01-02-check-report-2.md; touch -d '30 days ago' docs/shifts/2026-01-03-night-report.md
for p in X1 X2 X3; do printf '### ron, %s: x, branch `p1/%s`\n' "$p" "${p,,}" > "docs/shifts/packages/$p.md"; done; git add docs/shifts/packages; git commit -qm packages
git checkout -q -b p1/x1; git commit -q --allow-empty -m w; git checkout -q phase-1; git merge -q --no-ff -m 'Merge p1/x1: X1 (pipeline run 5)' p1/x1; git branch -q -d p1/x1
git checkout -q -b p1/x2; git commit -q --allow-empty -m w; git checkout -q phase-1; git merge -q --no-ff -m 'Merge p1/x2: X2f1 (pipeline run 6)' p1/x2; git branch -q -d p1/x2
# A297: gc's list uses id_merged's merge rule: a FIX merge alone, coord merges naming ids they wrote, a plain merge
for p in G9 R7 A2 A3 R8; do printf '### ron, %s: x, branch `p1/%s`\n' "$p" "${p,,}" > "docs/shifts/packages/$p.md"; done; git add docs/shifts/packages; git commit -qm packages-A297
stubmerge() { git checkout -q -b "$1"; git commit -q --allow-empty -m w; git checkout -q phase-1; git merge -q --no-ff -m "Merge $1: $2" "$1"; git branch -q -d "$1"; }
stubmerge p1/x 'G9f1 (pipeline run 5)'
stubmerge p1/coord-pkgs 'R7 (a list followed by a bracket), the answers'
stubmerge p1/t3 'T3 research (A2 A3 and two more)'
stubmerge p1/y 'R8 (pipeline run 6)'
# a branch with other engine inputs (keeps its key), a merged branch checked out in a worktree
git branch -q p1/x; git checkout -q p1/x; echo b2 > engine/giac/build-wasm.sh; git commit -qam x; git checkout -q phase-1
git branch -q p1/merged; git worktree add -q "$tmp/wt" p1/merged
. ./scripts/pipeline-lib.sh
kp="$(engine_key "$r" phase-1)"; kx="$(engine_key "$r" p1/x)"
old() { touch -d '5 days ago' "$@"; }
T=.tasks; C="$tmp/coord"; mkdir -p "$T" "$C/locks" "$C/devices" "$C/tmpbuild"
export N62_COORD="$C"
mkdir "$T/pass-7" "$T/report-2026-01-01" "$T/pass-9"; old "$T/pass-7" "$T/report-2026-01-01"
echo l > "$T/night-1.log"; old "$T/night-1.log"; echo l > "$T/night-2.log"
echo p > "$C/a.png"; echo p > "$C/new.png"; echo p > "$C/a.apk"; old "$C/a.png" "$C/a.apk"
echo keep > "$C/log.md"; echo j > "$C/device-runs.jsonl"; old "$C/log.md" "$C/device-runs.jsonl"
mkdir -p "$T/archive/2026-01-01" "$T/archive/$(date -d "5 days ago" +%F)"
head -c 20000 /dev/zero | tr '\0' a > "$T/archive/$(date -d "5 days ago" +%F)/big.log"; old "$T/archive/$(date -d "5 days ago" +%F)/big.log"; touch -d '5 days ago' "$T/archive/$(date -d "5 days ago" +%F)"
mkdir -p engine/giac/_out/gsl engine/giac/_out/base "engine/giac/_out/key-$kp" "engine/giac/_out/key-$kx" engine/giac/_out/key-dead
head -c 3000000 /dev/zero > engine/giac/_out/key-dead/giac.wasm
touch -d '40 days ago' "$T/archive/2026-01-01"
# a finished run with an .err (dry run must keep it)
mkdir "$T/001-old"; echo "### x on branch p1/gone" > "$T/001-old/spec.md"; echo e > "$T/001-old/w.err"
# A47a: a run whose branch does not exist yet but whose pid is alive is kept; one with a dead pid is archived
sleep 300 & live=$!; trap 'kill "$live" 2>/dev/null; rm -rf "$tmp"' EXIT
mkdir "$T/002-live" "$T/003-dead"; echo "### y on branch p1/notyet" > "$T/002-live/spec.md"; echo "$live" > "$T/002-live/pid"
echo "### z on branch p1/gone2" > "$T/003-dead/spec.md"; echo 999999 > "$T/003-dead/pid"

# A56f1: a device step's runner tree kept after a skip: an old device-N loses its tree and moves, logs kept; a fresh one stays whole
for n in 5 6; do mkdir -p "$T/device-$n/tree/app/node_modules"; head -c 200000 /dev/zero > "$T/device-$n/tree/app/node_modules/big.bin"; echo c > "$T/device-$n/core.log"; done
old "$T/device-5/tree/app/node_modules/big.bin" "$T/device-5/tree/app/node_modules" "$T/device-5/tree/app" "$T/device-5/tree" "$T/device-5/core.log" "$T/device-5"

# A69: Claude's scratch folders (<tmp>/claude-<uid>/<worktree path, / and . as ->) of runs whose worktree is gone are removed; a live one is kept
enc() { local p="$1"; echo "${p//[\/.]/-}"; }
CT="$tmp/ctmp"; export N62_CLAUDE_TMP="$CT"; mkdir -p "$CT"
git worktree add -q --detach "$r/.claude/worktrees/pl-005-live" phase-1
sgone="$CT/$(enc "$r/.claude/worktrees/pl-002-gone")"; slive="$CT/$(enc "$r/.claude/worktrees/pl-005-live")"; sother="$CT/-home-other-project"
mkdir -p "$sgone/x" "$slive/x" "$sother/x"; head -c 100000 /dev/zero > "$sgone/x/big"

snap() { { find "$T" "$C" engine -type f -printf '%p %s %T@\n'; find "$T" "$C" engine -type d -printf 'd %p\n'; } | grep -v 'gc-.*-dry.md' | sort | md5sum; }
before="$(snap)"
out="$(bash scripts/gc.sh 2>&1)"; echo "$out" > "${GC_TEST_OUT:-/dev/null}"
ok "dry run changes nothing" "$(snap)" "$before"
[[ -f "$T/001-old/w.err" ]] || fail "dry run deleted *.err"
[[ ! -e "$T/archive/$(date +%F)" ]] || fail "dry run made today's archive folder"
[[ ! -d "$T/archive/$(date +%F)/001-old" ]] || fail "dry run moved a run"
for w in pass-7 report-2026-01-01 night-1.log a.png a.apk "key-dead" "archive/2026-01-01" "big.log" "done.md" "checked out in $tmp/wt"; do grep -qF "$w" <<<"$out" || fail "dry run does not list $w"; done
grep -qF "$T/device-5/tree" <<<"$out" || fail "A56f1: dry run does not list the old device tree"
grep -qE 'device-5/tree .*[0-9]+ kB' <<<"$out" || fail "A56f1: the device tree is listed without its size"
grep -qF "device-6" <<<"$out" && fail "A56f1: dry run lists a fresh device step"
grep -qF "key-$kx" <<<"$out" && fail "dry run lists a used key"
grep -qF "$sgone" <<<"$out" || fail "A69: dry run does not list the scratch folder of a gone worktree"
grep -qF "$slive" <<<"$out" && fail "A69: dry run lists a live run's scratch folder"
[[ -d "$sgone" ]] || fail "A69: dry run removed a scratch folder"
grep -qF open.md <<<"$out" && fail "lists an open note"
grep -qF 'done.md' <<<"$(grep -A3 'Decided research notes' <<<"$out")" && grep -q 'Decided research notes (delete (rules section 10)' <<<"$out" || fail "A75: the decided note is not listed under delete (rules section 10)"
grep -q 'move to docs/archive' <<<"$out" && fail "A75: gc still says move decided notes to docs/archive/"
grep -qF '2026-01-01-night-report.md' <<<"$out" || fail "A75: a report whose last commit is 8 days old (mtime now) is not listed"
grep -qF '2026-01-02-check-report-2.md' <<<"$out" || fail "A75: a *-report-2.md whose last commit is 8 days old is not listed"
grep -qF '2026-01-03-night-report.md' <<<"$out" && fail "A75: a report whose last commit is 6 days old (mtime 30 days) is listed"
grep -qF 'docs/shifts/packages/X1.md' <<<"$out" || fail "A75: a package file whose id has a merge commit on phase-1 is not listed"
x2="$(git log phase-1 --merges --format='%h %s' | awk '/: X2f1 \(/{print $1}')"
grep -qxF -- "- docs/shifts/packages/X2.md (merged in $x2 (X2f1))" <<<"$out" || fail "A297: a package file merged only through its FIX id is not listed with that merge"
grep -qF 'docs/shifts/packages/X3.md' <<<"$out" && fail "A75: an unmerged package's file is listed"
# A297: the package section, id by id
sha_of() { git log phase-1 --merges --format='%h %s' | awk -v s=": $1 (pipeline run " 'index($0, s) { print $1; exit }'; }
grep -qxF -- "- docs/shifts/packages/G9.md (merged in $(sha_of G9f1) (G9f1))" <<<"$out" || fail "A297: G9.md, merged through G9f1, is not listed with that merge"
grep -qxF -- "- docs/shifts/packages/R8.md (merged in $(sha_of R8))" <<<"$out" || fail "A297: R8.md, merged by a run, is not listed with that merge"
for p in R7 A2 A3; do grep -qF "docs/shifts/packages/$p.md" <<<"$out" && fail "A297: $p.md is listed for a coord merge that only names it"; done
# gc's merge rule and id_merged agree on every stub package file
agreed=0
for f in docs/shifts/packages/*.md; do
  p="$(basename "$f" .md)"
  a=no; merge_subject_of "$p" phase-1 >/dev/null 2>&1 && a=yes
  b=no; id_merged "$p" phase-1 && b=yes
  [[ "$a" == "$b" ]] || fail "A297: $p: merge_subject_of says $a, id_merged says $b"
  [[ "$a" == no ]] || agreed=$((agreed + 1))
done
ok "A297: stub package files merged by both rules" "$agreed" 4
# controls: the reports and decided-notes sections
section() { awk -v h="## $1" 'index($0, h) == 1 { p = 1; next } /^## / { p = 0 } p && NF' <<<"$out"; }
ok "A297 control: decided notes" "$(section 'Decided research notes')" "- docs/research/done.md"
ok "A297 control: old reports" "$(section 'Reports in docs/shifts/' | sed 's/ (last commit .*//')" $'- docs/shifts/2026-01-01-night-report.md\n- docs/shifts/2026-01-02-check-report-2.md'
grep -qE 'space freed' <<<"$out" || fail "no space freed line"
grep -qE 'saving' <<<"$out" || fail "no gzip saving line"
grep -q 'git branch -d: .*p1/merged' <<<"$out" && fail "checked-out branch listed as deletable"

# A297: a relative call from another worktree sources the library beside that gc.sh, not the main checkout's (here one without the function)
cp scripts/pipeline-lib.sh "$tmp/lib.keep"; echo 'unset -f merge_subject_of' >> scripts/pipeline-lib.sh
wout="$(cd "$tmp/wt" && cp "$tmp/lib.keep" scripts/pipeline-lib.sh && cp "$gc" scripts/gc.sh && bash scripts/gc.sh 2>&1)"
cp "$tmp/lib.keep" scripts/pipeline-lib.sh; git -C "$tmp/wt" checkout -q -- scripts
grep -qF 'docs/shifts/packages/G9.md (merged in' <<<"$wout" || fail "A297: a relative call from a worktree does not use its own pipeline-lib.sh: $(grep -m2 -E 'merge_subject_of|G9' <<<"$wout")"

# an unreadable engine key (git ls-tree fails for p1/x) prunes no key-* build
mkdir -p "$tmp/shim"; printf '#!/bin/sh\ncase "$*" in *ls-tree*p1/x*) exit 128;; esac\nexec %s "$@"\n' "$(command -v git)" > "$tmp/shim/git"; chmod +x "$tmp/shim/git"
sout="$(PATH="$tmp/shim:$PATH" bash scripts/gc.sh 2>&1)"
grep -qF "key-dead" <<<"$sout" && fail "unreadable key: key-dead still listed for pruning"
grep -qF "NOT pruned" <<<"$sout" || fail "unreadable key: no NOT pruned line"
bash scripts/gc.sh --apply >/dev/null 2>&1
d="$T/archive/$(date +%F)"
[[ -d "$d/pass-7" && -d "$d/report-2026-01-01" && ( -f "$d/night-1.log.gz" || -f "$d/night-1.log" ) ]] || fail "old clutter not archived"
[[ ( -f "$d/device-5/core.log.gz" || -f "$d/device-5/core.log" ) && ! -e "$d/device-5/tree" && ! -e "$T/device-5" ]] || fail "A56f1: old device-5 not archived without its tree, or its log lost"
[[ -f "$T/device-6/core.log" && -d "$T/device-6/tree" && ! -e "$d/device-6" ]] || fail "A56f1: a fresh device step was touched"
[[ -d "$T/pass-9" && -f "$T/night-2.log" && -f "$C/new.png" ]] || fail "new clutter moved"
[[ -f "$d/a.png" && -f "$d/a.apk" && ! -f "$C/a.png" ]] || fail "coord png/apk not archived"
[[ -f "$C/log.md" && -f "$C/device-runs.jsonl" && -d "$C/locks" && -d "$C/devices" ]] || fail "protected coord files touched"
[[ -f "$T/archive/$(date -d "5 days ago" +%F)/big.log.gz" && ! -f "$T/archive/$(date -d "5 days ago" +%F)/big.log" ]] || fail "old archive log not gzipped"
[[ ! -d engine/giac/_out/key-dead && -d "engine/giac/_out/key-$kp" && -d "engine/giac/_out/key-$kx" && -d engine/giac/_out/gsl && -d engine/giac/_out/base ]] || fail "engine prune wrong"
[[ ! -d "$T/archive/2026-01-01" ]] || fail "old archive folder kept"
[[ -d "$T/002-live" && ! -d "$d/002-live" ]] || fail "A47a: gc --apply archived a run dir whose pid is alive"
[[ -d "$d/003-dead" && ! -d "$T/003-dead" ]] || fail "A47a: gc --apply kept a run dir whose pid is gone"
[[ ! -e "$sgone" ]] || fail "A69: gc --apply kept the scratch folder of a run whose worktree is gone"
[[ -d "$slive/x" ]] || fail "A69: gc --apply removed a live run's scratch folder"
[[ -d "$sother/x" ]] || fail "A69: gc --apply removed a scratch folder that is not a run worktree's"
# the pipeline's own helper: removes exactly the folder named for one worktree path
mkdir -p "$CT/$(enc "$r/.claude/worktrees/pl-006-a")/y" "$CT/$(enc "$r/.claude/worktrees/pl-006-ab")/y"
claude_scratch_remove "$r/.claude/worktrees/pl-006-a"
[[ ! -e "$CT/$(enc "$r/.claude/worktrees/pl-006-a")" && -d "$CT/$(enc "$r/.claude/worktrees/pl-006-ab")/y" ]] || fail "A69: claude_scratch_remove removed the wrong folder or none"
claude_scratch_remove "" ; claude_scratch_remove "/"; [[ -d "$CT" && -d "$slive/x" ]] || fail "A69: claude_scratch_remove with an empty or root path touched other folders"
first="$(wc -l < "$T/gc-$(date +%F).md")"
bash scripts/gc.sh --apply >/dev/null 2>&1
[[ "$(wc -l < "$T/gc-$(date +%F).md")" -gt "$first" ]] || fail "second apply overwrote the report"
grep -q '^# GC' "$T/gc-$(date +%F).md" || fail "no report"
[[ $(grep -c '^# GC' "$T/gc-$(date +%F).md") -eq 2 ]] || fail "second apply not appended"
[[ $fails -eq 0 ]] && echo "gc.test.sh: all passed" || { echo "gc.test.sh: $fails failed" >&2; exit 1; }

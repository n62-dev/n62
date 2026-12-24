#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/gc.sh: the garbage collection of the pipeline, run by scripts/pipeline.sh after every
# 3rd finished task, or by hand. Without --apply it only lists what it would do.
#
#   scripts/gc.sh [--apply]
#
# 1. Archive: finished pipeline runs (.tasks/NNN-*/ whose branch is gone and whose <run>/pid is not alive), .coord/handoff-*.md and
#    other finished notes (*.patch, *-night.md, *.txt) → .tasks/archive/<date>/.
# 2. Delete scratch: .coord/tmpbuild/*, .coord/henri_*.out older than 2 days, the agents' stray
#    *.err logs in archived runs. Nothing tracked by git, nothing in engine/giac/_downloads or spike/prebuilt.
# 3. Clutter (A27): .tasks/pass-*, report-* and night-*.log, .coord/*.png and *.apk older than 2 days → the archive; a device-N
#    older than 2 days loses its runner tree (A56f1, size reported) and moves with its logs; *.log in
#    the archive older than 2 days are gzipped; engine/giac/_out/key-<k> that no local branch (nor phase-1) uses and archive
#    folders older than 14 days are deleted (never gsl, gsl.prev, base, release). The report gives the space freed.
# 4. Audit: every repo path named in CLAUDE.md and docs/README.md must exist; decided research notes, reports in docs/shifts/
#    (*-report.md, *-report-N.md) whose last commit is more than 7 days old (git log, not the mtime: a fresh worktree's mtime is
#    its checkout time) and package files whose id has a run's merge commit on phase-1 (`: <ID>(f<k>)? (pipeline run`, id_merged's
#    merge rule, A297) are listed to delete (rules section 10, A75). Tracked files are never moved or deleted here: the
#    audit's findings go to .tasks/gc-<date>.md (a dry run: gc-<date>-dry.md) for the owner (or the next Opus pass).
set -euo pipefail
apply=0; [[ "${1:-}" == "--apply" ]] && apply=1
self_dir="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"  # before the cd below: a relative call resolves here, not in the main checkout
main="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"; cd "$main"
coord="${N62_COORD:-$main/.coord}"; tasks="$main/.tasks"
today="$(date +%F)"; arch="$tasks/archive/$today"; report="$tasks/gc-$today.md"
mkdir -p "$tasks"
[[ $apply -eq 1 ]] || report="$tasks/gc-$today-dry.md"  # a dry run never overwrites the day's applied report
# The path audit reads CLAUDE.md, docs/ and the repo paths of phase-1, not of whatever the main checkout has out.
integ="$(git worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/phase-1$/{print w}')"
[[ -n "$integ" ]] || integ="$main"
# shellcheck source=scripts/pipeline-lib.sh
source "$self_dir/pipeline-lib.sh"
kb() { du -sk "$@" 2>/dev/null | awk '{s+=$1} END{print s+0}'; }
freed=0
act() { if [[ $apply -eq 1 ]]; then "$@"; else echo "would: $*"; fi; }
{
  echo "# GC $today ($( [[ $apply -eq 1 ]] && echo applied || echo dry run ))"
  echo; echo "## Archived"
  for d in "$tasks"/[0-9][0-9][0-9]-*/; do
    [[ -d "$d" ]] || continue
    # A47a: a run writes its pid to <run>/pid; while that pid lives the run is not finished (its branch may not exist yet)
    rp="$(cat "$d/pid" 2>/dev/null || true)"
    if [[ "$rp" =~ ^[1-9][0-9]*$ ]] && kill -0 "$rp" 2>/dev/null; then echo "- $d kept (its run, pid $rp, is alive)"; continue; fi
    b="$(grep -m1 -oE 'on branch [^ ]+' "$d/spec.md" 2>/dev/null | cut -d' ' -f3 || true)"
    if [[ -z "$b" ]] || ! git show-ref --verify --quiet "refs/heads/$b"; then
      act rm -f "$d"/*.err; act mkdir -p "$arch"; act mv "$d" "$arch/"; echo "- $d (branch ${b:-?} gone)"
    fi
  done
  for f in "$coord"/handoff-*.md "$coord"/*.patch "$coord"/*-night.md "$coord"/*-night-*.txt; do
    [[ -f "$f" ]] || continue; act mkdir -p "$arch"; act mv "$f" "$arch/"; echo "- $f"
  done
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue; act mkdir -p "$arch"; act mv "$f" "$arch/"; echo "- $f (older than 2 days)"
  done < <({ find "$tasks" -maxdepth 1 \( -name 'pass-*' -o -name 'report-*' -o -name 'night-*.log' \) -mtime +2
             find "$coord" -maxdepth 1 \( -name '*.png' -o -name '*.apk' \) -type f -mtime +2; } 2>/dev/null | sort)
  # A56f1: a device step keeps its runner tree (.tasks/device-N/tree, a hard-link copy of node_modules) after a skip. A device-N whose
  # own files are all older than 2 days is finished (a step lasts 30 minutes): its tree goes (with its size), its logs move to the archive.
  for d in "$tasks"/device-[0-9]*/; do
    d="${d%/}"; [[ -d "$d" ]] || continue
    [[ -z "$(find "$d" -maxdepth 1 ! -name tree -mtime -2 2>/dev/null | head -n1)" ]] || continue
    if [[ -d "$d/tree" ]]; then
      tk="$(kb "$d/tree")"; freed=$((freed + tk)); act rm -rf "$d/tree"; echo "- $d/tree removed ($tk kB)"
    fi
    act mkdir -p "$arch"; act mv "$d" "$arch/"; echo "- $d (older than 2 days)"
  done
  echo; echo "## Gzipped (*.log in the archive older than 2 days)"
  gz_before=0; gz_after=0
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    sz=$(( $(wc -c < "$f") )); gz_before=$((gz_before + sz))
    gz_after=$((gz_after + $(gzip -c "$f" | wc -c)))
    act gzip -f "$f"; echo "- $f"
  done < <(find "$tasks/archive" -name '*.log' -type f -mtime +2 2>/dev/null | sort)
  echo "- saving: $(( (gz_before - gz_after) / 1024 )) kB ($((gz_before / 1024)) kB → $((gz_after / 1024)) kB)"
  echo; echo "## Deleted"
  for f in "$coord"/tmpbuild/* $(find "$coord" -maxdepth 1 -name 'henri_*.out' -mtime +2 2>/dev/null); do
    [[ -e "$f" ]] || continue; act rm -rf "$f"; echo "- $f"
  done
  # A69: Claude's scratch folders of runs whose worktree is gone: <claude tmp>/<main>--claude-worktrees-pl-*, kept when a live worktree has that name
  live=" "; while read -r w; do live+="$(claude_scratch_name "$w") "; done < <(git worktree list --porcelain | awk '/^worktree /{print $2}')
  sc_prefix="$(claude_scratch_name "$main")--claude-worktrees-pl-"
  for e in "$(claude_tmp_dir)/$sc_prefix"*; do
    [[ -d "$e" && "$live" != *" ${e##*/} "* ]] || continue
    freed=$((freed + $(kb "$e"))); act rm -rf "$e"; echo "- $e (Claude scratch of a run whose worktree is gone)"
  done
  echo; echo "## Pruned (engine builds no branch uses; archive folders older than 14 days)"
  keep=""; keys_ok=1
  # a key counts only when git could read the tree: engine_key hides a failing ls-tree (the hash of nothing), and a lost key prunes a build in use
  for br in phase-1 $(git for-each-ref --format='%(refname:short)' refs/heads); do
    if git -C "$main" ls-tree -r "$br" -- engine/giac/build-wasm.sh >/dev/null 2>&1 && k="$(engine_key "$main" "$br")" && [[ -n "$k" ]]; then keep+=" $k"
    else keys_ok=0; echo "- engine key of $br unreadable"; fi
  done
  if [[ $keys_ok -eq 0 ]]; then echo "- engine builds (key-*) NOT pruned: a branch's engine key could not be read"; fi
  for e in "$main"/engine/giac/_out/key-*; do
    [[ -d "$e" && $keys_ok -eq 1 ]] || continue
    k="${e##*/key-}"; [[ "$keep" == *" $k"* ]] && continue
    freed=$((freed + $(kb "$e"))); act rm -rf "$e"; echo "- $e (key of no branch)"
  done
  cutoff="$(date -d '14 days ago' +%F)"
  for d in "$tasks"/archive/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]; do
    [[ -d "$d" && "${d##*/}" < "$cutoff" ]] || continue
    freed=$((freed + $(kb "$d"))); act rm -rf "$d"; echo "- $d (older than 14 days)"
  done
  echo "- space freed: $((freed / 1024)) MB ($freed kB)"
  echo; echo "## Decided research notes (delete (rules section 10): git rm in the next docs commit)"
  grep -liE '^\*\*status[^*]*decided' "$integ"/docs/research/*.md 2>/dev/null | sed "s|^$integ/|- |" || true
  echo; echo "## Stale paths in CLAUDE.md and docs/README.md (phase-1 worktree $integ)"
  cd "$integ"
  for doc in CLAUDE.md docs/README.md; do
    [[ -f "$doc" ]] || { echo "- $doc is missing"; continue; }
    { grep -oE '\b(app|docs|engine|tools|tests|spec|scripts|android|spike|find|fdroid|fastlane|logo)/[A-Za-z0-9_./-]*(\.[a-z]+|/)' "$doc" || true; } | sort -u |
    while read -r p; do
      [[ "$p" =~ (_out|_build|_work|_downloads|node_modules|\.venv|test/gallery)/ ]] && continue
      q="${p%/}"; [[ "$doc" == docs/README.md && -e "docs/$q" ]] && continue
      [[ -e "$q" ]] || echo "- $doc names $p, which does not exist"
    done
  done
  echo; echo "## Reports in docs/shifts/ whose last commit is more than 7 days old (delete, rules section 10; tracked, not touched here)"
  cut_s=$(( $(date +%s) - 7 * 86400 ))
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    ct="$(git log -1 --format=%ct -- "$f" 2>/dev/null || true)"
    [[ "$ct" =~ ^[0-9]+$ && $ct -lt $cut_s ]] && echo "- $f (last commit $(git log -1 --format='%h %cs' -- "$f"))"
  done < <(git ls-files -- 'docs/shifts/*-report.md' 'docs/shifts/*-report-[0-9].md' | sort)
  echo; echo "## Package files whose package is merged (delete with its row, A75; tracked, not touched here)"
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    pid="$(basename "$f" .md)"
    m="$(merge_subject_of "$pid" phase-1)" || continue  # A297: the pipeline's merge rule, not every subject that names the id
    fix=""; [[ ! "$m" =~ :\ (${pid}f[0-9]+)\ \(pipeline\ run ]] || fix=" (${BASH_REMATCH[1]})"
    echo "- $f (merged in ${m%% *}$fix)"
  done < <(git ls-files -- 'docs/shifts/packages/*.md' | sort)
  cd "$main"
  echo; echo "## Worktrees and branches"; git worktree list | sed 's/^/- /'
  del=""
  while read -r br; do
    [[ -n "$br" ]] || continue
    w="$(git worktree list --porcelain | awk -v b="refs/heads/$br" '/^worktree /{w=$2} $0=="branch "b{print w}')"
    if [[ -n "$w" ]]; then echo "- merged into phase-1, checked out in $w: $br"; else del+="$br "; fi
  done < <(git branch --merged phase-1 --format='%(refname:short)' | grep -vE '^(master|phase-1)$')
  echo "- merged into phase-1, deletable with git branch -d: $del"
} | if [[ $apply -eq 1 && -s "$report" ]]; then { printf '\n---\n\n' >> "$report"; tee -a "$report"; }; else tee "$report"; fi
if [[ $apply -eq 1 ]]; then
  [[ ! -s "$coord/log.md" || -z "$(tail -c1 "$coord/log.md")" ]] || echo >> "$coord/log.md"
  printf -- '- %s gc applied; report %s\n' "$(date +%H:%M)" "$report" >> "$coord/log.md"
fi

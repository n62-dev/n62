#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test of A287 (scripts/pipeline-books.sh): the shared docs keep their books on phase-1. A sandbox repo with stub claude and npm runs
# scripts/pipeline.sh itself (no real agent): a run that merges leaves the merge's tree equal to the audited tree, and the next commit
# on phase-1 deletes the package file, its links and its brief 0c row (a FIX id's: its base's row and file, A293); the branch deletes
# nothing; two runs with adjacent rows merge without a resolve round; a task text, a FIX id with no row, --no-merge and NOT MERGED keep everything; a failing books step warns.
#   scripts/pipeline-books.test.sh [path/to/pipeline.sh]      (default: the script next to this test)
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${1:-$here/pipeline.sh}"
export N62_MODEL_CAP=none N62_ALLOW_UNPACKAGED_IDS=1
fails=0
fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# shellcheck source=scripts/pipeline-lib.sh
source "$here/pipeline-lib.sh"
gc() { git -C "$1" -c user.name=t -c user.email=t@t commit -q -m "$2"; }

# the unit: books_rows_drop deletes only lane-table rows that name the id first and sit on the run's branch
if [[ -f "$here/pipeline-books.sh" ]]; then
  source "$here/pipeline-books.sh"
  cat > "$tmp/brief.md" <<'EOF'
## 0c. queue
### The day's packages
| Step | What | Agent | Branch | After |
| D1 | B1 by day | ron | `p1/b1` | – |
### Lane B queue
| Step | What | Agent, model | Branch | After |
|---|---|---|---|---|
| 1 | [B1](packages/B1.md) one | ron, Opus | `p1/b1` | – |
| 2 | B1 again on another branch | ron, Opus | `p1/other` | – |
| 3 | [B10](packages/B10.md) ten, after B1 | ron, Opus | `p1/b1` | B1 |
| 4 | B3 three, kept branch | ron, Opus | `p1/b3` | – |
## 2. Read
EOF
  [[ "$(books_rows_drop "$tmp/brief.md" B1 p1/b1)" == 1 ]] || fail "books_rows_drop: B1 on p1/b1 is not one row"
  grep -q '| 1 | \[B1\]' "$tmp/brief.md" && fail "books_rows_drop: the row of B1 on p1/b1 stays"
  grep -q '| D1 | B1 by day' "$tmp/brief.md" && grep -q '| 2 | B1 again' "$tmp/brief.md" && grep -q '| 3 | \[B10\]' "$tmp/brief.md" || fail "books_rows_drop: a row outside the lane tables, on another branch or of B10 went: $(cat "$tmp/brief.md")"
  [[ "$(books_rows_drop "$tmp/brief.md" B3f1 p1/b3)" == 1 ]] && ! grep -q 'B3 three' "$tmp/brief.md" || fail "books_rows_drop: a FIX id does not take its base id's row on its branch"
  [[ "$(books_rows_drop "$tmp/brief.md" B7f1 p1/b7)" == 0 ]] || fail "books_rows_drop: a FIX id with no row deleted something"
else fail "no scripts/pipeline-books.sh"; fi

# the sandbox: a phase-1 with a brief whose lane table holds the packages' rows next to each other, their files and a link from elsewhere
bk="$tmp/bk"; mkdir -p "$bk/bin" "$bk/tools" "$bk/docs/shifts/packages" "$bk/app/node_modules/x"; git init -q -b main "$bk"
printf '#!/bin/sh\nexit 0\n' > "$bk/tools/devlock.sh"; cp "$here/../tools/docs-check.mjs" "$bk/tools/"; echo t > "$bk/app/keep"; echo t > "$bk/tracked"
printf '#!/bin/sh\n[ "$1" = ci ] && { mkdir -p node_modules/x; exit 0; }\nexit 0\n' > "$bk/bin/npm"
cat > "$bk/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) [ -z "$BK_DIRTY" ] || echo dirty >> "$BK_DIRTY/tracked"; echo APPROVED; exit 0;;
  *"a merge of phase-1 is in progress"*) echo "not resolved"; exit 0;;
esac
echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; echo done
STUB
chmod +x "$bk/bin/"* "$bk/tools/devlock.sh"
{ echo '## 0c. Night shifts'; echo '### Lane B queue'; echo '| Step | What | Agent, model | Branch | After |'; echo '|---|---|---|---|---|'
  for p in B1 B2 B4 B5 B6; do echo "| ${p,,} | [$p](packages/$p.md) the $p package | ron, Opus | \`p1/${p,,}\` | – |"; done
  echo '| b9 | [B9](packages/B9.md) after B1 | ron, Opus | `p1/b9` | B1 |'; echo '| x1 | B1 on another branch | ron, Opus | `p1/zz` | – |'
  echo '| b7 | [B7](packages/B7.md) on another branch than its FIX | ron, Opus | `p1/zz7` | – |'
  echo '## 2. Read'; } > "$bk/docs/shifts/brief.md"
printf 'see [the B1 text](shifts/packages/B1.md#why) and [B9](shifts/packages/B9.md)\n' > "$bk/docs/notes.md"
printf 'see [the B6 text](shifts/packages/B6.md) and [its fix](shifts/packages/B6f1.md)\n' > "$bk/docs/fixnotes.md"
for p in B1 B2 B4 B5 B6 B6f1 B7 B7f1 B8 B9; do printf '### ron, %s: a sandbox package, branch `p1/%s`\nbody\n' "$p" "${p,,}" > "$bk/docs/shifts/packages/$p.md"; done
echo 'the fix of [B6](B6.md)' >> "$bk/docs/shifts/packages/B6f1.md"
git -C "$bk" add -A; gc "$bk" init; git -C "$bk" branch phase-1
for b in b1 b2; do git -C "$bk" branch "p1/$b" phase-1; git -C "$bk" worktree add -q "$tmp/w-$b" "p1/$b"; echo "$b" > "$tmp/w-$b/$b.txt"; git -C "$tmp/w-$b" add -A; gc "$tmp/w-$b" "work $b"; git -C "$bk" worktree remove --force "$tmp/w-$b"; done
bkrun() { (cd "$bk" && env -u N62_COORD -u BK_DIRTY PATH="$bk/bin:$PATH" GIAC_OUT="$bk/engine" "$script" "$@" 2>&1); }
p1has() { [[ "$(git -C "$bk" cat-file -t "phase-1:docs/shifts/packages/$1.md" 2>/dev/null)" == blob ]]; }
p1row() { git -C "$bk" show phase-1:docs/shifts/brief.md | grep -qF "| $1 |"; }
p1q="$bk/.claude/worktrees/phase-1"

# (a) B1, a review-only run of a finished branch: MERGED; the merge's tree is the audited tree; the next commit is the books
out="$(bkrun ron B1 --no-worker --checks none)"
grep -q '^RESULT #[0-9]* B1: MERGED' <<<"$out" || fail "(a) the B1 run did not merge: $out"
mc="$(git -C "$bk" rev-parse phase-1^ 2>/dev/null)"
[[ "$(git -C "$bk" log -1 --format=%s phase-1)" == 'chore(B1): books after the merge (A287)' ]] || fail "(a) phase-1's tip is not the books commit: $(git -C "$bk" log -3 --format=%s phase-1)"
[[ "$(git -C "$bk" log -1 --format=%s "$mc")" == 'Merge p1/b1: B1 (pipeline run '* ]] || fail "(a) the books commit's parent is not B1's merge: $(git -C "$bk" log -1 --format=%s "$mc")"
[[ -z "$(git -C "$bk" diff "$mc^2" "$mc")" ]] || fail "(a) the merge's tree is not the audited tree: $(git -C "$bk" diff --stat "$mc^2" "$mc")"
git -C "$bk" show "$mc:docs/shifts/packages/B1.md" >/dev/null 2>&1 || fail "(a) the merge commit lacks B1's package file (the branch deleted it)"
[[ -z "$(git -C "$bk" log --format=%s --grep='(A75)' "$mc^1..$mc^2")" ]] || fail "(a) the branch has an A75 commit"
[[ -z "$(git -C "$bk" diff --name-only "$mc^1...$mc^2" -- docs/shifts/brief.md)" ]] || fail "(a) the branch's diff touches brief.md"
p1has B1 && fail "(a) phase-1 still has docs/shifts/packages/B1.md"
p1row b1 && fail "(a) phase-1 still has B1's row"
p1row b9 && p1row x1 && p1row b2 && p1has B9 || fail "(a) the books took a row naming B1 later, B1's row on another branch, B2's row or B9's file: $(git -C "$bk" show phase-1:docs/shifts/brief.md)"
[[ "$(git -C "$bk" show phase-1:docs/notes.md)" == 'see the B1 text and [B9](shifts/packages/B9.md)' ]] || fail "(a) the link to B1's file is not unlinked, or B9's went: $(git -C "$bk" show phase-1:docs/notes.md)"
[[ "$(git -C "$bk" show --name-only --format= phase-1 | sort | paste -sd' ' -)" == "docs/notes.md docs/shifts/brief.md docs/shifts/packages/B1.md" ]] || fail "(a) the books commit touches other files: $(git -C "$bk" show --stat phase-1)"
(cd "$p1q" && node tools/docs-check.mjs >/dev/null 2>&1) || fail "(a) docs-check fails on phase-1 after the books"
integ_clean "$p1q" || fail "(a) the phase-1 worktree is left dirty"
grep -qE 'B1: books kept \(' "$bk/.coord/log.md" || fail "(a) the books are not logged: $(grep 'B1' "$bk/.coord/log.md" | tail -n 3)"
# (b) B2, the next row: its branch is from before B1's books; it merges with no resolve round, and its own books follow
out="$(bkrun ron B2 --no-worker --checks none)"
grep -q '^RESULT #[0-9]* B2: MERGED' <<<"$out" || fail "(b) the B2 run (adjacent row) did not merge: $out"
ls "$bk"/.tasks/*-b2/resolve-*.txt >/dev/null 2>&1 && fail "(b) the B2 run had a resolve round"
grep -q 'B2: conflicts with phase-1' "$bk/.coord/log.md" && fail "(b) the B2 run met a conflict"
{ p1has B2 || p1row b2; } && fail "(b) B2's file or row stays after its merge"
# (c) a task text with a package-shaped id: no books; the file and the row stay
out="$(bkrun ron "a sandbox task" --id B4 --branch p1/b4 --checks none)"
grep -q '^RESULT #[0-9]* B4: MERGED' <<<"$out" || fail "(c) the task text's run did not merge: $out"
[[ "$(git -C "$bk" log -1 --format=%s phase-1)" == 'Merge p1/b4: B4 (pipeline run '* ]] && p1has B4 && p1row b4 || fail "(c) a task text's run kept books: $(git -C "$bk" log -2 --format=%s phase-1)"
# (d) a FIX id with no row on its branch (B7's row is on another branch; B8 has no row, merged before): no books, the base's file and its own stay
for p in B7 B8; do
  out="$(bkrun ron "a fix" --id "${p}f1" --branch "p1/${p,,}" --checks none)"
  grep -q "^RESULT #[0-9]* ${p}f1: MERGED" <<<"$out" && [[ "$(git -C "$bk" log -1 --format=%s phase-1)" == "Merge p1/${p,,}: ${p}f1 (pipeline run "* ]] && p1has "$p" || fail "(d) a FIX id of $p with no row on its branch kept books, took $p's file or did not merge: $out"
done
p1has B7f1 && p1row b7 || fail "(d) a FIX id on another branch took its own file or its base's row"
# (d2) a FIX id whose base row is on its branch (A293): the row, the base's package file and the FIX's own file (which links to the
# base's) go in the one books commit, and the links to both become text
p1has B6 && p1has B6f1 && p1row b6 || fail "(d2) the sandbox lacks B6's file, B6f1's file or B6's row before the run"
out="$(bkrun ron "a fix" --id B6f1 --branch p1/b6 --checks none)"
grep -q '^RESULT #[0-9]* B6f1: MERGED' <<<"$out" && [[ "$(git -C "$bk" log -1 --format=%s phase-1)" == 'chore(B6f1): books after the merge (A287)' ]] && ! p1row b6 || fail "(d2) a FIX id's base row on its branch is not deleted: $out"
p1has B6 && fail "(d2) the base's package file stays after its FIX merged the base's branch"
p1has B6f1 && fail "(d2) the FIX's own package file stays"
[[ "$(git -C "$bk" show phase-1:docs/fixnotes.md)" == 'see the B6 text and its fix' ]] || fail "(d2) the links to B6's and B6f1's files are not unlinked: $(git -C "$bk" show phase-1:docs/fixnotes.md)"
[[ "$(git -C "$bk" show --name-only --format= phase-1 | sort | paste -sd' ' -)" == "docs/fixnotes.md docs/shifts/brief.md docs/shifts/packages/B6.md docs/shifts/packages/B6f1.md" ]] || fail "(d2) the books commit touches other files: $(git -C "$bk" show --stat phase-1)"
(cd "$p1q" && node tools/docs-check.mjs >/dev/null 2>&1) || fail "(d2) docs-check fails on phase-1 after the books"
# (e) --no-merge: nothing merges, the file and the row stay
out="$(bkrun ron B5 --checks none --no-merge)"
grep -q '^RESULT #[0-9]* B5: APPROVED, not merged' <<<"$out" && p1has B5 && p1row b5 || fail "(e) a --no-merge run took B5's file or row: $out"
# (f) NOT MERGED (the phase-1 worktree went dirty during the audit): the file and the row stay
git -C "$bk" worktree remove --force "$bk/.claude/worktrees/pl-"*-b5 >/dev/null 2>&1; git -C "$bk" branch -D p1/b5 >/dev/null 2>&1
out="$(cd "$bk" && env -u N62_COORD BK_DIRTY="$p1q" PATH="$bk/bin:$PATH" GIAC_OUT="$bk/engine" "$script" ron B5 --checks none 2>&1)"
grep -q '^RESULT #[0-9]* B5: NOT MERGED' <<<"$out" && p1has B5 && p1row b5 || fail "(f) a NOT MERGED run took B5's file or row: $out"
git -C "$p1q" checkout -q tracked
# (g) a failing books step (the docs check fails on the books commit: a broken link phase-1 got with the merge): WARN, reset, RESULT MERGED
git -C "$bk" branch p1/b9 phase-1; git -C "$bk" worktree add -q "$tmp/w-b9" p1/b9; echo '[x](nowhere.md)' > "$tmp/w-b9/docs/bad.md"
git -C "$tmp/w-b9" add -A; gc "$tmp/w-b9" "a broken link"; git -C "$bk" worktree remove --force "$tmp/w-b9"
out="$(bkrun ron B9 --no-worker --checks none)"
grep -q '^RESULT #[0-9]* B9: MERGED' <<<"$out" || fail "(g) a failing books step changed the RESULT: $out"
[[ "$(git -C "$bk" log -1 --format=%s phase-1)" == 'Merge p1/b9: B9 (pipeline run '* ]] && p1has B9 && p1row b9 && integ_clean "$p1q" || fail "(g) the failed books were not reset to the merge: $(git -C "$bk" log -2 --format=%s phase-1)"
grep -qE 'B9: WARN books not kept: docs check failed: link: docs/bad.md' "$bk/.coord/log.md" || fail "(g) no WARN books not kept line: $(grep B9 "$bk/.coord/log.md" | tail -n 3)"
# (h) the dry run names the books step; the A75 drop is gone from pipeline.sh
grep -qF 'books (A287): after MERGED' <<<"$(bkrun ron B5 --dry-run)" || fail "(h) the dry run does not name the books step"
grep -qF 'with docs/shifts/packages/B5.md' <<<"$(bkrun ron "a fix" --id B5f1 --branch p1/b5 --dry-run)" || fail "(h) the dry run of a FIX id does not name its base's package file"
grep -q '^package_file_drop\|package_file_drop *#' "$script" "$here/pipeline-jobs.sh" "$here/pipeline-rounds.sh" && fail "(h) pipeline.sh still drops the package file on the branch (A75)"

[[ $fails -eq 0 ]] && { echo "pipeline-books.test.sh: all passed"; exit 0; }
echo "pipeline-books.test.sh: $fails failed" >&2; exit 1

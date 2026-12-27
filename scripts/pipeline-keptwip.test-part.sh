#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A321 (scripts/pipeline-rounds.sh kept_wip_commit, merge_phase1): a kept worktree left dirty by a cut round is committed before the run
# merges phase-1. Sourced at the end of scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, script, sb, gc and JOUT.
kw="$tmp/kw"; mkdir -p "$kw/bin" "$kw/tools" "$kw/docs/shifts" "$kw/app" "$kw/tests"; git init -q -b main "$kw"
cp "$sb/tools/devlock.sh" "$kw/tools/"; : > "$kw/docs/shifts/brief.md"; printf 'node_modules\n' > "$kw/.gitignore"; echo t > "$kw/tests/keep"
seq 1 12 > "$kw/app/keep"
cat > "$kw/bin/claude" <<'STUB'
#!/bin/sh
. "$JOUT"
case "$*" in
  *"--agent sofia"*) jout "$*" APPROVED;;
  *" -n resolve-"*) git checkout -q --ours . && git add -A && git -c user.name=t -c user.email=t@t commit -q --no-edit; jout "$*" resolved;;
  *) echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; jout "$*" done;;
esac
STUB
printf '#!/bin/sh\n[ "$1" = ci ] && mkdir -p node_modules/x\nexit 0\n' > "$kw/bin/npm"; chmod +x "$kw/bin/"*
git -C "$kw" add -A; gc "$kw" init; git -C "$kw" branch phase-1
git -C "$kw" worktree add -q "$kw/.claude/worktrees/phase-1" phase-1
mkdir -p "$kw/.claude/worktrees/phase-1/app/node_modules/x" "$kw/.coord"
git -C "$kw" config core.hooksPath "$kw/.git/hooks"
kwcommit() { git -C "$1" -c user.name=t -c user.email=t@t commit -q "${@:2}"; }
kwkept() {  # <ID>: a kept pipeline worktree on p1/<id> with one commit of the cut run #7; sets kwt
  local low="${1,,}"; kwt="$kw/.claude/worktrees/pl-007-$low"
  git -C "$kw" worktree add -q "$kwt" -b "p1/$low" phase-1
  echo "$low" > "$kwt/app/$low.txt"; git -C "$kwt" add -A; kwcommit "$kwt" -m "work $1" -m 'Co-Authored-By: Stub Model <noreply@anthropic.com>'
  echo "- 13:00 pipeline #7 $1 (annabell, sonnet, effort high) on p1/$low: started; PW_PORT 5207" >> "$kw/.coord/log.md"
}
kwmove() {  # <sed expression>: phase-1 moves on in app/keep
  sed -i "$1" "$kw/.claude/worktrees/phase-1/app/keep"; kwcommit "$kw/.claude/worktrees/phase-1" -am "phase-1 moves: $1"
}
kwrun() { (cd "$kw" && unset N62_COORD PW_PORT && PATH="$kw/bin:$PATH" GIAC_OUT="$kw/engine" timeout -k 10 300 "$script" annabell "kept task" --checks none --id "$1" --branch "p1/${1,,}" "${@:2}" 2>&1); }
kwwips() { git -C "$kw" log --all --format=%H --grep="^wip($1): " | wc -l; }
kwlines() { grep -E " $1: " "$kw/.coord/log.md"; }
kwsaid() { kwlines "$1" | grep -qE "pipeline #[0-9]+ $1: committed the uncommitted edits of an earlier cut round \([0-9a-f]{7,}\)$"; }

# K1: review-only, a tracked file modified, phase-1 changed the same file elsewhere (git refuses to merge over it): one wip commit of
# the cut run, logged, then the merge; a node_modules copy left half done is not committed
kwkept K1; sed -i 's/^12$/twelve/' "$kwt/app/keep"; mkdir -p "$kwt/app/node_modules.tmp.99"; echo x > "$kwt/app/node_modules.tmp.99/f"
kwmove 's/^1$/one/'
out="$(kwrun K1 --no-worker)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^RESULT #[0-9]+ K1: MERGED ' <<<"$out" || fail "A321 K1: a dirty kept worktree did not merge (rc $rc): $out"
kwsaid K1 || fail "A321 K1: the wip commit is not logged: $(kwlines K1)"
c="$(git -C "$kw" log --all --format=%H --grep='^wip(K1): ')"
[[ "$(kwwips K1)" -eq 1 ]] && git -C "$kw" merge-base --is-ancestor "$c" phase-1 || fail "A321 K1: not exactly one wip commit on phase-1: $(kwwips K1)"
m="$(git -C "$kw" log -1 --format=%B "${c:-phase-1}")"
grep -q '^wip(K1): .*run 7\b' <<<"$m" || fail "A321 K1: the wip subject does not name the cut run 7: $m"
grep -q '^Signed-off-by: ' <<<"$m" && grep -q '^Co-Authored-By: Stub Model ' <<<"$m" || fail "A321 K1: the wip commit lacks -s or the run's trailer: $m"
[[ "$(git -C "$kw" show --format= --name-only "${c:-phase-1}")" == app/keep ]] || fail "A321 K1: the wip commit holds more than the edit: $(git -C "$kw" show --format= --name-only "${c:-phase-1}")"
grep -qx twelve <<<"$(git -C "$kw" show phase-1:app/keep)" && grep -qx one <<<"$(git -C "$kw" show phase-1:app/keep)" || fail "A321 K1: phase-1 lacks the edit or its own change"

# K2: a worker run, an untracked new file under tests/: committed before the merge, and merged with the worker's commit
kwkept K2; echo new > "$kwt/tests/new.test.ts"; kwmove 's/^2$/two/'
out="$(kwrun K2)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^RESULT #[0-9]+ K2: MERGED ' <<<"$out" || fail "A321 K2: a kept worktree with a new file did not merge (rc $rc): $out"
kwsaid K2 && [[ "$(kwwips K2)" -eq 1 && "$(git -C "$kw" show phase-1:tests/new.test.ts 2>/dev/null)" == new ]] || fail "A321 K2: the new file is not in one wip commit on phase-1: $(kwlines K2)"
kwlines K2 | sed -n '/committed the uncommitted edits/,$p' | grep -q 'merging phase-1 into p1/k2' || fail "A321 K2: the wip commit did not come before the merge: $(kwlines K2)"

# K3: a clean kept worktree makes no commit
kwkept K3; kwmove 's/^3$/three/'
out="$(kwrun K3 --no-worker)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^RESULT #[0-9]+ K3: MERGED ' <<<"$out" || fail "A321 K3: a clean kept worktree did not merge (rc $rc): $out"
[[ "$(kwwips K3)" -eq 0 ]] && ! kwlines K3 | grep -q 'uncommitted edits' || fail "A321 K3: a clean kept worktree made a wip commit: $(kwlines K3)"

# K4: the committed edit conflicts with phase-1: the resolve round, as for any conflict
kwkept K4; sed -i 's/^4$/branch-four/' "$kwt/app/keep"; kwmove 's/^4$/four/'
out="$(kwrun K4 --no-worker)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^RESULT #[0-9]+ K4: MERGED ' <<<"$out" || fail "A321 K4: a conflicting edit did not merge (rc $rc): $out"
kwsaid K4 && kwlines K4 | grep -q 'conflicts with phase-1 resolved by annabell' || fail "A321 K4: no wip commit or no resolve round: $(kwlines K4)"

# K5: the commit fails: the run ends and its log line names the files, not "failed without conflicts"; the edits stay
kwkept K5; sed -i 's/^5$/branch-five/' "$kwt/app/keep"; echo n > "$kwt/tests/k5.new"; kwmove 's/^11$/eleven/'
printf '#!/bin/sh\necho "the test hook refuses" >&2\nexit 1\n' > "$kw/.git/hooks/pre-commit"; chmod +x "$kw/.git/hooks/pre-commit"
out="$(kwrun K5 --no-worker)"; rc=$?; rm -f "$kw/.git/hooks/pre-commit"
[[ $rc -ne 0 ]] && grep -qE '^RESULT #[0-9]+ K5: NOT MERGED ' <<<"$out" || fail "A321 K5: a failing wip commit does not end the run (rc $rc): $out"
l="$(kwlines K5 | grep 'NOT MERGED')"
grep -q 'app/keep' <<<"$l" && grep -q 'tests/k5.new' <<<"$l" && grep -q 'the test hook refuses' <<<"$l" || fail "A321 K5: the log line does not name the files and git's reason: $l"
grep -q 'failed without conflicts' <<<"$l" && fail "A321 K5: the run got as far as the merge: $l"
grep -qx branch-five "$kwt/app/keep" && [[ -f "$kwt/tests/k5.new" ]] || fail "A321 K5: the edits are gone from the kept worktree"

# K6: a merge of phase-1 that fails without conflicts: the log line carries git's first error line, not only its last
kwkept K6; kwmove 's/^6$/six/'
printf '#!/bin/sh\necho "error: first line of the refusal" >&2\necho "last line of the refusal" >&2\nexit 1\n' > "$kw/.git/hooks/pre-merge-commit"; chmod +x "$kw/.git/hooks/pre-merge-commit"
out="$(kwrun K6 --no-worker)"; rm -f "$kw/.git/hooks/pre-merge-commit"
l="$(kwlines K6 | grep 'NOT MERGED')"
grep -q 'failed without conflicts: error: first line of the refusal' <<<"$l" || fail "A321 K6: the log line lacks git's first error line: $l $out"

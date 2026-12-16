#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A288 (scripts/pipeline-books.sh id_once, pipeline-lib.sh id_merged -x): a run refuses an id that a merge on phase-1 already carries, before
# any lock or worker; the exact id only. Sourced at the end of scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, here,
# script, gc and JOUT. A sandbox with a real merge `Merge p1/x: G1f1 (pipeline run 7)` on phase-1, a stub claude that logs its -n names and
# a devlock that logs every call before it calls the real one.
io="$tmp/io"; mkdir -p "$io/bin" "$io/tools" "$io/docs/shifts/packages" "$io/app"; git init -q -b main "$io"
cp "$here/../tools/devlock.sh" "$io/tools/devlock-real.sh"
printf '#!/bin/sh\necho "$*" >> "%s/locked"\nexec "%s/tools/devlock-real.sh" "$@"\n' "$io" "$io" > "$io/tools/devlock.sh"; chmod +x "$io/tools/devlock.sh"
printf '{"packages":{"":{}}}\n' > "$io/app/package-lock.json"; echo node_modules/ > "$io/.gitignore"
{
  echo '### Lane B queue'; echo
  echo '| Step | What | Agent, model | Branch | After |'; echo '|---|---|---|---|---|'
  echo '| 1 | [G4](packages/G4.md) after G1, met by G1f1 | gorge, Sonnet | `p1/g4` | G1 |'
} > "$io/docs/shifts/brief.md"
for p in G3 G4; do printf '### gorge, %s: a sandbox package, branch `p1/%s`\nbody\n' "$p" "${p,,}" > "$io/docs/shifts/packages/$p.md"; done
cat > "$io/bin/claude" <<STUB
#!/bin/sh
. "\$JOUT"
name=""; prev=""; for a in "\$@"; do [ "\$prev" = "-n" ] && name="\$a"; prev="\$a"; done
echo "\$name" >> "$io/calls"
case "\$name" in
  pass-*) jout "\$*" "OPUS PASS 5";;
  audit-*) jout "\$*" APPROVED;;
  *) echo w > "w-\$name.txt"; git add -A; git -c user.name=t -c user.email=t@t commit -qm work; jout "\$*" "Last commit abc1234; done.";;
esac
STUB
printf '#!/bin/sh\n[ "$1" = ci ] && { mkdir -p node_modules; printf %s "{\\"packages\\":{}}" > node_modules/.package-lock.json; }\nexit 0\n' > "$io/bin/npm"
chmod +x "$io/bin/"*; git -C "$io" add -A; gc "$io" init; git -C "$io" branch phase-1
git -C "$io" worktree add -q "$io/.claude/worktrees/phase-1" phase-1
p1io="$io/.claude/worktrees/phase-1"
mkdir -p "$p1io/app/node_modules"; printf '{"packages":{}}' > "$p1io/app/node_modules/.package-lock.json"
# phase-1: the merge of G1f1 (its short hash is what the refusal names), and a merge of the free-text default id "task"
iomerge() {  # <branch> <subject>
  git -C "$io" branch "$1" phase-1; git -C "$io" worktree add -q "$io/.claude/worktrees/tmp-merge" "$1"
  gc "$io/.claude/worktrees/tmp-merge" "work of $1"; git -C "$io" worktree remove "$io/.claude/worktrees/tmp-merge"
  git -C "$p1io" -c user.name=t -c user.email=t@t merge -q --no-ff -m "$2" "$1"
}
iomerge p1/x "Merge p1/x: G1f1 (pipeline run 7)"; iomh="$(git -C "$p1io" rev-parse --short HEAD)"
iomerge p1/free "Merge p1/free: task (pipeline run 8)"
iorun() { rm -f "$io/calls" "$io/locked"; (cd "$io" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$io/bin:$PATH" GIAC_OUT="$io/engine" timeout -k 10 300 "$script" "$@" 2>&1); }
iogoes() {  # <label> <RESULT id> <args...>: the run is not refused: an agent ran and the run is APPROVED
  local label="$1" rid="$2"; shift 2
  out="$(iorun gorge "$@" --checks none --no-merge)"; rc=$?
  [[ $rc -eq 0 ]] && grep -qE "^RESULT #[0-9]+ $rid: APPROVED, not merged" <<<"$out" && ! grep -q 'already merged' <<<"$out" || fail "A288: $label: $rid did not go on (rc $rc): $(tail -n 3 <<<"$out")"
}

# the refusal: no worker, no lock, no branch, no worktree; a RESULT line with a run number, and the log line
out="$(iorun gorge "a fix" --id G1f1 --branch p1/y --checks none --no-merge)"; rc=$?
[[ $rc -eq 1 ]] && grep -qxE "RESULT #[0-9]+ G1f1: NOT MERGED \(the id G1f1 is already merged as $iomh: mint a new id\)" <<<"$out" || fail "A288: a merged id is not refused (rc $rc, merge $iomh): $out"
[[ ! -s "$io/calls" ]] || fail "A288: an agent was started for the merged id: $(paste -sd' ' "$io/calls")"
grep -q '^acquire' "$io/locked" 2>/dev/null && fail "A288: a lock was taken for the merged id: $(grep '^acquire' "$io/locked")"
git -C "$io" show-ref --verify --quiet refs/heads/p1/y && fail "A288: a branch was made for the merged id"
grep -qE "pipeline #[0-9]+ G1f1: NOT MERGED \(the id G1f1 is already merged as $iomh: mint a new id\)$" "$io/.coord/log.md" || fail "A288: no log line for the refusal: $(tail -n 3 "$io/.coord/log.md" 2>&1)"
# a kept branch is left as it is
git -C "$io" branch p1/y phase-1
out="$(iorun gorge "a fix" --id G1f1 --branch p1/y --no-worker --checks none)"; rc=$?
[[ $rc -eq 1 && ! -s "$io/calls" ]] && grep -q 'G1f1: NOT MERGED (the id G1f1 is already merged as' <<<"$out" || fail "A288: --no-worker of a merged id is not refused (rc $rc): $out"
git -C "$io" show-ref --verify --quiet refs/heads/p1/y || fail "A288: the refusal removed the branch p1/y"
# a dry run says so and goes on (a FIX id's package file stays on phase-1 after its merge, and every package file is dry-run)
out="$(iorun gorge "a fix" --id G1f1 --branch p1/y --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q "^id: the id G1f1 is already merged as $iomh: mint a new id (a real run stops here" <<<"$out" || fail "A288: a dry run does not note the merged id and go on (rc $rc): $(head -n 3 <<<"$out")"

# controls
git -C "$io" branch p1/g2 phase-1; git -C "$io" worktree add -q "$io/.claude/worktrees/tmp-g2" p1/g2
gc "$io/.claude/worktrees/tmp-g2" "work of an earlier run"; git -C "$io" worktree remove "$io/.claude/worktrees/tmp-g2"
iogoes "a resumed run of an id not yet merged" G2f1 "a fix" --id G2f1 --branch p1/g2
git -C "$io" branch p1/g3 phase-1; git -C "$io" worktree add -q "$io/.claude/worktrees/tmp-g3" p1/g3
(cd "$io/.claude/worktrees/tmp-g3" && echo x > g3.txt && git add g3.txt && git -c user.name=t -c user.email=t@t commit -qm "work of G3"); git -C "$io" worktree remove "$io/.claude/worktrees/tmp-g3"
iogoes "--no-worker of an unmerged package" G3 G3 --no-worker
iogoes "G1f2 after G1f1" G1f2 "another fix" --id G1f2 --branch p1/g1f2
iogoes "G1 when only G1f1 is merged" G1 "the package" --id G1 --branch p1/g1
iogoes "free text without an id" task "some task" --branch p1/free2
# an After is still met by the merge of G1f1 (G1's own file is on phase-1, so only the subject's suffix rule can meet it)
printf '### gorge, G1: a sandbox package, branch `p1/g1p`\nbody\n' > "$p1io/docs/shifts/packages/G1.md"
git -C "$p1io" add -A; git -C "$p1io" -c user.name=t -c user.email=t@t commit -qm "G1.md"
iogoes "an After met by G1f1" G4 G4
(cd "$io" && source "$here/pipeline-lib.sh"
 id_merged G1 phase-1 || echo "FAIL: A288: id_merged lost its suffix rule"
 id_merged -x G1 phase-1 && echo "FAIL: A288: id_merged -x G1 is met by G1f1"
 id_merged -x G9 phase-1 && echo "FAIL: A288: id_merged -x G9 is met by a missing package file"
 [[ "$(id_merged -x G1f1 phase-1)" == "$iomh" ]] || echo "FAIL: A288: id_merged -x G1f1 does not print the merge $iomh"
 [[ -z "$(after_waits docs/shifts/brief.md G4 phase-1)" ]] || echo "FAIL: A288: after_waits of G4 is not empty") 2>&1 | grep '^FAIL' >&2 && fails=$((fails + 1))
# an Opus pass has no id of its own to refuse, whatever ids it reads
out="$(iorun pass 5 "G1f1 $iomh")"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^RESULT pass 5: done' <<<"$out" || fail "A288: an Opus pass over a merged id did not run (rc $rc): $(tail -n 3 <<<"$out")"

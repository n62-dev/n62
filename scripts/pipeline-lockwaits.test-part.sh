#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A301 (scripts/pipeline-lockwaits.sh, pipeline.sh queue_enter): lock waits do not count against a run's work cap, a run whose work passes
# it ends itself, and a run in the queue that finds host-cpu busy releases integ while it waits. Sourced at the end of
# scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, here, script, gc and JOUT. A sandbox as A47b's: the real devlock, stub
# agents and npm. The package's numbers (a 60 s budget, 90 s of waits, 30 s of work) are scaled down: a 20 s budget, about 26 s of
# waits and about 3 s of work.
lw="$tmp/lw"; mkdir -p "$lw/bin" "$lw/tools" "$lw/docs/shifts" "$lw/app"; git init -q -b main "$lw"
cp "$here/../tools/devlock.sh" "$lw/tools/"; : > "$lw/docs/shifts/brief.md"; echo node_modules/ > "$lw/.gitignore"
printf '{"packages":{"":{}}}\n' > "$lw/app/package-lock.json"  # node_modules with this hidden lock are fresh: no npm ci at a start
cat > "$lw/bin/npm" <<STUB
#!/bin/sh
case "\$*" in
  ci*) mkdir -p node_modules; printf '{"packages":{}}' > node_modules/.package-lock.json;;
  *test:pwa*) sleep "\${LW_CHECK:-0}"; exit "\${LW_CHECK_RC:-0}";;   # A320: a long check of LW_CHECK seconds
  *typecheck*) echo "\$(git rev-parse --abbrev-ref HEAD) integ=\$(cat "$lw/.coord/locks/integ/owner" 2>/dev/null || echo free) host-cpu=\$(cat "$lw/.coord/locks/host-cpu/owner" 2>/dev/null || echo free)" >> "$lw/checks";;
esac
exit 0
STUB
cat > "$lw/bin/claude" <<STUB
#!/bin/sh
. "\$JOUT"
br=\$(git rev-parse --abbrev-ref HEAD 2>/dev/null | tr / -)
case "\$*" in
  *"--agent sofia"*) sleep "\${LW_AUDIT:-0}"; jout "\$*" APPROVED;;
  *" -n resolve-"*) echo "\$br host-cpu=\$(cat "$lw/.coord/locks/host-cpu/owner" 2>/dev/null || echo free)" >> "$lw/resolves"   # W5: the locks a resolve round runs under
     git checkout -q --ours . && git add -A && git -c user.name=t -c user.email=t@t commit -q --no-edit; jout "\$*" resolved;;
  *) touch "$lw/started-\$br"; i=0; while [ \$i -lt "\${LW_WORK:-0}" ]; do sleep 1; i=\$((i + 1)); done   # LW_WORK seconds of work
     echo w > "\$br.txt"; [ -z "\${LW_SHARED:-}" ] || echo "\$br" > "\$LW_SHARED"; git add -A; git -c user.name=t -c user.email=t@t commit -qm "work \$br"; jout "\$*" done;;
esac
STUB
chmod +x "$lw/bin/"*; git -C "$lw" add -A; gc "$lw" init; git -C "$lw" branch phase-1
git -C "$lw" worktree add -q "$lw/.claude/worktrees/phase-1" phase-1
mkdir -p "$lw/.claude/worktrees/phase-1/app/node_modules"; printf '{"packages":{}}' > "$lw/.claude/worktrees/phase-1/app/node_modules/.package-lock.json"
lwlog="$lw/.coord/log.md"
lwrun() { (cd "$lw" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$lw/bin:$PATH" GIAC_OUT="$lw/engine" N62_LOCK_POLL=1 timeout -k 10 300 "$script" ron "lock task" --checks "$@" 2>&1); }
lwhold() {  # <resource> <owner> <seconds>: a fake holder (no pid: never broken) takes the lock now and releases it after <seconds>
  (cd "$lw" && unset N62_LOCK_PID && tools/devlock.sh acquire "$1" "$2" 0 >/dev/null 2>&1) || fail "A301: the fake holder could not take $1"
  (sleep "$3"; cd "$lw" && tools/devlock.sh release "$1" "$2" >/dev/null 2>&1) & lw_holder=$!
}
lwfree() { kill "$lw_holder" 2>/dev/null; wait "$lw_holder" 2>/dev/null; (cd "$lw" && tools/devlock.sh release "$1" "$2" >/dev/null 2>&1); }  # <res> <owner>: now
lwsee() { local i; for i in $(seq 1 150); do grep -qE "$1" "$lwlog" 2>/dev/null && return 0; sleep 0.2; done; return 1; }  # <ERE>: within 30 s

# W1: the lock waits pass the work cap, the work does not: no cut, MERGED, and the tokens line holds the waits
lwhold host-cpu holder-w1 30
out="$(N62_WORK_CAP=20 LW_WORK=1 lwrun typecheck --id W1 --branch p1/w1)"; rc=$?; lwfree host-cpu holder-w1
[[ $rc -eq 0 ]] && grep -q '^RESULT #[0-9]* W1: MERGED' <<<"$out" || fail "A301: a run whose waits (not its work) pass the work cap of 20 s did not merge (rc $rc): $out"
w="$(sed -nE 's/.* W1: tokens .*; waits ([0-9]+) s$/\1/p' "$lwlog" | tail -n1)"
[[ "${w:-0}" -gt 20 ]] || fail "A301: W1's tokens line does not end in its lock waits (over 20 s): $(grep ' W1: ' "$lwlog" | tail -n 4)"
grep -q 'W1: NOT MERGED (work cap' "$lwlog" && fail "A301: W1 was cut by the work cap although its waits made the time"

# W2: the work passes the cap: the run ends itself with a RESULT line naming the cap; the branch and the worktree are kept
t0=$SECONDS; out="$(N62_WORK_CAP=8 LW_WORK=60 lwrun typecheck --id W2 --branch p1/w2)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^RESULT #[0-9]+ W2: NOT MERGED \(work cap 8 s: [0-9]+ s of work, [0-9]+ s of lock waits; branch p1/w2, worktree .* kept' <<<"$out" \
  || fail "A301: a run whose work passes the cap does not end with 'NOT MERGED (work cap 8 s: ...)' (rc $rc): $out"
(( SECONDS - t0 < 45 )) || fail "A301: the run past its work cap was not cut: it took $((SECONDS - t0)) s (the worker works 60 s)"
[[ -e "$lw/started-p1-w2" ]] || fail "A301: W2's worker never started"
git -C "$lw" show-ref --verify --quiet refs/heads/p1/w2 && git -C "$lw" worktree list | grep -qE 'pl-[0-9]+-w2 ' || fail "A301: the run cut by the work cap did not keep its branch and worktree: $(git -C "$lw" worktree list)"
grep -qE 'W2: NOT MERGED \(work cap 8 s: ' "$lwlog" || fail "A301: the work cap's end is not logged: $(grep ' W2: ' "$lwlog" | tail -n 3)"
[[ ! -d "$lw/.coord/locks/host-cpu" && ! -d "$lw/.coord/locks/integ" && ! -d "$lw/.coord/locks/branch-p1-w2" ]] || fail "A301: a lock is left after the work cap: $(ls "$lw/.coord/locks")"

# W3: host-cpu busy in the queue: integ is released while the run waits; a second run takes integ and merges meanwhile; the first then
# takes integ again, merges phase-1 again and merges, its checks under both locks
lwhold host-cpu holder-w3 120
LW_WORK=0 lwrun typecheck --id Q6 --branch p1/q6 > "$tmp/q6.out" & q6=$!
lwsee 'Q6: host-cpu busy \(holder-w3\): integ released while the run waits for it' || fail "A301: Q6 did not release integ when host-cpu was busy: $(grep ' Q6: ' "$lwlog" | tail -n 4)"
out="$(N62_INTEG_WAIT=40 LW_WORK=0 lwrun none --id Q7 --branch p1/q7)"
grep -q '^RESULT #[0-9]* Q7: MERGED' <<<"$out" || fail "A301: a second run could not merge while the first waited for host-cpu (hold and wait): $out"
lwfree host-cpu holder-w3; wait "$q6"
grep -q '^RESULT #[0-9]* Q6: MERGED' "$tmp/q6.out" || fail "A301: the run that released integ did not merge: $(cat "$tmp/q6.out")"
q6l="$(grep ' Q6: ' "$lwlog")"
sed -n '/integ released while the run waits/,$p' <<<"$q6l" | sed -n '/integ taken again with host-cpu; the queue.s entry again/,$p' | grep -q 'merging phase-1 into p1/q6' \
  || fail "A301: after the wait Q6 did not take integ again and merge phase-1 (Q7's merge) again: $q6l"
grep -qE '^p1/q6 integ=pipeline-[0-9]+ host-cpu=pipeline-[0-9]+$' "$lw/checks" || fail "A301: Q6's checks did not run under integ and host-cpu: $(cat "$lw/checks")"
q7c="$(git -C "$lw" log -1 --format=%H --grep='Q7' phase-1)"; q6c="$(git -C "$lw" log -1 --format=%H --grep='Q6' phase-1)"
[[ -n "$q7c" && -n "$q6c" ]] && git -C "$lw" merge-base --is-ancestor "$q7c" "$q6c" || fail "A301: Q7 did not merge before Q6"

# W5: as W3, but Q10's merge conflicts with Q9's branch: Q9's resolve round runs under integ alone (host-cpu dropped before the merge of
# phase-1, taken again for the checks), so no other lane's check waits for host-cpu through a resolve round
lwhold host-cpu holder-w5 120
LW_SHARED=shared.txt LW_WORK=0 lwrun typecheck --id Q9 --branch p1/q9 > "$tmp/q9.out" & q9=$!
lwsee 'Q9: host-cpu busy \(holder-w5\): integ released while the run waits for it' || fail "A301: Q9 did not release integ when host-cpu was busy: $(grep ' Q9: ' "$lwlog" | tail -n 4)"
out="$(N62_INTEG_WAIT=40 LW_SHARED=shared.txt LW_WORK=0 lwrun none --id Q10 --branch p1/q10)"
grep -q '^RESULT #[0-9]* Q10: MERGED' <<<"$out" || fail "A301: W5: Q10 could not merge while Q9 waited for host-cpu: $out"
lwfree host-cpu holder-w5; wait "$q9"
grep -q '^RESULT #[0-9]* Q9: MERGED' "$tmp/q9.out" && grep -q 'Q9: conflicts with phase-1 resolved by ron' "$lwlog" || fail "A301: W5: Q9 did not resolve its conflict with Q10 and merge: $(cat "$tmp/q9.out"; grep ' Q9: ' "$lwlog" | tail -n 6)"
[[ "$(cat "$lw/resolves" 2>/dev/null)" == "p1-q9 host-cpu=free" ]] || fail "A301: W5: Q9's resolve round ran while the run held host-cpu: $(cat "$lw/resolves" 2>&1)"
grep -qE '^p1/q9 integ=pipeline-[0-9]+ host-cpu=pipeline-[0-9]+$' "$lw/checks" || fail "A301: W5: Q9's checks did not run under integ and host-cpu again: $(cat "$lw/checks")"

# W4: no deadlock with a holder of integ that waits for host-cpu against the rule: Q8 gets host-cpu first, finds integ held by it, waits
# for integ N62_PAIR_WAIT (A311), then drops host-cpu and waits for integ; the device step gets host-cpu and ends; Q8 then merges. Both finish.
lwhold host-cpu holder-w4 120
N62_PAIR_WAIT=5 LW_WORK=0 lwrun typecheck --id Q8 --branch p1/q8 > "$tmp/q8.out" & q8=$!  # 5 s with host-cpu for integ, then without it (A311)
lwsee 'Q8: host-cpu busy \(holder-w4\)' || fail "A301: Q8 did not wait for host-cpu without integ"
(cd "$lw" && unset N62_LOCK_PID && export N62_LOCK_POLL=1 && tools/devlock.sh acquire integ device-9 60 >/dev/null 2>&1 && echo integ >> "$lw/device" \
  && tools/devlock.sh acquire host-cpu device-9 60 >/dev/null 2>&1 && echo host-cpu >> "$lw/device" && sleep 1 \
  && tools/devlock.sh release host-cpu device-9 >/dev/null && tools/devlock.sh release integ device-9 >/dev/null && echo done >> "$lw/device") & dv=$!
for _ in $(seq 1 100); do grep -q integ "$lw/device" 2>/dev/null && break; sleep 0.2; done
lwfree host-cpu holder-w4; wait "$dv"; wait "$q8"
[[ "$(paste -sd' ' "$lw/device" 2>/dev/null)" == "integ host-cpu done" ]] || fail "A301: the device step holding integ did not get host-cpu (deadlock): $(cat "$lw/device" 2>&1)"
grep -q '^RESULT #[0-9]* Q8: MERGED' "$tmp/q8.out" || fail "A301: Q8 did not merge after the device step: $(cat "$tmp/q8.out")"
grep -q 'Q8: integ taken again (host-cpu dropped while integ was busy)' "$lwlog" || fail "A301: Q8 did not drop host-cpu while integ was busy: $(grep ' Q8: ' "$lwlog" | tail -n 6)"
grep -qF 'nobody waits for host-cpu while holding integ' "$here/../tools/README.md" || fail "A301: the lock rule (no hold and wait in the queue) is not written down"
# work_cap_stop ignores USR1: an alarm that fires between it and the alarm's end (before the merge, in cleanup) must not end the run
out="$(bash -c 'source "$1"; lock_waits_total=0; work_cap_start 3600 "echo cut; exit 9"; work_cap_stop; kill -USR1 $$; sleep 0.3; echo alive' _ "$here/pipeline-lockwaits.sh" 2>&1)"; rc=$?
[[ $rc -eq 0 && "$out" == alive ]] || fail "A301: a USR1 after work_cap_stop ended the run (rc $rc): $out"

# A320 (F639): between audit APPROVED and the end of that round's checks the work cap does not cut; the round ends as its checks decide.
# The checks here are `pwa` (a long one: the audit runs beside it), LW_CHECK seconds; the audit says APPROVED after LW_AUDIT seconds.
# V1: the checks pass after the cap: merged, with one log line that names the cap and the hard ceiling
out="$(N62_WORK_CAP=15 LW_CHECK=22 lwrun pwa --id V1 --branch p1/v1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^RESULT #[0-9]* V1: MERGED' <<<"$out" || fail "A320: an approved run whose checks pass the work cap did not merge (rc $rc): $out"
grep -qE 'V1: work cap 15 s passed after audit APPROVED \(round 0\): the round.s checks finish; hard ceiling 7215 s' "$lwlog" || fail "A320: V1 does not log the cap and its ceiling: $(grep ' V1: ' "$lwlog" | tail -n 5)"
# V2: the checks fail after the cap: a normal end of the round, and the cap then stops the run before its fix round
out="$(N62_WORK_CAP=15 LW_CHECK=22 LW_CHECK_RC=1 lwrun pwa --id V2 --branch p1/v2)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^RESULT #[0-9]+ V2: NOT MERGED \(work cap 15 s: ' <<<"$out" || fail "A320: an approved round with a failed check is not stopped by the cap before its fix round (rc $rc): $out"
grep -q 'V2: checks failed (round 0)' "$lwlog" && ! grep -q 'V2: fix round' "$lwlog" || fail "A320: V2's checks did not end as their own failure before the cap, or a fix round ran: $(grep ' V2: ' "$lwlog" | tail -n 6)"
# V3: the audit has not answered when the cap passes: cut as before
t0=$SECONDS; out="$(N62_WORK_CAP=15 LW_AUDIT=60 LW_CHECK=60 lwrun pwa --id V3 --branch p1/v3)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^RESULT #[0-9]+ V3: NOT MERGED \(work cap 15 s: ' <<<"$out" || fail "A320: a run not yet approved is not cut at the cap (rc $rc): $out"
(( SECONDS - t0 < 50 )) && ! grep -q 'V3: work cap 15 s passed after audit APPROVED' "$lwlog" || fail "A320: V3 was not cut at the cap ($((SECONDS - t0)) s): $(grep ' V3: ' "$lwlog" | tail -n 4)"
# V4: the hard ceiling (the cap plus N62_WORK_CAP_GRACE) cuts an approved round whose checks do not end
t0=$SECONDS; out="$(N62_WORK_CAP=15 N62_WORK_CAP_GRACE=8 LW_CHECK=90 lwrun pwa --id V4 --branch p1/v4)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^RESULT #[0-9]+ V4: NOT MERGED \(work cap 23 s, the hard ceiling over 15 s: ' <<<"$out" || fail "A320: the hard ceiling does not cut an approved round (rc $rc): $out"
(( SECONDS - t0 < 70 )) || fail "A320: V4 was not cut at the ceiling: $((SECONDS - t0)) s"
[[ ! -d "$lw/.coord/locks/host-cpu" && ! -d "$lw/.coord/locks/integ" ]] || fail "A320: a lock is left: $(ls "$lw/.coord/locks")"
# a plain wait of own_sh (a timing rerun, a short check) is not cut short by a trap that returns: the child ends with its own code
out="$(bash -c 'source "$1"; trap "trap_returned=1" USR1; (sleep 1; kill -USR1 $$) & own_sh "sleep 3; exit 7"; echo "rc=$?"' _ "$here/pipeline-lib.sh" 2>&1)"
[[ "$out" == rc=7 ]] || fail "A320: a returning USR1 trap cut own_sh's wait short: $out"

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A311: a worker's host-cpu dies with the worker (H1; agent_start and the other claude calls give the agent its own N62_LOCK_PID), a run
# never waits for a lock that records its own pid (H2; own_leftover_drop), and runs that wake together wanting integ and host-cpu do not
# trade the two in a loop (H3, H4; pair_wait). Sourced at the end of scripts/pipeline.test.sh, never run alone: it uses its fail, tmp,
# here, script, gc and JOUT. A sandbox as A301's: the real devlock, stub agents and npm.
lh="$tmp/lh"; mkdir -p "$lh/bin" "$lh/tools" "$lh/docs/shifts" "$lh/app"; git init -q -b main "$lh"
cp "$here/../tools/devlock.sh" "$lh/tools/"; : > "$lh/docs/shifts/brief.md"; echo node_modules/ > "$lh/.gitignore"
printf '{"packages":{"":{}}}\n' > "$lh/app/package-lock.json"
cat > "$lh/bin/npm" <<STUB
#!/bin/sh
case "\$*" in
  *typecheck*) echo "\$(git rev-parse --abbrev-ref HEAD) integ=\$(cat "$lh/.coord/locks/integ/owner" 2>/dev/null || echo free) host-cpu=\$(cat "$lh/.coord/locks/host-cpu/owner" 2>/dev/null || echo free)" >> "$lh/checks";;
esac
exit 0
STUB
# the worker: LH_TAKE takes host-cpu as a worker does (devlock acquire under its name, the environment it was started with) and never
# releases it; LH_LEFT leaves host-cpu held under its name with the run's own pid, as a worker started by an older pipeline did
cat > "$lh/bin/claude" <<STUB
#!/bin/sh
. "\$JOUT"
br=\$(git rev-parse --abbrev-ref HEAD 2>/dev/null | tr / -)
case "\$*" in
  *"--agent sofia"*) jout "\$*" APPROVED;;
  *) if [ -n "\${LH_TAKE:-}" ]; then
       "$lh/tools/devlock.sh" acquire host-cpu "\$LH_TAKE" 0 >/dev/null 2>&1 && cp "$lh/.coord/locks/host-cpu/pid" "$lh/worker-lock-pid"
     fi
     if [ -n "\${LH_LEFT:-}" ]; then
       run=\$(cat "$lh/.tasks/"*"-\$LH_LEFT_RUN/pid")
       N62_LOCK_PID=\$run "$lh/tools/devlock.sh" acquire host-cpu "\$LH_LEFT" 0 >/dev/null 2>&1
     fi
     echo w > "\$br.txt"; git add -A; git -c user.name=t -c user.email=t@t commit -qm "work \$br"; jout "\$*" done;;
esac
STUB
chmod +x "$lh/bin/"*; git -C "$lh" add -A; gc "$lh" init; git -C "$lh" branch phase-1
git -C "$lh" worktree add -q "$lh/.claude/worktrees/phase-1" phase-1
mkdir -p "$lh/.claude/worktrees/phase-1/app/node_modules"; printf '{"packages":{}}' > "$lh/.claude/worktrees/phase-1/app/node_modules/.package-lock.json"
lhlog="$lh/.coord/log.md"
lhrun() { (cd "$lh" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$lh/bin:$PATH" GIAC_OUT="$lh/engine" N62_LOCK_POLL=1 timeout -k 10 240 "$script" ron "lock task" --checks typecheck "$@" 2>&1); }
lhlock() { (cd "$lh" && unset N62_LOCK_PID N62_COORD && tools/devlock.sh "$@" >/dev/null 2>&1); }
lhown() { cat "$lh/.coord/locks/$1/owner" 2>/dev/null || echo free; }
lhsee() { local i; for i in $(seq 1 150); do grep -qE "$1" "$lhlog" 2>/dev/null && return 0; sleep 0.2; done; return 1; }  # <ERE>: within 30 s

# H1: the worker takes host-cpu as ron and ends without a release: the run's own wait takes the lock at once (before: it waited for
# itself, the lock holding the run's live pid, for N62_CPU_WAIT; 25 s here, 7200 s in a lane)
t0=$SECONDS; out="$(N62_CPU_WAIT=25 LH_TAKE=ron lhrun --id H1 --branch p1/h1)"; rc=$?; dt=$((SECONDS - t0))
[[ -s "$lh/worker-lock-pid" ]] || fail "A311: H1: the stub worker did not take host-cpu"
[[ $rc -eq 0 ]] && grep -q '^RESULT #[0-9]* H1: MERGED' <<<"$out" || fail "A311: H1: a run whose worker left host-cpu held did not merge (rc $rc, $dt s): $out; $(grep ' H1: ' "$lhlog" | tail -n 4)"
grep -qE 'H1: (waiting for host-cpu|host-cpu busy)' "$lhlog" && fail "A311: H1: the run waited for the host-cpu its dead worker left: $(grep ' H1: ' "$lhlog" | tail -n 6)"
[[ "$(lhown host-cpu)" == free ]] || fail "A311: H1: host-cpu is still held after the run: $(lhown host-cpu)"
grep -qE '^p1/h1 integ=pipeline-[0-9]+ host-cpu=pipeline-[0-9]+$' "$lh/checks" || fail "A311: H1: the checks did not run under the run's own locks: $(cat "$lh/checks" 2>&1)"
lhlock break host-cpu
# every claude the pipeline starts gets the pid of its own session, not the run's
for f in "$here/pipeline-jobs.sh" "$here/pipeline-rounds.sh" "$here/pipeline-books.sh"; do
  n_calls="$(grep -E "(own_sh|own_bg) '.*claude" "$f" | wc -l)"
  n_own="$(grep -E "(own_sh|own_bg) 'export N62_LOCK_PID=\\\$\\\$; .*claude" "$f" | wc -l)"
  [[ "$n_calls" -gt 0 && "$n_calls" -eq "$n_own" ]] || fail "A311: ${f##*/}: $n_own of $n_calls claude calls give the agent its own N62_LOCK_PID"
done

# H2: host-cpu held under a name the run started, with the run's own pid, and no process of it lives: the run takes it over and says so
t0=$SECONDS; out="$(N62_CPU_WAIT=25 LH_LEFT=ron LH_LEFT_RUN=h2 lhrun --id H2 --branch p1/h2)"; rc=$?; dt=$((SECONDS - t0))
[[ $rc -eq 0 ]] && grep -q '^RESULT #[0-9]* H2: MERGED' <<<"$out" || fail "A311: H2: a run that found host-cpu held with its own pid did not merge (rc $rc, $dt s): $out; $(grep ' H2: ' "$lhlog" | tail -n 4)"
[[ "$(grep -cE "H2: host-cpu was held by ron with this run's own pid and no process of it lives: taken over" "$lhlog")" -eq 1 ]] || fail "A311: H2: the takeover is not logged once: $(grep ' H2: ' "$lhlog" | tail -n 6)"
grep -q 'H2: waiting for host-cpu' "$lhlog" && fail "A311: H2: the run waited for a lock that records its own pid"
[[ "$(lhown host-cpu)" == free ]] || fail "A311: H2: host-cpu is still held after the run: $(lhown host-cpu)"
lhlock break host-cpu

# H2b: not a leftover: the same pid while a child session of the run lives, another run's pid, or the job's own tracked hold
out="$(cd "$lh" && bash -c '
  set -u; coord="$PWD/.coord"; source "$1/pipeline-lib.sh"; source "$1/pipeline-lockwaits.sh"; integ_held=0; log() { echo "log: $*"; }
  own_bg "sleep 30"; kid=$own_bg_pid; sleep 0.5
  N62_LOCK_PID=$$ tools/devlock.sh acquire host-cpu kid 0 >/dev/null; own_leftover_drop host-cpu t:; echo "child alive: $(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo free)"
  N62_KILL_GRACE=2 owned_kill
  host_cpu_held=1; own_leftover_drop host-cpu t:; echo "own hold: $(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo free)"; host_cpu_held=0
  echo $PPID > "$coord/locks/host-cpu/pid"; own_leftover_drop host-cpu t:; echo "other pid: $(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo free)"
  echo $$ > "$coord/locks/host-cpu/pid"; own_leftover_drop host-cpu t:; echo "leftover: $(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo free)"
  rm -rf "$coord/locks/host-cpu"
' _ "$here" 2>&1)"
for want in 'child alive: kid' 'own hold: kid' 'other pid: kid' 'leftover: free'; do
  grep -qx "$want" <<<"$out" || fail "A311: H2b: own_leftover_drop, expected '$want': $out"
done

# H3: a run that gets host-cpu while integ is held keeps host-cpu and waits for integ in its queue's order (integ's holder only ever
# tries host-cpu and lets go); it does not drop host-cpu to wait, which is what fed the loop
lhlock acquire host-cpu holder-h3 0 || fail "A311: H3: the fake holder could not take host-cpu"
N62_PAIR_WAIT=90 lhrun --id H3 --branch p1/h3 > "$tmp/h3.out" & h3=$!
lhsee 'H3: host-cpu busy \(holder-h3\): integ released while the run waits for it' || fail "A311: H3: the run did not release integ to wait for host-cpu: $(grep ' H3: ' "$lhlog" | tail -n 4)"
[[ "$(lhown integ)" == free ]] || fail "A311: H3: the run holds integ while it waits for host-cpu: $(lhown integ)"
lhlock acquire integ holder-i3 0 || fail "A311: H3: integ could not be taken while the run waited for host-cpu"
lhlock release host-cpu holder-h3
for _ in $(seq 1 100); do [[ "$(lhown host-cpu)" == pipeline-* ]] && break; sleep 0.2; done
sleep 5
[[ "$(lhown host-cpu)" == pipeline-* ]] || fail "A311: H3: the run dropped host-cpu while integ was briefly held: host-cpu $(lhown host-cpu)"
lhlock release integ holder-i3; wait "$h3"
grep -q '^RESULT #[0-9]* H3: MERGED' "$tmp/h3.out" || fail "A311: H3: the run did not merge: $(cat "$tmp/h3.out")"
grep -q 'H3: integ taken again (host-cpu dropped while integ was busy)' "$lhlog" && fail "A311: H3: the run dropped host-cpu to wait for integ"
grep -q "H3: integ taken again with host-cpu; the queue's entry again" "$lhlog" || fail "A311: H3: the run did not log taking integ with host-cpu: $(grep ' H3: ' "$lhlog" | tail -n 6)"

# H3b: integ held past N62_PAIR_WAIT: host-cpu is let go (another job's checks can run), and the wait is one pair of lines however long
lhlock acquire host-cpu holder-h5 0 || fail "A311: H3b: the fake holder could not take host-cpu"
N62_PAIR_WAIT=3 lhrun --id H5 --branch p1/h5 > "$tmp/h5.out" & h5=$!
lhsee 'H5: host-cpu busy \(holder-h5\): integ released while the run waits for it' || fail "A311: H3b: the run did not wait for host-cpu"
lhlock acquire integ holder-i5 0 || fail "A311: H3b: integ could not be taken"
lhlock release host-cpu holder-h5
for _ in $(seq 1 100); do [[ "$(lhown host-cpu)" == pipeline-* ]] && break; sleep 0.2; done
for _ in $(seq 1 100); do [[ "$(lhown host-cpu)" == free ]] && break; sleep 0.2; done
[[ "$(lhown host-cpu)" == free ]] || fail "A311: H3b: host-cpu is still held $(lhown host-cpu) after integ was busy past N62_PAIR_WAIT"
lhlock release integ holder-i5; wait "$h5"
grep -q '^RESULT #[0-9]* H5: MERGED' "$tmp/h5.out" || fail "A311: H3b: the run did not merge: $(cat "$tmp/h5.out")"

# H4: three runs wake together wanting integ and host-cpu (one waits for host-cpu, two for integ: the state of 2026-12-15 11:36). Each
# merges, and no run logs the released / taken again pair more than 3 times (before: they traded the two locks every few seconds).
# The loop needs two runs that each hold one lock while they try the other: here a run's try is made after 4 s and a failed one is
# reported after another 4 s, so two runs that woke together always do
mv "$lh/tools/devlock.sh" "$lh/tools/devlock-real.sh"
cat > "$lh/tools/devlock.sh" <<STUB
#!/usr/bin/env bash
if [[ "\$1" == acquire && "\${4:-0}" == 0 && ( "\$2" == integ || "\$2" == host-cpu ) && "\$3" == pipeline-* ]]; then
  sleep 4; "$lh/tools/devlock-real.sh" "\$@" && exit 0; sleep 4; exit 1
fi
exec "$lh/tools/devlock-real.sh" "\$@"
STUB
chmod +x "$lh/tools/devlock.sh"
lhlock acquire host-cpu holder-h4 0 || fail "A311: H4: the fake holder could not take host-cpu"
lhrun --id H4b --branch p1/h4b > "$tmp/h4b.out" & h4b=$!
lhsee 'H4b: host-cpu busy \(holder-h4\): integ released while the run waits for it' || fail "A311: H4: the first run did not wait for host-cpu"
lhlock acquire integ holder-i4 0 || fail "A311: H4: integ could not be taken"
lhrun --id H4a --branch p1/h4a > "$tmp/h4a.out" & h4a=$!
lhrun --id H4c --branch p1/h4c > "$tmp/h4c.out" & h4c=$!
lhsee 'H4a: waiting for integ \(holder-i4\)' && lhsee 'H4c: waiting for integ \(holder-i4\)' || fail "A311: H4: the two other runs did not queue for integ: $(tail -n 8 "$lhlog")"
sleep 3; t0=$SECONDS
lhlock release integ holder-i4; lhlock release host-cpu holder-h4
h4max=0; h4who=""
while kill -0 "$h4a" 2>/dev/null || kill -0 "$h4b" 2>/dev/null || kill -0 "$h4c" 2>/dev/null; do
  for r in H4a H4b H4c; do
    k="$(grep -E " $r: (host-cpu busy .*integ released while|integ taken again)" "$lhlog" | grep -c 'integ released while')"
    (( k <= h4max )) || { h4max=$k; h4who=$r; }
  done
  if (( h4max > 3 || SECONDS - t0 > 220 )); then kill -TERM "$h4a" "$h4b" "$h4c" 2>/dev/null; pkill -TERM -P "$h4a" 2>/dev/null; pkill -TERM -P "$h4b" 2>/dev/null; pkill -TERM -P "$h4c" 2>/dev/null; break; fi
  sleep 1
done
wait "$h4a" "$h4b" "$h4c" 2>/dev/null
for r in H4a H4b H4c; do
  f="$tmp/$(tr 'H' 'h' <<<"$r").out"
  grep -q "^RESULT #[0-9]* $r: MERGED" "$f" || fail "A311: H4: $r did not merge within 220 s ($(grep -c " $r: .*\(integ released while\|integ taken again\)" "$lhlog") lines of the lock trade): $(tail -n 2 "$f")"
  for what in 'integ released while the run waits' 'integ taken again'; do
    k="$(grep -E " $r: " "$lhlog" | grep -c "$what")"
    [[ "$k" -le 3 ]] || fail "A311: H4: $r logged '$what' $k times (at most 3)"
  done
done
echo "A311 H4: three runs, $((SECONDS - t0)) s, at most $h4max waits for host-cpu in one run${h4who:+ ($h4who)}"
mv -f "$lh/tools/devlock-real.sh" "$lh/tools/devlock.sh"
lhlock break host-cpu; lhlock break integ

# the guards that stay: a slice hands host-cpu to a live waiter and waiters keep their arrival order (tools/devlock.test.sh, unchanged)
grep -q 'slice: waiters did not follow in arrival order' "$here/../tools/devlock.test.sh" || fail "A311: devlock.test.sh lost its arrival-order guard"
grep -qF 'N62_PAIR_WAIT' "$here/../tools/README.md" || fail "A311: the lock rule (host-cpu first, integ waited for at most N62_PAIR_WAIT) is not written down"

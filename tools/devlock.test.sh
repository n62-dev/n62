#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for tools/devlock.sh (decisions M4-9): a lock taken in a git worktree is the one the main checkout sees.
# Builds a throwaway repo with a worktree in a temp dir; touches nothing else. Run: tools/devlock.test.sh
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/devlock.sh"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
unset N62_COORD N62_LOCK_PID  # a caller's pid (the pipeline exports its own) would be recorded by every acquire
fail() { echo "FAIL: $*" >&2; exit 1; }

mkdir -p "$T/main/tools"
cp "$SRC" "$T/main/tools/devlock.sh"
git -C "$T/main" init -q -b master
git -C "$T/main" add tools/devlock.sh
git -C "$T/main" -c user.name=t -c user.email=t@example.org commit -q -m init
git -C "$T/main" worktree add -q "$T/wt" -b side

# 1. acquire in the worktree, see it held from the main checkout
"$T/wt/tools/devlock.sh" acquire host-cpu test-wt >/dev/null
[[ -d "$T/main/.coord/locks/host-cpu" ]] || fail "lock not in the main checkout's .coord"
[[ ! -e "$T/wt/.coord" ]] || fail "worktree got a private .coord"
"$T/main/tools/devlock.sh" status | grep -q 'host-cpu: test-wt' || fail "main checkout does not see the worktree's lock"

# 2. the main checkout cannot take it; the owner mismatch cannot release it
if "$T/main/tools/devlock.sh" acquire host-cpu other 0 2>/dev/null; then fail "second acquire succeeded"; fi
if "$T/main/tools/devlock.sh" release host-cpu other 2>/dev/null; then fail "wrong owner released"; fi

# 3. release from the main checkout by the right owner
"$T/main/tools/devlock.sh" release host-cpu test-wt >/dev/null
"$T/wt/tools/devlock.sh" status | grep -q 'no locks held' || fail "lock still held after release"

# 4. N62_COORD still overrides
N62_COORD="$T/private" "$T/wt/tools/devlock.sh" acquire x me >/dev/null
[[ -d "$T/private/locks/x" ]] || fail "N62_COORD ignored"
"$T/main/tools/devlock.sh" status | grep -q 'no locks held' || fail "override leaked into the shared locks"

# 5. A35: a lock records pid and host; status shows the pid; a lock whose pid is gone is broken by the next acquire
export N62_COORD="$T/c5"
sleep 300 & live=$!
N62_LOCK_PID=$$ "$T/main/tools/devlock.sh" acquire r1 me >/dev/null
[[ -f "$T/c5/locks/r1/pid" ]] || fail "acquire writes no pid"
"$T/main/tools/devlock.sh" status | grep -q "pid $(cat "$T/c5/locks/r1/pid")" || fail "status does not show the pid"
"$T/main/tools/devlock.sh" release r1 me >/dev/null
mkdir -p "$T/c5/locks/r2"; echo ghost > "$T/c5/locks/r2/owner"; echo "$live" > "$T/c5/locks/r2/pid"; hostname > "$T/c5/locks/r2/host"
if "$T/main/tools/devlock.sh" acquire r2 new 0 2>/dev/null; then fail "a lock with a live pid was broken"; fi
kill "$live"; wait "$live" 2>/dev/null || true
out="$("$T/main/tools/devlock.sh" acquire r2 new 0 2>&1)" || fail "a lock with a dead pid was not broken: $out"
grep -q "broke stale lock r2 (pid $live gone)" <<<"$out" || fail "no stale-lock line: $out"
mkdir -p "$T/c5/locks/r3"; echo old > "$T/c5/locks/r3/owner"
if "$T/main/tools/devlock.sh" acquire r3 new 0 2>/dev/null; then fail "a lock without a pid was broken"; fi
mkdir -p "$T/c5/locks/r4"; echo far > "$T/c5/locks/r4/owner"; echo 999999 > "$T/c5/locks/r4/pid"; echo otherhost > "$T/c5/locks/r4/host"
if "$T/main/tools/devlock.sh" acquire r4 new 0 2>/dev/null; then fail "a lock of another host was broken"; fi
# a caller that does not opt in (an agent's short-lived shell) records no pid and is never broken
bash -c '"$1" acquire r5 agent >/dev/null' _ "$T/main/tools/devlock.sh"
[[ ! -e "$T/c5/locks/r5/pid" ]] || fail "a caller without N62_LOCK_PID got a pid recorded"
if "$T/main/tools/devlock.sh" acquire r5 pipeline 0 2>/dev/null; then fail "a lock held by a short-lived shell was broken"; fi
# two waiters on the same dead pid: exactly one breaks it, the other waits (no deleted live lock), no .stale leftovers
mkdir -p "$T/c5/locks/r6"; echo dead > "$T/c5/locks/r6/owner"; echo "$live" > "$T/c5/locks/r6/pid"; hostname > "$T/c5/locks/r6/host"
for i in 1 2 3 4 5 6; do ( N62_LOCK_PID=$$ "$T/main/tools/devlock.sh" acquire r6 "w$i" 0 >"$T/w$i.out" 2>&1 && echo ok >> "$T/winners" ) & done; wait $(jobs -p | grep -v "^$live$") 2>/dev/null || true
[[ "$(wc -l < "$T/winners")" == 1 ]] || fail "$(wc -l < "$T/winners") waiters hold the same lock"
ls -A "$T/c5/locks" | grep -q '^\.stale-\|^\.breaking-' && fail "stale or guard directories left behind"
# A64 (vg-6): a lock records its holder's start time and the boot id; a live pid of another process (reused after a crash or a
# reboot) does not keep the lock; a live holder whose start time and boot id match does
sleep 300 & live2=$!
st2="$(s=$(cat "/proc/$live2/stat"); awk '{print $20}' <<<"${s##*) }")"; boot="$(cat /proc/sys/kernel/random/boot_id)"
N62_LOCK_PID=$live2 "$T/main/tools/devlock.sh" acquire r7 me >/dev/null
[[ "$(cat "$T/c5/locks/r7/start" 2>/dev/null)" == "$st2" ]] || fail "acquire records no start time (or a wrong one): $(cat "$T/c5/locks/r7/start" 2>/dev/null), want $st2"
[[ "$(cat "$T/c5/locks/r7/boot" 2>/dev/null)" == "$boot" ]] || fail "acquire records no boot id"
if "$T/main/tools/devlock.sh" acquire r7 new 0 2>/dev/null; then fail "a live holder with its own start time and boot id was broken"; fi
"$T/main/tools/devlock.sh" status | grep -q "r7: me .*pid $live2" || fail "status lost the live holder"
echo 1 > "$T/c5/locks/r7/start"   # the pid now belongs to another process than the one that took the lock
out="$("$T/main/tools/devlock.sh" acquire r7 new 0 2>&1)" || fail "a lock whose pid is alive but whose start time differs was not broken: $out"
grep -q "broke stale lock r7 (pid $live2 reused: start time differs)" <<<"$out" || fail "no reused-pid line: $out"
"$T/main/tools/devlock.sh" release r7 new >/dev/null
mkdir -p "$T/c5/locks/r8"; echo old-boot > "$T/c5/locks/r8/owner"; echo "$live2" > "$T/c5/locks/r8/pid"; hostname > "$T/c5/locks/r8/host"
echo "$st2" > "$T/c5/locks/r8/start"; echo 00000000-0000-0000-0000-000000000000 > "$T/c5/locks/r8/boot"
out="$("$T/main/tools/devlock.sh" acquire r8 new 0 2>&1)" || fail "a lock of an earlier boot with a live pid was not broken: $out"
grep -q "broke stale lock r8 (pid $live2 of an earlier boot)" <<<"$out" || fail "no earlier-boot line: $out"
"$T/main/tools/devlock.sh" release r8 new >/dev/null
# a lock of another host is never judged here, whatever its start time or boot id
mkdir -p "$T/c5/locks/r9"; echo far > "$T/c5/locks/r9/owner"; echo "$live2" > "$T/c5/locks/r9/pid"; echo otherhost > "$T/c5/locks/r9/host"
echo 1 > "$T/c5/locks/r9/start"; echo 00000000-0000-0000-0000-000000000000 > "$T/c5/locks/r9/boot"
if "$T/main/tools/devlock.sh" acquire r9 new 0 2>/dev/null; then fail "a lock of another host was broken by its start time or boot id"; fi
kill "$live2"; wait "$live2" 2>/dev/null || true
unset N62_COORD

# 6. A58: a pipeline wait for host-cpu that passes the note time logs one line with the holder and how long it has held the lock
LIB="$(cd "$(dirname "$SRC")/.." && pwd)/scripts/pipeline-lib.sh"
export N62_COORD="$T/c6"; mkdir -p "$T/c6/locks/host-cpu"
echo annabell-a53 > "$T/c6/locks/host-cpu/owner"; date -Iseconds -d '-700 seconds' > "$T/c6/locks/host-cpu/since"
(
  cd "$T/main"; coord="$T/c6"; log() { echo "$*" >> "$T/c6.log"; }
  # shellcheck source=scripts/pipeline-lib.sh
  source "$LIB"
  N62_LOCK_NOTE=2 N62_CPU_WAIT=6 host_cpu_acquire me "pre:" && exit 3
  exit 0
) || fail "a busy host-cpu was taken in the pipeline wait test"
[[ "$(grep -c 'pre: host-cpu held by annabell-a53 for [0-9]* s' "$T/c6.log")" == 1 ]] || fail "the long host-cpu wait logs no single holder line: $(cat "$T/c6.log")"
n="$(sed -n 's/.*held by annabell-a53 for \([0-9]*\) s.*/\1/p' "$T/c6.log")"
[[ "$n" -ge 700 && "$n" -lt 760 ]] || fail "the holder line gives $n s, not about 700"
grep -q 'pre: waiting for host-cpu (annabell-a53)' "$T/c6.log" || fail "the first wait line is gone"
# a wait shorter than the note time logs no holder line
rm -f "$T/c6.log"
(
  cd "$T/main"; coord="$T/c6"; log() { echo "$*" >> "$T/c6.log"; }
  source "$LIB"
  N62_LOCK_NOTE=600 N62_CPU_WAIT=1 host_cpu_acquire me "pre:" && exit 3
  exit 0
) || fail "a busy host-cpu was taken (short wait)"
grep -q 'held by' "$T/c6.log" && fail "a short wait logs a holder line"
rm -rf "$T/c6/locks/host-cpu"

# 7. A58: slice <name> <cmd...> runs one piece of a measurement under host-cpu and releases it after
DL="$T/main/tools/devlock.sh"
out="$("$DL" slice me-a sh -c 'echo piece; "$1" status' _ "$DL" 2>&1)" || fail "slice: a plain command failed: $out"
grep -q '^piece$' <<<"$out" && grep -q 'host-cpu: me-a' <<<"$out" || fail "slice: the command did not run under host-cpu held by <name>: $out"
"$DL" status | grep -q 'no locks held' || fail "slice: the lock is still held after the command"
rc=0; "$DL" slice me-b sh -c 'exit 7' >/dev/null 2>&1 || rc=$?
[[ $rc -eq 7 ]] || fail "slice: the command's exit code is $rc, not 7"
"$DL" status | grep -q 'no locks held' || fail "slice: the lock is still held after a failing command"
# a piece over the limit is killed (exit 124), the lock is released, the reason is said
t0=$SECONDS; rc=0; out="$(N62_SLICE_MAX=2 "$DL" slice me-c sleep 30 2>&1)" || rc=$?
[[ $rc -eq 124 && $((SECONDS - t0)) -lt 15 ]] || fail "slice: a piece over the limit: exit $rc after $((SECONDS - t0)) s: $out"
grep -q 'ran over 2 s' <<<"$out" || fail "slice: no reason for the kill: $out"
"$DL" status | grep -q 'no locks held' || fail "slice: the lock is still held after a kill"
# a busy host-cpu: the slice waits N62_SLICE_WAIT, then exits 1 without running the command
"$DL" acquire host-cpu other >/dev/null
rc=0; out="$(N62_SLICE_WAIT=0 "$DL" slice me-d sh -c 'echo ran' 2>&1)" || rc=$?
[[ $rc -eq 1 ]] && ! grep -q '^ran$' <<<"$out" || fail "slice: a busy lock ran the command or exited $rc: $out"
"$DL" release host-cpu other >/dev/null
# a slice killed by TERM releases the lock too
N62_SLICE_MAX=60 "$DL" slice me-e sleep 30 >/dev/null 2>&1 & sp=$!
for _ in $(seq 1 50); do "$DL" status | grep -q 'host-cpu: me-e' && break; sleep 0.1; done
kill -TERM "$sp"; wait "$sp" 2>/dev/null || true
"$DL" status | grep -q 'no locks held' || fail "slice: a TERM left the lock held"
# A313: a TERM that lands inside the acquire, after the owner write, leaves no lock either, and the command never runs
rm -f "$T/ran"
N62_DEVLOCK_TEST_DELAY=3 N62_SLICE_MAX=60 "$DL" slice me-i touch "$T/ran" >/dev/null 2>&1 & sp=$!
for _ in $(seq 1 200); do [[ "$(cat "$N62_COORD/locks/host-cpu/owner" 2>/dev/null)" == me-i ]] && break; sleep 0.1; done
[[ "$(cat "$N62_COORD/locks/host-cpu/owner" 2>/dev/null)" == me-i ]] || fail "slice: the delayed acquire wrote no owner"
kill -TERM "$sp"; rc=0; wait "$sp" 2>/dev/null || rc=$?
"$DL" status | grep -q 'no locks held' || fail "slice: a TERM inside the acquire left the lock held"
[[ $rc -eq 143 ]] || fail "slice: a TERM inside the acquire: exit $rc, not 143"
[[ ! -e "$T/ran" ]] || fail "slice: the command ran after a TERM inside the acquire"
# a slice whose acquire times out releases nobody else's lock, not even one held under the same name
"$DL" acquire host-cpu me-j >/dev/null
rc=0; N62_SLICE_WAIT=0 "$DL" slice me-j true >/dev/null 2>&1 || rc=$?
[[ $rc -eq 1 ]] || fail "slice: a timed-out acquire exited $rc, not 1"
"$DL" status | grep -q 'host-cpu: me-j' || fail "slice: a timed-out acquire released another holder's lock"
"$DL" release host-cpu me-j >/dev/null
# a slice reads the caller's stdin (a background job would get /dev/null)
out="$(echo piped | "$DL" slice me-f cat 2>&1)" || fail "slice: cat failed: $out"
grep -q '^piped$' <<<"$out" || fail "slice: the command got no stdin: $out"
# a waiting acquire gets the lock between two consecutive slices (it polls every 5 s; a loop of slices must not take it back at once)
mkdir -p "$T/c7"; export N62_COORD="$T/c7"
"$DL" slice me-g sleep 2 >/dev/null 2>&1 & sg=$!
for _ in $(seq 1 50); do "$DL" status | grep -q 'host-cpu: me-g' && break; sleep 0.1; done
"$DL" acquire host-cpu waiter 30 > "$T/waiter.out" 2>&1 & wp=$!
wait "$sg"
rc=0; N62_SLICE_WAIT=0 "$DL" slice me-h true >/dev/null 2>&1 || rc=$?   # the second slice of the loop, at once
"$DL" status | grep -q 'host-cpu: waiter' || fail "slice: the waiter did not get host-cpu between two slices (second slice exit $rc): $(cat "$T/waiter.out")"
[[ $rc -eq 1 ]] || fail "slice: the second slice took host-cpu from the waiter (exit $rc)"
wait "$wp" 2>/dev/null || true
"$DL" release host-cpu waiter >/dev/null
ls -A "$T/c7/locks" | grep -q '^\.waiting' && fail "a waiter marker is left behind"
unset N62_COORD

# 8. A257: waiters take a lock in arrival order (the oldest live marker first)
export N62_COORD="$T/c8" N62_LOCK_POLL=1; mkdir -p "$T/c8"; L8="$T/c8/locks"
waiter() {  # <name> <wait s> [hold s]: acquires host-cpu, notes the order, holds, releases
  ( "$DL" acquire host-cpu "$1" "$2" >/dev/null 2>&1 && { echo "$1" >> "$T/order"; sleep "${3:-2}"; "$DL" release host-cpu "$1" >/dev/null; } ) &
}
"$DL" acquire host-cpu holder >/dev/null
: > "$T/order"
waiter w1 60; sleep 1; waiter w2 60; sleep 1; waiter w3 60
sleep 3.5   # the polls of an unordered acquire would now fall in the order w2, w3, w1
"$DL" release host-cpu holder >/dev/null
wait $(jobs -p) 2>/dev/null || true
[[ "$(tr '\n' ' ' < "$T/order")" == "w1 w2 w3 " ]] || fail "waiters did not take the lock in arrival order: $(tr '\n' ' ' < "$T/order")"
ls -A "$L8" | grep -q '^\.waiting\|^\.wtmp' && fail "a waiter marker is left behind after the queue emptied"
# a try without a wait never jumps a live waiter and writes no marker; a free lock with no waiter is taken
"$DL" acquire host-cpu holder >/dev/null
waiter q1 60 1; sleep 1.5
"$DL" release host-cpu holder >/dev/null
rc=0; "$DL" acquire host-cpu jumper 0 >/dev/null 2>&1 || rc=$?
[[ $rc -eq 1 ]] || fail "a try without a wait took the lock past a live waiter (exit $rc)"
wait $(jobs -p) 2>/dev/null || true
"$DL" acquire host-cpu free 0 >/dev/null || fail "a free lock with no waiter was not taken"
"$DL" release host-cpu free >/dev/null
# an old-format marker (empty; n62-next's devlock) is ordered by its file's mtime: one older than w2's arrival holds w2 back,
# one dated after it does not
"$DL" acquire host-cpu holder >/dev/null
sleep 300 & oldp=$!
: > "$L8/.waiting-host-cpu.$oldp"; touch -d '-30 seconds' "$L8/.waiting-host-cpu.$oldp"
: > "$T/order"; waiter w4 6 1
sleep 1; "$DL" release host-cpu holder >/dev/null
wait $(jobs -p | grep -v "^$oldp$") 2>/dev/null || true
[[ ! -s "$T/order" ]] || fail "a waiter took the lock past an older old-format marker: $(cat "$T/order")"
touch -d '+60 seconds' "$L8/.waiting-host-cpu.$oldp"
"$DL" acquire host-cpu w5 5 >/dev/null 2>&1 || fail "an old-format marker dated after the arrival held a waiter back"
"$DL" release host-cpu w5 >/dev/null
rm -f "$L8/.waiting-host-cpu.$oldp"
# a waiter that dies (kill -9: its marker stays) leaves the queue: its marker is stale by the pid rule, any waiter removes it, and the next one is not blocked
"$DL" acquire host-cpu holder >/dev/null
setsid "$DL" acquire host-cpu dead 60 >/dev/null 2>&1 & dp=$!
for _ in $(seq 1 30); do [[ -e "$L8/.waiting-host-cpu.$dp" ]] && break; sleep 0.1; done
[[ -e "$L8/.waiting-host-cpu.$dp" ]] || fail "a waiter wrote no marker (looked for .waiting-host-cpu.$dp)"
[[ "$(sed -n 1p "$L8/.waiting-host-cpu.$dp")" =~ ^[0-9]{15,}$ ]] || fail "the marker holds no arrival time: $(cat "$L8/.waiting-host-cpu.$dp")"
kill -9 "$dp"; wait "$dp" 2>/dev/null || true
[[ -e "$L8/.waiting-host-cpu.$dp" ]] || fail "the dead waiter's marker was gone at once (the test needs it left over)"
: > "$T/order"; waiter w6 30 1; sleep 1
"$DL" release host-cpu holder >/dev/null
wait $(jobs -p | grep -v "^$oldp$") 2>/dev/null || true
[[ "$(cat "$T/order")" == w6 ]] || fail "a dead waiter's marker blocked the next waiter: $(cat "$T/order")"
[[ ! -e "$L8/.waiting-host-cpu.$dp" ]] || fail "a stale marker (pid gone) was not removed by a waiter"
# a marker whose pid lives but with another start time (a reused pid, A64) is stale too
echo 1000 > "$L8/.waiting-host-cpu.$oldp"; echo 1 >> "$L8/.waiting-host-cpu.$oldp"
"$DL" acquire host-cpu w7 5 >/dev/null 2>&1 || fail "a marker of a reused pid held a waiter back"
[[ ! -e "$L8/.waiting-host-cpu.$oldp" ]] || fail "a marker of a reused pid was not removed"
"$DL" release host-cpu w7 >/dev/null
kill "$oldp"; wait "$oldp" 2>/dev/null || true
# a waiter that gives up at its wait leaves the queue (no marker) and does not block the next
"$DL" acquire host-cpu holder >/dev/null
rc=0; "$DL" acquire host-cpu quitter 2 >/dev/null 2>&1 || rc=$?
[[ $rc -eq 1 ]] || fail "the waiter did not give up (exit $rc)"
ls -A "$L8" | grep -q '^\.waiting' && fail "a waiter that gave up left its marker"
: > "$T/order"; waiter w8 30 1; sleep 1
"$DL" release host-cpu holder >/dev/null
wait $(jobs -p) 2>/dev/null || true
[[ "$(cat "$T/order")" == w8 ]] || fail "a waiter that gave up blocked the next: $(cat "$T/order")"
# slice hands over to the oldest of several waiters, in order
"$DL" slice me-s sleep 2 >/dev/null 2>&1 & sg=$!
for _ in $(seq 1 50); do "$DL" status | grep -q 'host-cpu: me-s' && break; sleep 0.1; done
: > "$T/order"; waiter x1 60 1; sleep 1; waiter x2 60 1; sleep 0.5
wait "$sg"
rc=0; N62_SLICE_WAIT=0 "$DL" slice me-t true >/dev/null 2>&1 || rc=$?   # the next slice of a loop does not jump the queue
[[ $rc -eq 1 ]] || fail "slice: the next slice jumped the queue (exit $rc)"
wait $(jobs -p) 2>/dev/null || true
[[ "$(tr '\n' ' ' < "$T/order")" == "x1 x2 " ]] || fail "slice: waiters did not follow in arrival order: $(tr '\n' ' ' < "$T/order")"
ls -A "$L8" | grep -q '^\.waiting\|^\.wtmp' && fail "markers left behind at the end"
unset N62_COORD N62_LOCK_POLL

echo "devlock.test.sh: ok"

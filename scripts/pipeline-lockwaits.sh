#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-lockwaits.sh (A301), sourced by pipeline.sh after pipeline-lib.sh: a run's work budget and the queue's lock tries.
#
# The work budget: a run ends itself once its time minus its lock waits passes N62_WORK_CAP seconds (21600: the worker's 4 h and 2 h for
# the checks, the audit and a fix round, A147). lock_wait (pipeline-lib.sh) sums every wait that found its lock busy in lock_waits_total,
# stops the alarm while it waits (work_cap_pause) and starts it again with the work left (work_cap_resume), so a wait never counts. The
# alarm is a sleep in a session of its own that sends USR1 to the run when the work left runs out; the run's handler writes the RESULT
# line `NOT MERGED (work cap ...)` and exits (its EXIT trap kills the child sessions, drops the locks and stops the alarm). night.sh's
# outer timeout is only a hang guard (N62_STEP_CAP, 10 h).
#
# A320: an approved round finishes. While a round's checks run (round_checks=1) and its audit has said APPROVED, the cap does not cut: it
# moves once to its hard ceiling (the cap plus N62_WORK_CAP_GRACE, 7200 s), and work_cap_due stops the run before its next fix round.
#
# The queue's tries (A301): a try never waits (`devlock.sh acquire <res> <owner> 0`; A257: it takes only a lock nobody waits for).
work_cap=0; work_alarm=""
round_checks=0; work_cap_passed=0  # A320: work_cap_passed: the cap that passed in an approved round (0: none did)
# work_done: the job's seconds of work so far (SECONDS counts from the job's start; the lock waits taken out).
work_done() { echo $(( SECONDS - lock_waits_total )); }
# work_cap_start <cap s> <handler>: the budget and the USR1 handler; the alarm starts. A cap that is not a positive number means none.
work_cap_start() {
  [[ "$1" =~ ^[0-9]+$ && "$1" -gt 0 ]] || return 0
  work_cap="$1"; trap "$2" USR1; work_cap_resume
}
# work_cap_resume: the alarm for the work left (at once when none is left); nothing without a cap or while one runs. The alarm closes
# every inherited descriptor beyond stderr (a reader of the run's stdout never waits for it), and signals only its parent: once the run
# is gone (a KILL) the alarm's parent is another process and it sends nothing.
work_cap_resume() {
  [[ $work_cap -gt 0 && -z "$work_alarm" ]] || return 0
  local left=$(( work_cap - $(work_done) ))
  (( left > 0 )) || left=0
  setsid bash -c 'for f in /proc/$$/fd/*; do d="${f##*/}"; [ "$d" -gt 2 ] 2>/dev/null && eval "exec $d>&-"; done
    for s in "$1" "$3"; do sleep "$s"; [ "$(ps -o ppid= -p $$ | tr -d " ")" = "$2" ] || break; kill -USR1 "$2"; done' _ "$left" "$$" "$(work_cap_grace)" </dev/null >/dev/null 2>&1 &
  work_alarm=$!
}
work_cap_grace() { [[ "${N62_WORK_CAP_GRACE:-7200}" =~ ^[0-9]+$ ]] && echo "${N62_WORK_CAP_GRACE:-7200}" || echo 7200; }
# round_approved (A320): the current round's audit said APPROVED: audit_finish's verdict, or the reply of an audit that has ended and
# is not read yet (a check that no tick watches runs: a timing rerun).
round_approved() {
  [[ "$verdict" == APPROVED ]] && return 0
  [[ -n "$audit_pid" ]] && ! pid_running "$audit_pid" || return 1
  local f="$run/audit-$rounds.log"
  [[ "$({ jq -r '.result // empty' "$f" || cat "$f"; } 2>/dev/null | grep -m1 -oE '^(APPROVED|FIX)')" == APPROVED ]]
}
# work_cap_extend (A320), from the cap's handler: succeeds when the cap moved to its ceiling instead of cutting (the alarm's second
# signal comes then). Once a run, only while an approved round's checks run.
work_cap_extend() {
  local grace; grace="$(work_cap_grace)"
  [[ $round_checks -eq 1 && $work_cap_passed -eq 0 && $grace -gt 0 ]] && round_approved || return 1
  work_cap_passed=$work_cap; work_cap=$((work_cap + grace))
  log "pipeline #$n $id: work cap $work_cap_passed s passed after audit APPROVED (round $rounds): the round's checks finish; hard ceiling $work_cap s"
}
# work_cap_due (A320) <handler>: before a fix round: a cap that passed in the approved round stops the run now.
work_cap_due() {
  [[ $work_cap_passed -gt 0 ]] || return 0
  work_cap=$work_cap_passed; "$1"
}
# work_cap_pause: the alarm ends (its whole session: the shell and its sleep); the budget stays.
work_cap_pause() {
  [[ -n "$work_alarm" ]] || return 0
  kill -TERM -- "-$work_alarm" 2>/dev/null || kill -TERM "$work_alarm" 2>/dev/null || true
  wait "$work_alarm" 2>/dev/null || true; work_alarm=""
}
# work_cap_stop: no budget from here on (the merge and the books, the EXIT trap): the alarm ends and USR1 is ignored again.
work_cap_stop() { work_cap=0; trap '' USR1; work_cap_pause; }  # '' ignores USR1 (trap - would make it end the run)

# lock_try <resource> <owner>: the lock without a wait; fails when it is held or someone waits for it.
lock_try() { tools/devlock.sh acquire "$1" "$2" 0 >/dev/null 2>&1; }
# host_cpu_try <owner> / nodemods_try <owner>: host_cpu_take and nodemods_take without a wait (the held flags are set the same way).
host_cpu_try() {
  [[ $host_cpu_held -eq 0 ]] || return 0
  lock_try host-cpu "$1" || return 1
  host_cpu_held=1; host_cpu_owner="$1"
}
nodemods_try() {
  [[ $nodemods_held -eq 0 ]] || return 0
  lock_try nodemods "$1" || return 1
  nodemods_held=1; nodemods_owner="$1"
}
# pair_take <integ|nodemods> <owner> <log prefix> (A311): host-cpu held, the second lock: taken, or waited for in its queue's order (A257)
# while host-cpu is kept, at most N62_PAIR_WAIT seconds (60). Nobody who follows the rule waits for host-cpu while holding integ, so there
# is no cycle: integ's holder that wants host-cpu only tries it, lets integ go, and integ reaches this waiter. Dropping host-cpu at once
# (A301's first form) let three runs trade the two locks for ten minutes, each always finding the other lock held or waited for. The limit
# is for a holder of integ that keeps it without host-cpu (an audit's end, a resolve round, a pass's merge): host-cpu is not idle for it.
pair_take() {
  lock_wait "$1" "$2" "$3" "${N62_PAIR_WAIT:-60}" quiet || return 1
  case "$1" in
    integ) integ_held=1; integ_owner="$2"; integ_t0=$SECONDS;;
    nodemods) nodemods_held=1; nodemods_owner="$2";;
  esac
}

# own_leftover_drop <resource> <log prefix> (A311; lock_wait calls it when the first try found the lock held): a lock that records this
# job's own pid, that the job does not hold and that no live child session of it can hold, was left by a child that has ended; waiting
# for it is waiting for ourselves, and A64's stale test never fires. It is released, with one log line.
own_leftover_drop() {
  local res="$1" d owner held s
  case "$res" in
    host-cpu) held=$host_cpu_held;; nodemods) held=$nodemods_held;; integ) held=${integ_held:-0};; *) return 0;;
  esac
  [[ $held -eq 0 ]] || return 0
  d="${coord:-${N62_COORD:-$(cd "$(git rev-parse --git-common-dir)/.." && pwd)/.coord}}/locks/$res"
  [[ "$(cat "$d/pid" 2>/dev/null || true)" == "$$" && "$(cat "$d/host" 2>/dev/null || true)" == "$(hostname)" ]] || return 0
  for s in "${owned_sessions[@]}"; do ! session_alive "$s" || return 0; done
  owner="$(cat "$d/owner" 2>/dev/null || echo '?')"
  tools/devlock.sh release "$res" "$owner" >/dev/null 2>&1 || return 0
  _lib_log "$2 $res was held by $owner with this run's own pid and no process of it lives: taken over (A311)"
}

# A301, A311: no hold and wait on host-cpu in the queue. Under integ host-cpu is only tried (queue_cpu, a try without a wait); busy,
# queue_cpu_wait releases integ, waits for host-cpu without it, then keeps host-cpu and waits for integ (pair_take); past its limit it
# drops host-cpu and waits for integ, holding nothing. Either way the queue's entry runs again (phase-1 merged in, node_modules, the
# engine keys); a merge of phase-1 (it may start a resolve round) never runs under host-cpu: merge_phase1 drops it first and queue_cpu
# takes it again. The first wait of a queue entry is logged; a retry logs nothing and queue_enter logs the count at the end.
queue_cpu() { host_cpu_try "pipeline-$n"; }
queue_wants_cpu() { [[ -n "$(want_checks)" ]] || changed | behaviour_selected; }  # the checks, or the audit's behaviour diff, run under host-cpu
queue_nodemods() {  # nodemods in the queue: a try while host-cpu is held; busy, host-cpu is dropped and nodemods waited for (integ held only)
  nodemods_try "pipeline-$n" && return 0
  host_cpu_drop; nodemods_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "nodemods lock busy for 7200 s (node_modules)"
}
engine_built() { [[ "$(engine_stamp "$engine_root/key-$1")" == "$1" || "$(engine_stamp "$engine_root/gsl")" == "$1" ]]; }  # engine_ensure builds nothing
queue_tries=0
queue_cpu_wait() {  # integ held, host-cpu busy: integ released, host-cpu waited for without it, then integ again
  queue_tries=$((queue_tries + 1))
  local say=log
  if [[ $queue_tries -eq 1 ]]; then
    log "pipeline #$n $id: host-cpu busy ($(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo '?')): integ released while the run waits for it"
    nodemods_drop; queue_leave
  else say=:; lock_quiet=1; nodemods_drop; in_queue=0; integ_drop
  fi
  host_cpu_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "host-cpu lock busy for 7200 s"
  if pair_take integ "pipeline-$n" "pipeline #$n $id:"; then $say "pipeline #$n $id: integ taken again with host-cpu; the queue's entry again"
  else
    host_cpu_drop  # integ is kept by someone for long: never wait that out holding host-cpu
    integ_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "integ lock busy for 7200 s"
    $say "pipeline #$n $id: integ taken again (host-cpu dropped while integ was busy); the queue's entry again"
  fi
  lock_quiet=0; in_queue=1
}

# A303, A311: no hold and wait on host-cpu outside the queue either (the device step, a start's rebuild of phase-1's engine, a start's npm
# ci in phase-1). Such a step holds integ (and nodemods, when it needs them) and only tries host-cpu: `cpu_waited=0; cpu_said=0; until
# host_cpu_try <owner>; do cpu_wait_released <owner> <log prefix> <who> || <stop with $lock_why>; done`. cpu_wait_released: integ (and
# nodemods) released, host-cpu waited for holding nothing, then integ (and nodemods) waited for keeping host-cpu (pair_take); past its
# limit host-cpu is dropped and integ (then nodemods) waited for in the order. It returns 0 holding integ (and nodemods), host-cpu held
# or not (the loop tries again; the caller reads phase-1 again: it may have moved). Only the first wait of a step is logged. A step's
# host-cpu waits add up in cpu_waited (the caller sets it to 0): past N62_CPU_WAIT (7200 s) in all, or an integ or nodemods wait past its
# own 7200 s, it returns 1 with the reason in lock_why (the EXIT trap drops what is held).
cpu_waited=0; cpu_said=0; lock_why=""
cpu_wait_released() {  # <owner> <log prefix> <who waits: the step, the run's start>
  local nm=$nodemods_held left too="" say=log
  [[ $nm -eq 0 ]] || too=" (nodemods too)"
  if [[ $cpu_said -eq 0 ]]; then cpu_said=1; else say=:; lock_quiet=1; fi
  $say "$2 host-cpu busy ($(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo '?')): integ released while $3 waits for it$too"
  nodemods_drop; integ_drop
  left=$(( ${N62_CPU_WAIT:-7200} - cpu_waited )); (( left > 0 )) || left=0
  if ! N62_CPU_WAIT=$left host_cpu_take "$1" "$2"; then
    lock_quiet=0; cpu_waited=$((cpu_waited + lock_waited)); lock_why="host-cpu lock busy for $cpu_waited s"; return 1
  fi
  cpu_waited=$((cpu_waited + lock_waited))
  if pair_take integ "$1" "$2" && { [[ $nm -eq 0 ]] || pair_take nodemods "$1" "$2"; }; then
    lock_quiet=0; $say "$2 integ taken again with host-cpu$too"; return 0
  fi
  nodemods_drop; integ_drop; host_cpu_drop  # never wait for integ or nodemods past pair_take's limit holding host-cpu
  integ_take "$1" "$2" || { lock_quiet=0; lock_why="integ lock busy for ${N62_INTEG_WAIT:-7200} s"; return 1; }
  [[ $nm -eq 0 ]] || nodemods_take "$1" "$2" || { lock_quiet=0; lock_why="nodemods lock busy for ${N62_NODEMODS_WAIT:-7200} s"; return 1; }
  lock_quiet=0; $say "$2 integ taken again (host-cpu dropped while integ was busy)$too"
}

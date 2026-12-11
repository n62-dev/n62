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
# The queue's tries (A301): a try never waits (`devlock.sh acquire <res> <owner> 0`; A257: it takes only a lock nobody waits for), so a
# run may try a lock earlier in the order (integ, then nodemods, then host-cpu) while it holds a later one without breaking the order.
work_cap=0; work_alarm=""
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
    sleep "$1"; [ "$(ps -o ppid= -p $$ | tr -d " ")" = "$2" ] && kill -USR1 "$2"' _ "$left" "$$" </dev/null >/dev/null 2>&1 &
  work_alarm=$!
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
integ_try() {  # <owner>: integ_take (pipeline.sh) without a wait: tried while host-cpu is held, never waited for
  lock_try integ "$1" || return 1
  integ_held=1; integ_owner="$1"; integ_t0=$SECONDS
}

# A301: no hold and wait in the queue. Under integ host-cpu is only tried (queue_cpu, a try without a wait); busy, queue_cpu_wait releases
# integ, waits for host-cpu without it, then tries integ (a try while holding host-cpu keeps the lock order); busy too, it drops host-cpu
# and waits for integ, holding nothing. Either way the queue's entry runs again (phase-1 merged in, node_modules, the engine keys); a
# merge of phase-1 (it may start a resolve round) never runs under host-cpu: merge_phase1 drops it first and queue_cpu takes it again.
queue_cpu() { host_cpu_try "pipeline-$n"; }
queue_wants_cpu() { [[ -n "$(want_checks)" ]] || changed | behaviour_selected; }  # the checks, or the audit's behaviour diff, run under host-cpu
queue_nodemods() {  # nodemods in the queue: a try while host-cpu is held; busy, host-cpu is dropped and nodemods waited for (integ held only)
  nodemods_try "pipeline-$n" && return 0
  host_cpu_drop; nodemods_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "nodemods lock busy for 7200 s (node_modules)"
}
engine_built() { [[ "$(engine_stamp "$engine_root/key-$1")" == "$1" || "$(engine_stamp "$engine_root/gsl")" == "$1" ]]; }  # engine_ensure builds nothing
queue_cpu_wait() {  # integ held, host-cpu busy: integ released, host-cpu waited for without it, then integ again
  log "pipeline #$n $id: host-cpu busy ($(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo '?')): integ released while the run waits for it"
  nodemods_drop; queue_leave
  host_cpu_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "host-cpu lock busy for 7200 s"
  if integ_try "pipeline-$n"; then log "pipeline #$n $id: integ taken again with host-cpu; the queue's entry again"
  else
    host_cpu_drop  # never wait for integ holding host-cpu
    integ_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "integ lock busy for 7200 s"
    log "pipeline #$n $id: integ taken again (host-cpu dropped while integ was busy); the queue's entry again"
  fi
  in_queue=1
}

# A303: no hold and wait outside the queue either (the device step, a start's rebuild of phase-1's engine, a start's npm ci in phase-1).
# Such a step holds integ (and nodemods, when it needs them) and only tries host-cpu: `until host_cpu_try <owner>; do cpu_wait_released
# <owner> <log prefix> <who> || <stop with $lock_why>; done`. cpu_wait_released: integ (and nodemods) released, host-cpu waited for holding
# nothing, then integ (and nodemods) only tried; busy, host-cpu is dropped and integ (then nodemods) waited for in the order. It returns 0
# holding integ (and nodemods), host-cpu held or not (the loop tries again; the caller reads phase-1 again: it may have moved). A step's
# host-cpu waits add up in cpu_waited (the caller sets it to 0): past N62_CPU_WAIT (7200 s) in all, or an integ or nodemods wait past its
# own 7200 s, it returns 1 with the reason in lock_why (the EXIT trap drops what is held).
cpu_waited=0; lock_why=""
cpu_wait_released() {  # <owner> <log prefix> <who waits: the step, the run's start>
  local nm=$nodemods_held left too=""
  [[ $nm -eq 0 ]] || too=" (nodemods too)"
  log "$2 host-cpu busy ($(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo '?')): integ released while $3 waits for it$too"
  nodemods_drop; integ_drop
  left=$(( ${N62_CPU_WAIT:-7200} - cpu_waited )); (( left > 0 )) || left=0
  if ! N62_CPU_WAIT=$left host_cpu_take "$1" "$2"; then
    cpu_waited=$((cpu_waited + lock_waited)); lock_why="host-cpu lock busy for $cpu_waited s"; return 1
  fi
  cpu_waited=$((cpu_waited + lock_waited))
  if integ_try "$1" && { [[ $nm -eq 0 ]] || nodemods_try "$1"; }; then log "$2 integ taken again with host-cpu$too"; return 0; fi
  nodemods_drop; integ_drop; host_cpu_drop  # never wait for integ or nodemods holding host-cpu
  integ_take "$1" "$2" || { lock_why="integ lock busy for ${N62_INTEG_WAIT:-7200} s"; return 1; }
  [[ $nm -eq 0 ]] || nodemods_take "$1" "$2" || { lock_why="nodemods lock busy for ${N62_NODEMODS_WAIT:-7200} s"; return 1; }
  log "$2 integ taken again (host-cpu dropped while integ was busy)$too"
}

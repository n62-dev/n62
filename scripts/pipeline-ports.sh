#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-ports.sh (A316, F583): what a stage leaves running and the job's dev-server port. Sourced by scripts/pipeline-lib.sh
# (own_sh, own_bg and owned_kill call tag_kill; the e2e and pwa stages call stage_ports_clear); uses its pid_running.
# A316 (F583): a child that starts its own session (Playwright's webServer starts vite detached) is not in the stage's session, so a
# session kill misses it and it outlives the stage, holding the job's port. Every own_sh and own_bg session therefore carries
# N62_OWN_TAG=own.<pipeline pid>.<n> in its environment, which its descendants inherit whatever session they make; after the stage
# (and on every kill path) whatever still carries the tag is stopped: TERM, KILL after N62_TAG_GRACE seconds (10).

declare -A owned_tag=()
own_seq=0
# wait_through <pid> (A320): `wait` that a trap which returns does not cut short: the work cap's, in an approved round; it sets
# trap_returned, and the wait it interrupted (128 + USR1) is taken up again.
trap_returned=0
wait_through() {
  local rc
  while :; do
    trap_returned=0; rc=0; wait "$1" || rc=$?
    [[ $trap_returned -eq 1 && $rc -eq $((128 + $(kill -l USR1))) ]] || return $rc
  done
}
# own_spawn <script> [args...]: the session of own_sh and own_bg (`bash -c <script> _ args...`, stdin the caller's), tagged and registered;
# its pid in own_spawn_pid. own_tag_end <pid>: stops what still carries the session's tag and forgets it.
own_spawn_pid=""
own_spawn() {
  local tag; own_seq=$((own_seq + 1)); tag="own.$$.$own_seq"
  N62_OWN_TAG="$tag" setsid bash -c "$1" _ "${@:2}" <&0 &
  own_spawn_pid=$!; owned_sessions+=("$own_spawn_pid"); owned_tag[$own_spawn_pid]="$tag"
}
own_tag_end() { [[ -z "${owned_tag[$1]:-}" ]] || { tag_kill "${owned_tag[$1]}"; unset "owned_tag[$1]"; }; }
# tagged_pids <tag>: the pids whose environment holds N62_OWN_TAG=<tag>, one a line.
tagged_pids() {
  grep -laz -x -F "N62_OWN_TAG=$1" /proc/[0-9]*/environ 2>/dev/null | sed -n 's|^/proc/\([0-9]*\)/environ$|\1|p' || true
}
# tag_kill <tag>: stops what still carries the tag and says so in the run log (when there is one: the selftest job has runlog but no $run).
tag_kill() {
  local tag="$1" pids p i alive grace="${N62_TAG_GRACE:-10}"
  pids="$(tagged_pids "$tag")"; [[ -n "$pids" ]] || return 0
  for p in $pids; do kill -TERM "$p" 2>/dev/null || true; done
  for ((i = 0; i < grace * 5; i++)); do
    alive=0; for p in $pids; do ! pid_running "$p" || alive=1; done
    [[ $alive -eq 1 ]] || break; sleep 0.2
  done
  for p in $pids; do ! pid_running "$p" || kill -KILL "$p" 2>/dev/null || true; done
  if [[ -n "${run:-}" ]] && declare -F runlog >/dev/null; then runlog "stage $tag left running, stopped: $(tr '\n' ' ' <<<"$pids")"; fi
  return 0
}
# dev_port_clear <port>: a listener on a job's dev-server port before a stage (a leftover of a run that was killed before this fix, or of a
# job number 100 apart). A vite whose working directory is under <main>/.claude/worktrees/ (N62_WT_ROOT) is stopped, TERM then KILL after
# N62_PORT_GRACE seconds (10), and the line `stale dev server on <port> (pid <p>, not ours): stopped` is printed; anything else is
# refused with a line naming it and left alone (return 1), as is a vite of another live run (its tag names a pid that lives).
dev_port_clear() {
  local port="$1" root p cmd cwd tp i grace="${N62_PORT_GRACE:-10}" rc=0 vite_re='(^|[ /])vite(\.m?js)?( |$)'
  root="${N62_WT_ROOT:-${main:-$(cd "$(git rev-parse --git-common-dir)/.." && pwd)}/.claude/worktrees}"
  for p in $(ss -ltnpH "sport = :$port" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true); do
    cmd="$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)"; cwd="$(readlink "/proc/$p/cwd" 2>/dev/null || true)"
    if [[ ! "$cmd" =~ $vite_re || -z "$cwd" || "$cwd/" != "$root"/* ]]; then
      echo "port $port is held by pid $p ($(cut -c1-120 <<<"$cmd")), not a vite under $root/: refusing to stop it"; rc=1; continue
    fi
    tp="$(tr '\0' '\n' < "/proc/$p/environ" 2>/dev/null | sed -n 's/^N62_OWN_TAG=own\.\([0-9][0-9]*\)\..*/\1/p' | head -n 1)"
    if [[ -n "$tp" && "$tp" != "$$" ]] && kill -0 "$tp" 2>/dev/null; then
      echo "port $port is held by the vite pid $p ($(cut -c1-120 <<<"$cmd")), which belongs to the live run $tp: refusing to stop it"; rc=1; continue
    fi
    kill -TERM "$p" 2>/dev/null || true
    for ((i = 0; i < grace * 5; i++)); do pid_running "$p" || break; sleep 0.2; done
    ! pid_running "$p" || kill -KILL "$p" 2>/dev/null || true
    echo "stale dev server on $port (pid $p, not ours): stopped"
  done
  return $rc
}
# stage_ports_clear <log> <ports...>: dev_port_clear for each port before a stage; its lines go to the stage's log (and the run log) and a
# refusal fails the stage. The log is written fresh: the stage appends to it.
stage_ports_clear() {
  local log="$1" port msg rc=0; shift; : > "$log"
  for port in "$@"; do
    msg="$(dev_port_clear "$port")" || rc=1
    [[ -z "$msg" ]] || { echo "$msg" >> "$log"; if [[ -n "${run:-}" ]] && declare -F runlog >/dev/null; then runlog "$msg"; fi; }
  done
  return $rc
}

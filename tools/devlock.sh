#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Exclusive locks for shared resources during parallel work (devices, heavy host CPU use).
#
#   tools/devlock.sh acquire <resource> <owner> [wait_seconds]   # exit 0 = you hold it, 1 = busy
#   tools/devlock.sh release <resource> <owner>
#   tools/devlock.sh status
#   tools/devlock.sh break <resource>     # coordinator only, for a lock whose owner is gone
#   tools/devlock.sh slice <name> <cmd...> # A58: one piece of a long measurement: host-cpu for <name>, <cmd> under
#                                         # timeout N62_SLICE_MAX (600 s), host-cpu released after; exit = cmd's (124 = over the limit,
#                                         # 1 = host-cpu busy for N62_SLICE_WAIT, 1800 s). A worker holds host-cpu at most 10 minutes
#                                         # at a time: a longer measurement is a loop of slices, so a waiting check gets the lock between them.
#
# <resource> is an adb serial, "host-cpu", "integ" (the phase-1 worktree: merges and interactive edits), or "nodemods" (its app/node_modules: a copy out, an npm ci in; A47bf1), or "pass" (a whole Opus pass, one at a time; A86). Locks are directories (mkdir is atomic).
# Locks live in the main checkout's .coord (shared by every git worktree); N62_COORD overrides.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Default: the MAIN checkout's .coord, so a lock taken in a git worktree is the shared one (decisions M4-9).
# `git rev-parse --git-common-dir` is the main checkout's .git from any worktree; its parent is the main checkout.
# N62_COORD still overrides it. Outside a git checkout, fall back to this copy's own .coord.
COMMON="$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
if [[ -n "$COMMON" ]]; then MAIN_REPO="$(dirname "$COMMON")"; else MAIN_REPO="$REPO"; fi
LOCKS="${N62_COORD:-$MAIN_REPO/.coord}/locks"
mkdir -p "$LOCKS"
cmd="${1:?usage: devlock.sh acquire|release|status|break|slice ...}"
# A64: a pid alone does not name a process: after a crash or a reboot the number belongs to another one. pid_start <pid>: its start
# time (field 22 of /proc/<pid>/stat, in clock ticks since boot; the fields are counted after the last ')', as the name may hold
# spaces); empty when the pid is gone. boot_id: this boot's id.
pid_start() { local s; s="$(cat "/proc/$1/stat" 2>/dev/null)" || return 0; awk '{print $20}' <<<"${s##*) }"; }
boot_id() { cat /proc/sys/kernel/random/boot_id 2>/dev/null || true; }
# stale_why <lock dir> <pid>: why a lock of this host whose recorded pid is <pid> is stale ("pid N gone", "pid N reused: start time
# differs", "pid N of an earlier boot"); fails when its holder lives. A lock without a start or boot file (taken before A64) is judged
# by its pid alone.
stale_why() {
  local d="$1" p="$2" lstart lboot now
  lstart="$(cat "$d/start" 2>/dev/null || true)"; lboot="$(cat "$d/boot" 2>/dev/null || true)"
  if [[ -n "$lboot" && "$lboot" != "$(boot_id)" ]]; then echo "pid $p of an earlier boot"; return 0; fi
  kill -0 "$p" 2>/dev/null || { echo "pid $p gone"; return 0; }
  now="$(pid_start "$p")"
  if [[ -n "$lstart" && -n "$now" && "$lstart" != "$now" ]]; then echo "pid $p reused: start time differs"; return 0; fi
  return 1
}

case "$cmd" in
  acquire)
    res="${2:?resource}" owner="${3:?owner}" wait="${4:-0}" start=$SECONDS
    # A257: waiters take a lock in arrival order. A waiter writes a marker .waiting-<res>.<pid> holding its arrival time (ns since the
    # epoch) and its pid's start time (a marker of the old format is empty: its file's mtime is its arrival time) and tries mkdir only
    # when no live marker of the resource is older than its own (equal times: the lower pid first); a try with no wait (wait 0) writes
    # no marker and only takes a lock nobody waits for. A marker is stale by A64's rule (pid gone, or another start time): any waiter removes it.
    POLL="${N62_LOCK_POLL:-5}" wmark="" mykey=""
    mark_key() {  # <marker>: its arrival time in ns
      local k t; k="$(head -n1 "$1" 2>/dev/null || true)"
      if [[ ! "$k" =~ ^[0-9]+$ ]]; then t="$(stat -c %.9Y "$1" 2>/dev/null || true)"; k="${t/./}"; fi
      [[ "$k" =~ ^[0-9]+$ ]] && echo "$k" || echo 0
    }
    mark_stale() {  # <marker> <pid>: succeeds when the waiter is gone
      local ms now; kill -0 "$2" 2>/dev/null || return 0
      ms="$(sed -n 2p "$1" 2>/dev/null || true)"; now="$(pid_start "$2")"
      [[ -n "$ms" && -n "$now" && "$ms" != "$now" ]]
    }
    my_turn() {  # no live waiter of $res is ahead of this one
      local m s k
      for m in "$LOCKS"/.waiting-"$res".*; do
        [[ -e "$m" && "$m" != "$wmark" ]] || continue
        s="${m##*/.waiting-"$res".}"; [[ "$s" =~ ^[0-9]+$ ]] || continue
        if mark_stale "$m" "$s"; then rm -f "$m"; continue; fi
        [[ -n "$wmark" ]] || return 1
        k="$(mark_key "$m")"
        if (( 10#$k < 10#$mykey || (10#$k == 10#$mykey && s < $$) )); then return 1; fi
      done
      return 0
    }
    until my_turn && mkdir "$LOCKS/$res" 2>/dev/null; do
      # A35: a lock whose recorded holder is gone on this host is broken; one without a pid (old format, or a caller that did not
      # opt in with N62_LOCK_PID) only by hand. A64: the holder is gone when its pid is, when the pid now has another start time
      # (reused), or when the lock was taken in an earlier boot. Breakers take a guard, re-read the pid and the start time inside it
      # and move the lock aside, so two waiters that saw the same stale lock never delete a lock another waiter has just taken.
      lpid="$(cat "$LOCKS/$res/pid" 2>/dev/null || true)"; lhost="$(cat "$LOCKS/$res/host" 2>/dev/null || true)"
      lstart="$(cat "$LOCKS/$res/start" 2>/dev/null || true)"
      if [[ "$lpid" =~ ^[1-9][0-9]*$ && "$lhost" == "$(hostname)" ]] && why="$(stale_why "$LOCKS/$res" "$lpid")" \
         && mkdir "$LOCKS/.breaking-$res" 2>/dev/null; then
        if [[ "$(cat "$LOCKS/$res/pid" 2>/dev/null || true)" == "$lpid" && "$(cat "$LOCKS/$res/start" 2>/dev/null || true)" == "$lstart" ]] \
           && mv "$LOCKS/$res" "$LOCKS/.stale-$res.$$" 2>/dev/null; then
          rm -rf "${LOCKS:?}/.stale-$res.$$"
          echo "broke stale lock $res ($why)" >&2
        fi
        rmdir "$LOCKS/.breaking-$res" 2>/dev/null || true
        continue
      fi
      if (( SECONDS - start >= wait )); then
        echo "busy: $res held by $(cat "$LOCKS/$res/owner" 2>/dev/null || echo '?')" >&2
        exit 1
      fi
      # A58: a waiter leaves a marker while it polls, so a `slice` that just released the lock knows to hand it over (A257: the marker is its place in the queue)
      if [[ -z "$wmark" ]]; then
        wmark="$LOCKS/.waiting-$res.$$"; mykey="$(date +%s%N)"
        trap 'rm -f "$wmark" "$LOCKS/.wtmp-$res.$$"' EXIT; trap 'exit 143' TERM HUP INT
        printf '%s\n%s\n' "$mykey" "$(pid_start $$)" > "$LOCKS/.wtmp-$res.$$" && mv "$LOCKS/.wtmp-$res.$$" "$wmark"
      fi
      sleep "$POLL" & wait $! || true
    done
    [[ -z "${wmark:-}" ]] || { rm -f "$wmark"; wmark=""; }
    printf '%s\n' "$owner" > "$LOCKS/$res/owner"
    [[ -z "${N62_DEVLOCK_TEST_DELAY:-}" ]] || sleep "$N62_DEVLOCK_TEST_DELAY"  # test only (A313): a window for devlock.test.sh's TERM
    date -Iseconds > "$LOCKS/$res/since"
    # a pid is recorded only when the caller opts in with N62_LOCK_PID=<its own long-lived pid> (build.sh, pipeline.sh, the
    # build-wasm scripts export $$); agents and interactive shells call us from a short-lived shell, so they record none
    hpid="${N62_LOCK_PID:-0}"
    if [[ "$hpid" =~ ^[1-9][0-9]*$ ]]; then  # A64: its start time and the boot id with it (the pid file last: a breaker reads it first)
      hostname > "$LOCKS/$res/host"; pid_start "$hpid" > "$LOCKS/$res/start"; boot_id > "$LOCKS/$res/boot"; echo "$hpid" > "$LOCKS/$res/pid"
    fi
    echo "acquired $res for $owner"
    ;;
  release)
    res="${2:?resource}" owner="${3:?owner}"
    holder="$(cat "$LOCKS/$res/owner" 2>/dev/null || true)"
    [[ "$holder" == "$owner" ]] || { echo "not releasing $res: held by '${holder:-nobody}', not $owner" >&2; exit 1; }
    rm -rf "${LOCKS:?}/$res"
    echo "released $res"
    ;;
  status)
    shopt -s nullglob
    any=0
    for d in "$LOCKS"/*/; do
      any=1
      r="$(basename "$d")"
      echo "$r: $(cat "$d/owner" 2>/dev/null) since $(cat "$d/since" 2>/dev/null)$([[ -f "$d/pid" ]] && echo ", pid $(cat "$d/pid") on $(cat "$d/host" 2>/dev/null)")"
    done
    (( any )) || echo "no locks held"
    ;;
  break)
    res="${2:?resource}"
    rm -rf "${LOCKS:?}/$res"
    echo "broke lock $res"
    ;;
  slice)
    name="${2:?name}"; shift 2
    (( $# )) || { echo "usage: devlock.sh slice <name> <cmd...>" >&2; exit 2; }
    max="${N62_SLICE_MAX:-600}"; swait="${N62_SLICE_WAIT:-1800}"; self="$(readlink -f "${BASH_SOURCE[0]}")"
    cp=""; rc=0; took=""; term=""
    # after the release, a live waiter (marker .waiting-host-cpu.<pid>, A58) gets the lock before this slice returns: waiters poll every 5 s,
    # so a loop of slices would take it back within milliseconds; wait (at most 12 s) until someone holds it
    handoff() {
      local m w=0 any=0
      for m in "$LOCKS"/.waiting-host-cpu.*; do [[ -e "$m" ]] && kill -0 "${m##*.}" 2>/dev/null && any=1; done
      (( any )) || return 0
      while [[ ! -d "$LOCKS/host-cpu" ]] && (( w < 120 )); do sleep 0.1; w=$((w + 1)); done
    }
    # A313: the traps are set before the acquire. Until it has returned a TERM is only noted: bash runs a trap after the foreground
    # command, so an exiting one would run before took=1. took: only a lock this slice took is released (the owner name may be shared).
    trap '[[ -z "$cp" ]] || { kill -TERM "$cp" 2>/dev/null; wait "$cp" 2>/dev/null || true; }; [[ -z "$took" ]] || { "$self" release host-cpu "$name" >&2 || true; handoff; }' EXIT
    trap 'term=1' TERM HUP INT
    N62_LOCK_PID=$$ "$self" acquire host-cpu "$name" "$swait" >&2 || exit 1
    took=1
    trap 'exit 143' TERM HUP INT
    [[ -z "$term" ]] || exit 143
    timeout -k 30 "$max" "$@" <&0 & cp=$!   # <&0: a background job would get /dev/null; the measurement may read a pipe
    wait "$cp" || rc=$?
    cp=""
    if [[ $rc -eq 124 ]]; then echo "slice $name: '$1' ran over $max s and was stopped; host-cpu is released; continue in the next slice" >&2; fi
    exit "$rc"
    ;;
  *) echo "unknown command $cmd" >&2; exit 2 ;;
esac

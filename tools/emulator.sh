#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A317: the Android emulator on win99 as a night device (tools/README.md "The emulator"; test: scripts/pipeline-emulator.test-part.sh).
#   tools/emulator.sh start    # starts the AVD headless, waits for the boot (at most 180 s) and prints the serial on stdout
#   tools/emulator.sh stop     # stops the emulator this script started, and no other
#   tools/emulator.sh status   # `running <serial>` (exit 0) or `stopped` (exit 3)
# One emulator at a time, on port 5554 (serial emulator-5554), default RAM. No host-cpu lock: it is a device, and its devlock lock is
# its serial. Never `adb kill-server` or `adb start-server`: WSL's adb is a bridge to the Windows server the lanes use.
# Env: N62_AVD (n62-api34), N62_EMULATOR (the binary), N62_KVM (/dev/kvm), N62_EMULATOR_BOOT_WAIT (180 s), N62_COORD.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMMON="$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
if [[ -n "$COMMON" ]]; then MAIN="$(dirname "$COMMON")"; else MAIN="$REPO"; fi
COORD="${N62_COORD:-$MAIN/.coord}"
PIDF="$COORD/emulator.pid" LOG="$COORD/emulator.log"
AVD="${N62_AVD:-n62-api34}"
PORT=5554; SERIAL="emulator-$PORT"
EMU="${N62_EMULATOR:-${ANDROID_HOME:-$HOME/Android/Sdk}/emulator/emulator}"
KVM="${N62_KVM:-/dev/kvm}"
WAIT="${N62_EMULATOR_BOOT_WAIT:-180}"
die() { echo "emulator.sh: $*" >&2; exit 1; }

# A pid alone does not name a process (devlock.sh, A64): the pid file holds the pid, its start time and this boot's id.
proc_stat() { local s; s="$(cat "/proc/$1/stat" 2>/dev/null)" || return 0; awk '{print $1, $20}' <<<"${s##*) }"; }  # "<state> <start>"
boot_id() { cat /proc/sys/kernel/random/boot_id 2>/dev/null || true; }
alive() {  # <pid> <start time>: that process still runs (a zombie does not)
  local state start; read -r state start <<<"$(proc_stat "$1")"
  [[ -n "${state:-}" && "$state" != Z && "$start" == "$2" ]]
}
opid="" ostart=""
ours() {  # the emulator this script started still runs: sets opid and ostart
  local boot
  [[ -f "$PIDF" ]] && read -r opid ostart boot < "$PIDF" || return 1
  [[ "$opid" =~ ^[1-9][0-9]*$ && "$boot" == "$(boot_id)" ]] && alive "$opid" "$ostart"
}
# Without the bridge an adb client would start its own server in WSL (A87): no adb call then.
bridge_ok() { ! systemctl cat n62-adb-bridge.service >/dev/null 2>&1 || systemctl is-active --quiet n62-adb-bridge.service; }
emulators() { timeout -k 5 20 adb devices 2>/dev/null | tr -d '\r' | awk '$1 ~ /^emulator-[0-9]+$/ {print $1}'; }
gone() {  # <seconds>: waits for our emulator to end
  local i; for ((i = 0; i < $1 * 5; i++)); do alive "$opid" "$ostart" || return 0; sleep 0.2; done; return 1
}
unlisted() {  # the Windows server lists a stopped emulator as offline for a few seconds: wait, so a status or start after stop is right
  local i; for ((i = 0; i < 30; i++)); do emulators | grep -qx "$SERIAL" || return 0; sleep 1; done
}
stop_ours() {  # the console's `emu kill`, then the session the start made for it
  if bridge_ok; then timeout -k 5 20 adb -s "$SERIAL" emu kill >/dev/null 2>&1 || true; gone 30 && { rm -f "$PIDF"; unlisted; return 0; }; fi
  kill -TERM -- "-$opid" 2>/dev/null || kill -TERM "$opid" 2>/dev/null || true
  gone 10 || { kill -KILL -- "-$opid" 2>/dev/null || kill -KILL "$opid" 2>/dev/null || true; gone 5 || return 1; }
  rm -f "$PIDF"
}
booted() {  # waits at most $WAIT s for sys.boot_completed
  local t0=$SECONDS
  while (( SECONDS - t0 < WAIT )); do
    alive "$opid" "$ostart" || { echo "emulator.sh: the emulator ended during its boot; its log: $LOG" >&2; return 1; }
    [[ "$(timeout -k 5 10 adb -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != 1 ]] || { echo "booted in $((SECONDS - t0)) s" >&2; return 0; }
    sleep 1
  done
  echo "emulator.sh: no boot within $WAIT s; its log: $LOG" >&2; return 1
}

case "${1:-}" in
  status)
    if ours; then echo "running $SERIAL"; exit 0; fi
    if bridge_ok && other="$(emulators | head -n1)" && [[ -n "$other" ]]; then echo "running $other (not started by tools/emulator.sh)"; exit 0; fi
    echo stopped; exit 3 ;;
  start)
    bridge_ok || die "n62-adb-bridge.service is not active: fix it first (never start an adb server in WSL)"
    if ours; then echo "already started (pid $opid)" >&2; booted || die "it did not boot; tools/emulator.sh stop, then start"; echo "$SERIAL"; exit 0; fi
    [[ -r "$KVM" && -w "$KVM" ]] || die "$KVM is not writable: stop here; the owner runs: wsl -d Ubuntu-24.04 -u root -- chmod 666 /dev/kvm"
    other="$(emulators | head -n1)"; [[ -z "$other" ]] || die "$other already runs, not started by this script: one emulator at a time"
    [[ -x "$EMU" ]] || die "no emulator binary at $EMU"
    mkdir -p "$COORD"
    # A session of its own: it outlives this script, and stop signals the whole of it
    setsid "$EMU" -avd "$AVD" -port "$PORT" -no-window -no-audio -gpu swangle_indirect -no-snapshot > "$LOG" 2>&1 < /dev/null &
    opid=$!; read -r _ ostart <<<"$(proc_stat "$opid")"
    echo "$opid ${ostart:-0} $(boot_id)" > "$PIDF"
    trap 'stop_ours' EXIT; trap 'exit 143' TERM HUP INT
    booted || exit 1
    trap - EXIT TERM HUP INT
    echo "$SERIAL" ;;
  stop)
    if ! ours; then rm -f "$PIDF"; echo "nothing to stop: no emulator started by this script runs"; exit 0; fi
    stop_ours || die "the emulator (pid $opid) did not end"
    echo stopped ;;
  *) echo "usage: emulator.sh start|stop|status" >&2; exit 2 ;;
esac

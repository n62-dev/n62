#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A317 (tools/emulator.sh; the device step and tools/stay-awake.sh accept the emulator): the Android emulator on win99 as a night device.
# Sourced at the end of scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, here, script and gc. No real adb or emulator:
# fakes on PATH that answer as emulator-5554.
em="$tmp/em"; mkdir -p "$em/bin" "$em/tools" "$em/docs/shifts"; git init -q -b main "$em"
cp "$here/../tools/devlock.sh" "$em/tools/"; : > "$em/docs/shifts/brief.md"; printf 'app/node_modules\ndist\n' > "$em/.gitignore"
printf '#!/bin/sh\nmkdir -p dist && echo apk > dist/n62.apk\n' > "$em/tools/device-build.sh"
# the runner stub keeps the command line of its parent: the step's `timeout -k 60 <seconds> <runner>`
printf '#!/bin/sh\ntr "\\0" " " < /proc/$PPID/cmdline > "%s/limit"\necho "CORE DEVICE 1/1 (known 0, needs 0)"\n' "$em" > "$em/tools/core-device.sh"
limit() { awk '{print $4}' "$em/limit" 2>/dev/null || echo 0; }
chmod +x "$em/tools/"*; git -C "$em" add -A; gc "$em" init; git -C "$em" branch phase-1
git -C "$em" worktree add -q "$em/.claude/worktrees/phase-1" phase-1; mkdir -p "$em/.claude/worktrees/phase-1/app/node_modules/x"
cat > "$em/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  AC powered: ${FAKE_AC:-true}"; echo "  level: ${FAKE_LEVEL:-100}";;
  *"dumpsys window"*) echo "  isKeyguardShowing=false";;
esac
exit 0
STUB
chmod +x "$em/bin/adb"
emdev() {  # <serial> <n>: the device step in the sandbox
  (cd "$em" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$em/bin:$PATH" ANDROID_SERIAL="$1" N62_LOCK_POLL=1 timeout -k 10 200 "$script" device "$2" 2>&1)
}
# D1: the emulator on AC is not stopped by the battery rule, whatever level it reports; the step logs a CORE DEVICE line on it
out="$(FAKE_LEVEL=5 emdev emulator-5554 5)"
grep -q '^RESULT device 5: CORE DEVICE 1/1 (known 0, needs 0' <<<"$out" || fail "A317: the device step on the emulator (AC, level 5) gave no CORE DEVICE result: $out"
grep -q 'pipeline device 5: CORE DEVICE 1/1' "$em/.coord/log.md" 2>/dev/null || fail "A317: the emulator run logs no CORE DEVICE line"
# the emulator is slow (software GPU: the whole list took over 30 minutes on win99), so its runner gets more than a device's 30 minutes
(( $(limit) > 2700 )) || fail "A317: the runner on the emulator is cut off after $(limit) s"
rm -f "$em/limit"; out="$(FAKE_LEVEL=80 emdev TESTSERIAL 8)"
(( $(limit) > 120 && $(limit) <= 1800 )) || fail "A317: a real device's runner no longer has the 30 minute budget: $(limit) s: $out"
# D2: the exemption is the emulator's on AC only: a real device at level 5 is skipped, and so is an emulator not on AC
out="$(FAKE_LEVEL=5 emdev TESTSERIAL 6)"
grep -q 'DEVICE SKIPPED (battery 5 %)' <<<"$out" || fail "A317: a real device at level 5 on AC is no longer skipped: $out"
out="$(FAKE_LEVEL=5 FAKE_AC=false emdev emulator-5554 7)"
grep -q 'DEVICE SKIPPED (battery 5 %)' <<<"$out" || fail "A317: an emulator off AC at level 5 is not skipped: $out"

# stay-awake.sh: nothing is saved for an emulator and --restore has nothing to do, running or not; a real device still saves
sa="$tmp/em-stay"
out="$(PATH="$em/bin:$PATH" N62_COORD="$sa" "$here/../tools/stay-awake.sh" emulator-5554 2>&1)" || fail "A317: stay-awake on the emulator fails: $out"
[[ ! -e "$sa/devices/emulator-5554.orig" ]] || fail "A317: stay-awake saved settings of the emulator to restore"
printf '#!/bin/sh\necho "error: device not found" >&2; exit 1\n' > "$em/bin/adb-gone"; chmod +x "$em/bin/adb-gone"
mkdir -p "$em/gone" && cp "$em/bin/adb-gone" "$em/gone/adb"
for r in --restore --restore-real; do
  out="$(PATH="$em/gone:$PATH" N62_COORD="$sa" "$here/../tools/stay-awake.sh" emulator-5554 "$r" 2>&1)" && grep -q 'nothing to restore' <<<"$out" \
    || fail "A317: stay-awake $r on a stopped emulator is not 'nothing to restore' with exit 0: $out"
done
PATH="$em/bin:$PATH" N62_COORD="$sa" "$here/../tools/stay-awake.sh" TESTSERIAL >/dev/null 2>&1
[[ -e "$sa/devices/TESTSERIAL.orig" ]] || fail "A317: stay-awake no longer saves a real device's settings"

# tools/emulator.sh with a fake emulator and adb (no bridge unit: a systemctl that knows none)
ek="$tmp/em-sh"; mkdir -p "$ek/bin" "$ek/state"
cat > "$ek/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  devices*) echo "List of devices attached"; [ ! -e "$FAKE_DIR/up" ] || printf 'emulator-5554\tdevice\n'
    if [ -e "$FAKE_DIR/linger" ]; then  # the server still lists a stopped emulator, offline, for a few calls
      printf 'emulator-5554\toffline\n'; n=$(cat "$FAKE_DIR/linger"); if [ "$n" -le 1 ]; then rm -f "$FAKE_DIR/linger"; else echo $((n - 1)) > "$FAKE_DIR/linger"; fi
    fi;;
  *"getprop sys.boot_completed"*) [ ! -e "$FAKE_DIR/up" ] || [ -n "$FAKE_NOBOOT" ] || echo 1;;
  *"emu kill"*) echo "$*" >> "$FAKE_DIR/killed"; kill "$(cat "$FAKE_DIR/pid")" 2>/dev/null; rm -f "$FAKE_DIR/up"; [ -z "$FAKE_LINGER" ] || echo "$FAKE_LINGER" > "$FAKE_DIR/linger";;
esac
exit 0
STUB
cat > "$ek/bin/emulator" <<'STUB'
#!/bin/sh
echo "$*" > "$FAKE_DIR/args"; echo $$ > "$FAKE_DIR/pid"; : > "$FAKE_DIR/up"; exec sleep 300
STUB
printf '#!/bin/sh\nexit 1\n' > "$ek/bin/systemctl"; chmod +x "$ek/bin/"*; : > "$ek/kvm"
emsh() { PATH="$ek/bin:$PATH" FAKE_DIR="$ek/state" N62_COORD="$ek/coord" N62_EMULATOR="$ek/bin/emulator" N62_KVM="${KVM_FAKE:-$ek/kvm}" timeout -k 5 60 "$here/../tools/emulator.sh" "$@"; }
out="$(emsh status 2>&1)"; rc=$?
[[ $rc -eq 3 && "$out" == stopped ]] || fail "A317: emulator.sh status with no emulator: exit $rc: $out"
chmod 444 "$ek/kvm"; [[ $EUID -ne 0 ]] || KVM_FAKE="$ek/nokvm"
out="$(emsh start 2>&1)"; rc=$?
[[ $rc -ne 0 && $rc -ne 127 ]] && grep -qF 'wsl -d Ubuntu-24.04 -u root -- chmod 666 /dev/kvm' <<<"$out" || fail "A317: start with /dev/kvm not writable: exit $rc: $out"
[[ ! -e "$ek/state/pid" ]] || fail "A317: start ran the emulator without a writable /dev/kvm"
chmod 644 "$ek/kvm"; unset KVM_FAKE
out="$(emsh start 2>/dev/null)"; rc=$?
[[ $rc -eq 0 && "$out" == emulator-5554 ]] || fail "A317: start does not print the serial: exit $rc: $out"
for a in '-avd n62-api34' '-port 5554' '-no-window' '-no-audio' '-gpu swangle_indirect' '-no-snapshot'; do
  grep -qF -- "$a" "$ek/state/args" 2>/dev/null || fail "A317: the emulator is not started with $a: $(cat "$ek/state/args" 2>&1)"
done
epid="$(cat "$ek/state/pid" 2>/dev/null)"; [[ -e "$ek/coord/emulator.pid" ]] || fail "A317: no pid file under .coord/"
out="$(emsh status 2>&1)"; rc=$?
[[ $rc -eq 0 && "$out" == "running emulator-5554" ]] || fail "A317: status of a started emulator: exit $rc: $out"
out="$(FAKE_LINGER=3 emsh stop 2>&1)"; rc=$?
after="$(emsh status 2>&1)"; [[ "$after" == stopped ]] || fail "A317: right after stop, status is not 'stopped': $after"
[[ $rc -eq 0 ]] && ! kill -0 "$epid" 2>/dev/null && [[ ! -e "$ek/coord/emulator.pid" ]] || fail "A317: stop did not stop the emulator it started: exit $rc: $out"
# an emulator the script did not start is seen, never stopped, and no second one is started
: > "$ek/state/up"; rm -f "$ek/state/killed" "$ek/state/pid" "$ek/state/args"
out="$(emsh status 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'not started by tools/emulator.sh' <<<"$out" || fail "A317: status of a foreign emulator: exit $rc: $out"
emsh stop >/dev/null 2>&1; [[ ! -e "$ek/state/killed" ]] || fail "A317: stop killed an emulator it did not start"
out="$(emsh start 2>&1)"; rc=$?
[[ $rc -ne 0 && ! -e "$ek/state/args" ]] || fail "A317: start beside a foreign emulator: exit $rc: $out"
rm -f "$ek/state/up"
# no boot within the wait: exit non-zero, the started emulator is stopped again, no pid file
out="$(FAKE_NOBOOT=1 N62_EMULATOR_BOOT_WAIT=3 emsh start 2>&1)"; rc=$?
epid="$(cat "$ek/state/pid" 2>/dev/null)"
[[ $rc -ne 0 && -n "$epid" && ! -e "$ek/coord/emulator.pid" ]] && ! kill -0 "$epid" 2>/dev/null || fail "A317: a boot that never completes leaves the emulator running: exit $rc: $out"
[[ -z "$epid" ]] || kill "$epid" 2>/dev/null || true

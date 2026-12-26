#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Part of scripts/pipeline.test.sh (A290): node_modules and the device step (A47bf1, A56), owned children and signals (A54), the worker's reply and limits, the pre-flight and the Docs step (A83, A275).
# Sourced by it in order, never run alone: it uses that file's fail, tmp, here, script, gc, JOUT, pipeline_src and the sandboxes of the
# earlier parts.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || { echo "a part of scripts/pipeline.test.sh: run that" >&2; exit 2; }
# A47bf1: a start copies the phase-1 node_modules under nodemods only; a stale one takes integ, then nodemods, then host-cpu (npm ci);
# an npm ci of the phase-1 worktree (the queue's, the device build's) and a copy never overlap
node_modules_stale "$p1q/app" && fail "A47bf1: precondition: the phase-1 node_modules are stale after Q5"
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire integ owner-y 0 >/dev/null)
out="$(mqrun env N62_INTEG_WAIT=2 "$script" ron "queue task" --id N1 --branch p1/n1 --checks typecheck 2>&1)"
# grep without -q: under pipefail an early-exiting grep -q SIGPIPEs git log (rc 141) and a present commit read as missing
git -C "$mq" log p1/n1 --format=%s 2>/dev/null | grep '^work p1-n1$' >/dev/null || fail "A47bf1: a start with fresh phase-1 node_modules does not start its worker while integ is held: $out"
[[ -f "$mq/.claude/worktrees/pl-$(sed -n 's/^RESULT #\([0-9]*\) .*/\1/p' <<<"$out" | xargs printf '%03d')-n1/app/node_modules/newdep/package.json" ]] || fail "A47bf1: the fresh start did not copy phase-1's node_modules: $out"
grep -q 'N1: waiting for integ (owner-y)' "$mq/.coord/log.md" && ! grep -q 'NOT MERGED (integ lock busy for 7200 s (node_modules))' <<<"$out" || fail "A47bf1: the fresh start did not reach the queue: $out"
(cd "$mq" && tools/devlock.sh release integ owner-y >/dev/null)
grep -q 'N1: waiting for nodemods' "$mq/.coord/log.md" && fail "A47bf1: a free nodemods lock was waited for"
# nodemods held by another: a fresh start waits for it (logged) and copies nothing meanwhile
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire nodemods owner-z 0 >/dev/null)
out="$(mqrun env N62_NODEMODS_WAIT=2 "$script" ron "queue task" --id N2 --branch p1/n2 --checks typecheck 2>&1)"
git -C "$mq" log --all --format=%s | grep "^work p1-n2$" >/dev/null && fail "A47bf1: a start copied node_modules while another held nodemods: $out"
grep -q 'N2: waiting for nodemods (owner-z)' "$mq/.coord/log.md" && grep -q 'nodemods lock busy' <<<"$out" || fail "A47bf1: the nodemods wait is not logged or not named: $out"
(cd "$mq" && tools/devlock.sh release nodemods owner-z >/dev/null)
# the device step's build (build.sh runs npm ci in the phase-1 worktree) and a start's copy: one after the other
ev="$tmp/nm-events"; : > "$ev"; realcp="$(command -v cp)"
printf '#!/bin/sh\ncat "%s/.coord/locks/nodemods/owner" > "%s/build-nodemods" 2>/dev/null || echo free > "%s/build-nodemods"\necho ci-start >> "%s"; sleep 3; echo ci-end >> "%s"\nmkdir -p dist; echo apk > dist/n62.apk\n' "$mq" "$mq" "$mq" "$ev" "$ev" > "$p1q/tools/device-build.sh"
printf '#!/bin/sh\n[ "$1" = -al ] || exec "%s" "$@"\necho copy-start >> "%s"; "%s" "$@"; rc=$?; echo copy-end >> "%s"; exit $rc\n' "$realcp" "$ev" "$realcp" "$ev" > "$mq/bin/cp"; chmod +x "$mq/bin/cp"
mqrun env ANDROID_SERIAL=TESTSERIAL "$script" device 7 > "$tmp/d7.out" 2>&1 & d7=$!
for _ in $(seq 1 150); do grep -q ci-start "$ev" && break; sleep 0.2; done
mqrun "$script" ron "queue task" --id N3 --branch p1/n3 --checks typecheck > "$tmp/n3.out" 2>&1
wait "$d7"; rm -f "$mq/bin/cp"
# A56: the device step's own copy (its runner's tree) follows its npm ci under the same nodemods hold, then the start's copy
[[ "$(paste -sd' ' "$ev")" == "ci-start ci-end copy-start copy-end copy-start copy-end" ]] || fail "A47bf1: the device build's npm ci and a start's copy overlap: $(paste -sd' ' "$ev"): $(cat "$tmp/d7.out" "$tmp/n3.out")"
[[ "$(cat "$mq/build-nodemods" 2>/dev/null)" == device-7 ]] || fail "A47bf1: the device build runs without nodemods: $(cat "$mq/build-nodemods" 2>&1)"
grep -q '^RESULT #[0-9]* N3: MERGED' "$tmp/n3.out" || fail "A47bf1: the start that waited for the device build did not merge: $(cat "$tmp/n3.out")"
# stale phase-1 node_modules: the start waits for integ (the npm ci path), not just nodemods
rm -f "$p1q/app/node_modules/.package-lock.json"
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire integ owner-y 0 >/dev/null)
n0="$(wc -l < "$mq/npmci-owner")"
out="$(mqrun env N62_INTEG_WAIT=2 "$script" ron "queue task" --id N4 --branch p1/n4 --checks typecheck 2>&1)"
git -C "$mq" log --all --format=%s | grep "^work p1-n4$" >/dev/null && fail "A47bf1: a start with stale phase-1 node_modules started its worker without integ: $out"
grep -q 'N4: waiting for integ (owner-y)' "$mq/.coord/log.md" && grep -q 'integ lock busy' <<<"$out" || fail "A47bf1: a stale start does not wait for integ: $out"
(cd "$mq" && tools/devlock.sh release integ owner-y >/dev/null)
[[ "$(wc -l < "$mq/npmci-owner")" -eq "$n0" ]] || fail "A47bf1: npm ci ran in the phase-1 worktree without integ"
# stale, integ free, nodemods held by a copy: the npm ci waits for nodemods; it never runs under another's copy
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire nodemods owner-z 0 >/dev/null)
out="$(mqrun env N62_NODEMODS_WAIT=2 "$script" ron "queue task" --id N5 --branch p1/n5 --checks typecheck 2>&1)"
[[ "$(wc -l < "$mq/npmci-owner")" -eq "$n0" ]] || fail "A47bf1: npm ci in the phase-1 worktree ran while another held nodemods: $out"
grep -q 'N5: waiting for nodemods (owner-z)' "$mq/.coord/log.md" && grep -q 'nodemods lock busy' <<<"$out" || fail "A47bf1: the npm ci path does not wait for nodemods: $out"
(cd "$mq" && tools/devlock.sh release nodemods owner-z >/dev/null)
[[ ! -e "$mq/.coord/locks/nodemods" && ! -e "$mq/.coord/locks/integ" ]] || fail "A47bf1: a run left nodemods or integ held"
# the copy checks for nodemods; the order is in the header and the dry run's setup line
grep -q 'copy_node_modules without the nodemods lock' "$pipeline_src" || fail "A47bf1: copy_node_modules does not check for nodemods"
grep -q '^# Lock order: integ, then nodemods, then host-cpu' "$pipeline_src" || fail "A47bf1: the header does not state the lock order integ, nodemods, host-cpu"
grep -q '^# Lock order: integ, then nodemods, then host-cpu, everywhere, all after the pass lock' "$pipeline_src" || fail "A86: the header's lock order does not put the pass lock first"
grep -q '^setup: .*under nodemods.*integ, then nodemods, then host-cpu' <<<"$("$script" ron "$ron_pkg" --dry-run 2>&1)" || fail "A47bf1: the dry run's setup line does not state the nodemods lock and the order"
# the lock order is stated in the header; the serial time (queue entry to release) of each run is logged
grep -oE 'Q[1-4]: integ released after [0-9]+ s in the queue' "$mq/.coord/log.md" > "$tmp/serial" || true
[[ "$(wc -l < "$tmp/serial")" -eq 5 ]] || fail "A47b: not every queue entry logs its serial time: $(cat "$tmp/serial")"
echo "A47b serial times: $(sed 's/: integ released after / /; s/ s in the queue/ s/' "$tmp/serial" | paste -sd, - | sed 's/,/, /g')"

# A265: a node_modules self-link (app/node_modules/node_modules -> itself) never reaches a copy: copy_node_modules and device_tree
# unlink it in the source first and say so once in the run log; a real directory of that name inside a package is left alone
if ! declare -F nm_selflink_drop >/dev/null; then fail "A265: nm_selflink_drop is not defined in pipeline-lib.sh"; else
  sl="$tmp/selflink"; rm -rf "$sl"; mkdir -p "$sl/integ/app/node_modules/pkg/node_modules/inner" "$sl/wt/app"
  echo p > "$sl/integ/app/node_modules/pkg/package.json"; echo i > "$sl/integ/app/node_modules/pkg/node_modules/inner/package.json"
  ln -s "$sl/integ/app/node_modules" "$sl/integ/app/node_modules/node_modules"
  sl_log="$sl/run.log"; runlog() { echo "$*" >> "$sl_log"; }
  sl_die() { echo "die: $*" >&2; return 1; }
  # copy_node_modules is pipeline.sh's own function: taken from its text, with this test's integ, die and lock flag
  ( eval "$(sed -n '/^copy_node_modules() {/,/^}/p' "$pipeline_src")"
    die() { sl_die "$@"; exit 1; }; integ="$sl/integ"; nodemods_held=1
    copy_node_modules "$sl/wt" ) || fail "A265: copy_node_modules failed on a tree holding a self-link"
  [[ -f "$sl/wt/app/node_modules/pkg/package.json" ]] || fail "A265: the copy lacks the package"
  [[ ! -e "$sl/wt/app/node_modules/node_modules" && ! -L "$sl/wt/app/node_modules/node_modules" ]] || fail "A265: the copy holds the self-link"
  [[ ! -L "$sl/integ/app/node_modules/node_modules" ]] || fail "A265: the source keeps the self-link"
  [[ "$(grep -c 'unlinked the self-link' "$sl_log" 2>/dev/null)" -eq 1 ]] || fail "A265: the run log has not one line about the unlink: $(cat "$sl_log" 2>/dev/null)"
  [[ -f "$sl/wt/app/node_modules/pkg/node_modules/inner/package.json" && -f "$sl/integ/app/node_modules/pkg/node_modules/inner/package.json" ]] || fail "A265: a real node_modules inside a package was touched"
  # device_tree, with the link back in the source
  ln -s "$sl/integ/app/node_modules" "$sl/integ/app/node_modules/node_modules"
  git -C "$sl/integ" init -q -b main; echo t > "$sl/integ/tracked"; git -C "$sl/integ" add tracked; gc "$sl/integ" init
  nodemods_held=1; : > "$sl_log"
  device_tree "$sl/integ" "$(git -C "$sl/integ" rev-parse HEAD)" "$sl/dev" >/dev/null 2>&1 || fail "A265: device_tree failed on a tree holding a self-link"
  [[ -f "$sl/dev/app/node_modules/pkg/package.json" && ! -L "$sl/dev/app/node_modules/node_modules" && ! -L "$sl/integ/app/node_modules/node_modules" ]] || fail "A265: device_tree copied the self-link or left it in the source"
  [[ -f "$sl/dev/app/node_modules/pkg/node_modules/inner/package.json" ]] || fail "A265: device_tree lost a real node_modules inside a package"
  [[ "$(grep -c 'unlinked the self-link' "$sl_log")" -eq 1 ]] || fail "A265: device_tree: the run log has not one line about the unlink"
  nodemods_held=0; unset -f runlog
fi
grep -q 'ln -sT "$wt/app/node_modules" "$scratch/app/node_modules"' "$here/pipeline-redfirst.sh" || fail "A265: red-first's scratch link is not made with ln -sT"

# A51: a timing rerun waits for a quiet host: 1-minute load under half of nproc, checked every 15 s, at most 600 s, then reruns anyway
declare -F quiet_wait >/dev/null || fail "A51: quiet_wait is not defined in pipeline-lib.sh"
if declare -F quiet_wait >/dev/null; then
  ql="$tmp/loadavg"; printf '9.50 8.00 7.00 3/900 12345\n' > "$ql"
  qenv() { N62_NPROC=16 N62_LOADAVG_FILE="$ql" N62_QUIET_EVERY=1 N62_QUIET_MAX="$1" "${@:2}"; }
  # already quiet: no wait, the load is logged
  printf '3.10 5.00 6.00 1/900 1\n' > "$ql"
  out="$(qenv 600 quiet_wait)"; rc=$?
  [[ $rc -eq 0 ]] && grep -q 'load 3.10' <<<"$out" && ! grep -q 'waiting' <<<"$out" || fail "A51: a quiet host (3.10 of 16) is waited for: $out"
  # exactly half is not under half
  printf '8.00 5.00 6.00 1/900 1\n' > "$ql"
  t0=$SECONDS; out="$(qenv 2 quiet_wait)"
  grep -q 'rerunning anyway' <<<"$out" && grep -q 'load 8.00' <<<"$out" || fail "A51: a load of exactly nproc/2 counts as quiet: $out"
  # busy at first, quiet after a moment: the wait ends early and logs the wait and the load
  printf '12.00 9.00 7.00 5/900 1\n' > "$ql"; ( sleep 2; printf '2.00 9.00 7.00 1/900 1\n' > "$ql" ) &
  t0=$SECONDS; out="$(qenv 30 quiet_wait)"; dt=$((SECONDS - t0)); wait
  [[ $dt -lt 15 ]] && grep -q 'load 12.00' <<<"$out" && grep -q 'quiet after' <<<"$out" && grep -q 'load 2.00' <<<"$out" || fail "A51: the wait did not end when the load fell (${dt} s): $out"
  # never quiet: gives up after the limit and reruns anyway
  printf '14.00 9.00 7.00 5/900 1\n' > "$ql"
  t0=$SECONDS; out="$(qenv 3 quiet_wait)"; rc=$?; dt=$((SECONDS - t0))
  [[ $rc -eq 0 && $dt -ge 3 && $dt -lt 15 ]] && grep -q 'rerunning anyway' <<<"$out" || fail "A51: a busy host is not given up after the limit (rc $rc, ${dt} s): $out"
  # an unreadable load file never blocks the rerun
  out="$(N62_NPROC=16 N62_LOADAVG_FILE="$tmp/none" N62_QUIET_EVERY=1 N62_QUIET_MAX=3 quiet_wait)"; rc=$?
  [[ $rc -eq 0 ]] || fail "A51: an unreadable load file fails quiet_wait: $out"
fi
# rerun_timing waits first (golden, vitest and e2e alike), and the wait goes to the run log
sed -n '/^rerun_timing() {/,/^}/p' "$pipeline_src" | grep -q 'quiet_wait' || fail "A51: rerun_timing does not call quiet_wait"
grep -q 'runlog' <(sed -n '/^rerun_timing() {/,/^}/p' "$pipeline_src") || fail "A51: rerun_timing does not log the wait to the run log"

# A56: the device runner reads its own tree (the built sha's files, node_modules hard-linked under nodemods), never the phase-1 worktree
out="$(ANDROID_SERIAL=TESTSERIAL "$script" device 7 --dry-run 2>&1)"
grep -qF 'cp -al '"$integ"'/app/node_modules ' <<<"$out" && grep -qE '\.tasks/device-7/tree/app/node_modules' <<<"$out" || fail "A56: the dry run does not name the run's own node_modules copy: $out"
grep -E 'core-device\.sh' <<<"$out" | grep -qE '\.tasks/device-7/tree/tools/core-device\.sh' || fail "A56: the dry run's runner is not the run's own tree: $out"
sb7="$tmp/sb7"; mkdir -p "$sb7/bin" "$sb7/tools" "$sb7/docs/shifts"; git init -q -b main "$sb7"
cp "$sb/tools/devlock.sh" "$sb7/tools/"; : > "$sb7/docs/shifts/brief.md"; printf 'node_modules/\ndist/\n' > "$sb7/.gitignore"
printf '#!/bin/sh\nmkdir -p app/node_modules/x dist && echo apk > dist/n62.apk\n' > "$sb7/tools/device-build.sh"
cat > "$sb7/tools/core-device.sh" <<'STUB'
#!/bin/sh
d="$(cd "$(dirname "$0")/.." && pwd)"; echo "$d" > "$SB7/runner-dir"
[ -d "$d/app/node_modules/x" ] || { echo "no node_modules in $d/app"; exit 1; }
[ -z "$SB7_FAIL" ] || exit 1
echo "CORE DEVICE 1/1 (known 0, needs 0)"
STUB
cat > "$sb7/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  level: 80";;
  *"dumpsys window"*) echo "  isKeyguardShowing=false";;
  *install*) rm -rf "$SB7/.claude/worktrees/phase-1/app/node_modules";;   # the other lane's npm ci, mid-step
esac
exit 0
STUB
chmod +x "$sb7/bin/adb" "$sb7/tools/"*; git -C "$sb7" add -A; gc "$sb7" init; git -C "$sb7" branch phase-1
sb7run() { (cd "$sb7" && env -u N62_COORD SB7="$sb7" ANDROID_SERIAL=TESTSERIAL PATH="$sb7/bin:$PATH" "$script" device "$@" 2>&1); }
out="$(sb7run 7)"
grep -q '^RESULT device 7: CORE DEVICE 1/1 ' <<<"$out" || fail "A56: node_modules removed from the phase-1 worktree after the build: the runner did not get its modules: $out"
[[ "$(cat "$sb7/runner-dir" 2>/dev/null)" == "$sb7/.tasks/device-7/tree" ]] || fail "A56: the runner ran from $(cat "$sb7/runner-dir" 2>/dev/null), not .tasks/device-7/tree"
[[ ! -e "$sb7/.tasks/device-7/tree" ]] || fail "A56: the runner's tree is left after a CORE DEVICE line"
out="$(SB7_FAIL=1 sb7run 8)"
grep -q 'DEVICE SKIPPED (runner gave no CORE DEVICE line' <<<"$out" && [[ -d "$sb7/.tasks/device-8/tree/app/node_modules/x" ]] || fail "A56: a failed runner does not keep its tree: $out"
# core-device.sh never downloads: npx --no-install, and a missing Playwright stops at once with a clear line
cd8="$tmp/cd8"; mkdir -p "$cd8/tools" "$cd8/app/node_modules/.bin" "$cd8/bin"; cp "$here/../tools/core-device.sh" "$cd8/tools/"
printf '#!/bin/sh\nexit 0\n' > "$cd8/tools/devlock.sh"; cp "$cd8/tools/devlock.sh" "$cd8/tools/stay-awake.sh"; cp "$cd8/tools/devlock.sh" "$cd8/app/node_modules/.bin/playwright"
cp "$sb7/bin/adb" "$cd8/bin/"; printf '#!/bin/sh\necho "$*" > "%s/npx-args"\necho "CORE DEVICE 1/1 (known 0, needs 0)"\n' "$cd8" > "$cd8/bin/npx"; printf '#!/bin/sh\nexit 0\n' > "$cd8/bin/python3"
chmod +x "$cd8/tools/"* "$cd8/bin/"* "$cd8/app/node_modules/.bin/playwright"
ANDROID_SERIAL=TESTSERIAL PATH="$cd8/bin:$PATH" "$cd8/tools/core-device.sh" >/dev/null 2>&1
grep -q '^--no-install playwright test ' "$cd8/npx-args" 2>/dev/null || fail "A56: core-device.sh calls npx without --no-install: $(cat "$cd8/npx-args" 2>/dev/null)"
rm -f "$cd8/npx-args" "$cd8/app/node_modules/.bin/playwright"
out="$(ANDROID_SERIAL=TESTSERIAL PATH="$cd8/bin:$PATH" "$cd8/tools/core-device.sh" 2>&1)"; rc=$?
[[ $rc -ne 0 && ! -e "$cd8/npx-args" ]] && grep -q 'no Playwright in .*app/node_modules' <<<"$out" || fail "A56: a missing Playwright does not stop core-device.sh at once (rc $rc): $out"

# A54: a HEAD that moves during a census run drops that run (it is neither clean nor flaky) and ends the census
rm -rf "$fk/.tasks"/flakes-*; echo 0 > "$fk/cnt"
out="$(FAKE_MOVE=1 fkrun "$fk/fakev.sh")"
grep -q 'FLAKES 7: ABORTED (HEAD moved during run 2' <<<"$out" || fail "A54: a census run during which HEAD moved is not dropped: $out"
grep -q 'vitest 1 of 5 runs clean, e2e 1 of 5' <<<"$out" || fail "A54: the dropped run is counted: $out"

# A54: the pipeline owns its children. A run killed (TERM, HUP, an outer timeout) during a check releases integ and host-cpu only
# after the check's child has exited, and leaves no child (the stub check starts `timeout 900 sleep`, which moves itself into its own
# process group, as the real checks do).
sbk="$tmp/sbk"; mkdir -p "$sbk/bin" "$sbk/tools" "$sbk/docs/shifts" "$sbk/app/node_modules/x"; git init -q -b main "$sbk"
cat > "$sbk/tools/devlock.sh" <<'STUB'
#!/bin/sh
echo "$1 $2 $3 started=$([ -e "$SBK/child.pid" ] && echo y || echo n) exited=$([ -e "$SBK/child-exited" ] && echo y || echo n)" >> "$SBK/locks.log"
exit 0
STUB
cat > "$sbk/bin/npm" <<'STUB'
#!/bin/sh
case "$*" in
  ci*) mkdir -p node_modules/x; exit 0;;
  *typecheck*) echo $$ > "$SBK/child.pid"; trap 'sleep 1; touch "$SBK/child-exited"; exit 0' TERM HUP INT; timeout 900 sleep 6001 & wait;;
esac
exit 0
STUB
cp "$sb/bin/claude" "$sbk/bin/"; chmod +x "$sbk/tools/devlock.sh" "$sbk/bin/"*; : > "$sbk/docs/shifts/brief.md"; echo t > "$sbk/app/keep"
git -C "$sbk" add -A; gc "$sbk" init; git -C "$sbk" branch phase-1
killcase() {  # <id> <TERM|HUP|timeout> [<sandbox> <sleep marker> <GIAC_OUT> <checks>]: the check case by default; K4-K6 kill an engine build
  local kid="$1" how="$2" sbk="${3:-$sbk}" mark="${4:-6001}" gout="${5-$sbk/engine}" chk="${6:-typecheck}" p i rc=0 bad
  rm -f "$sbk/child.pid" "$sbk/child-exited" "$sbk/locks.log"; : > "$sbk/locks.log"
  if [[ "$how" == timeout ]]; then
    (cd "$sbk" && PATH="$sbk/bin:$PATH" SBK="$sbk" GIAC_OUT="$gout" timeout -k 20 12 "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks "$chk" > "$sbk/out-$kid" 2>&1) & p=$!
  else
    (cd "$sbk" && PATH="$sbk/bin:$PATH" SBK="$sbk" GIAC_OUT="$gout" exec "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks "$chk" > "$sbk/out-$kid" 2>&1) & p=$!
    for i in $(seq 1 300); do [[ -e "$sbk/child.pid" ]] && break; sleep 0.1; done
    kill "-$how" "$p" 2>/dev/null
  fi
  wait "$p" || rc=$?
  [[ -e "$sbk/child.pid" ]] || fail "A54: $how: the stub check never started: $(tail -n 3 "$sbk/out-$kid" 2>/dev/null)"
  [[ "$how" != timeout || $rc -eq 124 ]] || fail "A54: the outer timeout did not end the run with 124 (rc $rc)"
  bad="$(grep -E '^release .* started=y exited=n' "$sbk/locks.log" || true)"
  [[ -z "$bad" ]] || fail "A54: $how: a lock was released while the check's child still ran: $(tr '\n' ';' <<<"$bad")"
  grep -q '^release host-cpu .* started=y exited=y' "$sbk/locks.log" || fail "A54: $how: host-cpu was not released after the child exited: $(tr '\n' ';' < "$sbk/locks.log")"
  grep -q '^release integ .* started=y exited=y' "$sbk/locks.log" || fail "A54: $how: integ was not released after the child exited: $(tr '\n' ';' < "$sbk/locks.log")"
  [[ "$(ps -eo args | grep -c "[s]leep $mark")" -eq 0 ]] || { fail "A54: $how: a child of the check is left"; pkill -f "sleep $mark" || true; }
}
killcase K1 TERM; killcase K2 HUP; killcase K3 timeout
# the engine build is such a child too (a managed engine: GIAC_OUT unset; the stub build-wasm.sh sleeps in a `timeout` group of its own);
# it runs in the main shell under host_cpu_take, so the signal is not held back and host-cpu is dropped after the build has exited
sbe="$tmp/sbe"; mkdir -p "$sbe/bin" "$sbe/tools" "$sbe/docs/shifts" "$sbe/app/node_modules/x" "$sbe/engine/giac/patches"; git init -q -b main "$sbe"
cp "$sbk/tools/devlock.sh" "$sbe/tools/"; cp "$sb/bin/claude" "$sb/bin/npm" "$sbe/bin/"; : > "$sbe/docs/shifts/brief.md"; echo t > "$sbe/app/keep"
printf '#!/bin/sh\necho $$ > "$SBK/child.pid"; trap '"'"'sleep 1; touch "$SBK/child-exited"; exit 0'"'"' TERM HUP INT; timeout 900 sleep 6002 & wait\n' > "$sbe/engine/giac/build-wasm.sh"
chmod +x "$sbe/engine/giac/build-wasm.sh" "$sbe/bin/"*; git -C "$sbe" add -A; gc "$sbe" init; git -C "$sbe" branch phase-1
killcase K4 TERM "$sbe" 6002 "" none; killcase K5 HUP "$sbe" 6002 "" none; killcase K6 timeout "$sbe" 6002 "" none

# A54f1: a TERM (or the outer timeout) during a lock wait ends the run at once: the trap is not held back by a foreground devlock
# acquire. The stub devlock holds integ and blocks host-cpu (its first try, wait 0, is busy; the waiting one sleeps 300 s).
sbw="$tmp/sbw"; mkdir -p "$sbw/bin" "$sbw/tools" "$sbw/docs/shifts" "$sbw/app/node_modules/x"; git init -q -b main "$sbw"
cat > "$sbw/tools/devlock.sh" <<'STUB'
#!/bin/sh
echo "$1 $2 $3" >> "$SBW/locks.log"
if [ "$1" = acquire ] && [ "$2" = host-cpu ]; then
  if [ "${4:-0}" = 0 ]; then exit 1; fi
  touch "$SBW/waiting"; exec sleep 6003
fi
exit 0
STUB
cp "$sbk/bin/claude" "$sbw/bin/"; printf '#!/bin/sh\n[ "$1" = ci ] && mkdir -p node_modules/x\nexit 0\n' > "$sbw/bin/npm"
chmod +x "$sbw/tools/devlock.sh" "$sbw/bin/"*; : > "$sbw/docs/shifts/brief.md"; echo t > "$sbw/app/keep"
git -C "$sbw" add -A; gc "$sbw" init; git -C "$sbw" branch phase-1
waitcase() {  # <id> <TERM|timeout>
  local kid="$1" how="$2" p i rc=0 t0=$SECONDS
  rm -f "$sbw/waiting" "$sbw/locks.log"; : > "$sbw/locks.log"
  if [[ "$how" == timeout ]]; then
    (cd "$sbw" && PATH="$sbw/bin:$PATH" SBW="$sbw" GIAC_OUT="$sbw/engine" timeout -k 20 8 "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks typecheck > "$sbw/out-$kid" 2>&1) & p=$!
  else
    (cd "$sbw" && PATH="$sbw/bin:$PATH" SBW="$sbw" GIAC_OUT="$sbw/engine" exec "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks typecheck > "$sbw/out-$kid" 2>&1) & p=$!
    for i in $(seq 1 300); do [[ -e "$sbw/waiting" ]] && break; sleep 0.1; done
    t0=$SECONDS; kill -TERM "$p" 2>/dev/null
  fi
  for i in $(seq 1 150); do kill -0 "$p" 2>/dev/null || break; sleep 0.2; done  # at most 30 s; a run still alive then is killed
  if kill -0 "$p" 2>/dev/null; then fail "A54f1: $how: the run is still alive 30 s after the signal"; pkill -KILL -P "$p" 2>/dev/null; kill -KILL "$p" 2>/dev/null; fi
  wait "$p" || rc=$?
  [[ -e "$sbw/waiting" ]] || fail "A54f1: $how: the run never blocked in the host-cpu wait: $(tail -n 3 "$sbw/out-$kid" 2>/dev/null)"
  (( SECONDS - t0 <= 30 )) || fail "A54f1: $how: the run took $((SECONDS - t0)) s to end during a lock wait"
  [[ "$how" != timeout || $rc -eq 124 ]] || fail "A54f1: the outer timeout did not end the run with 124 (rc $rc)"
  grep -q '^release integ ' "$sbw/locks.log" || fail "A54f1: $how: release integ was not logged: $(tr '\n' ';' < "$sbw/locks.log")"
  [[ "$(ps -eo args | grep -c "[s]leep 6003")" -eq 0 ]] || { fail "A54f1: $how: the waiting acquire is left"; pkill -f "sleep 6003" || true; }
}
waitcase W1 TERM; waitcase W2 timeout

# A54: the device step builds under host-cpu, taken after integ and nodemods, with build.sh's own lock off
sb9="$tmp/sb9"; mkdir -p "$sb9/bin" "$sb9/tools" "$sb9/docs/shifts"; git init -q -b main "$sb9"
cp "$sbk/tools/devlock.sh" "$sb9/tools/"; cp "$sb7/tools/core-device.sh" "$sb9/tools/"; cp "$sb7/bin/adb" "$sb9/bin/"
: > "$sb9/docs/shifts/brief.md"; printf 'node_modules/\ndist/\n' > "$sb9/.gitignore"
printf '#!/bin/sh\necho "BUILD NO_LOCK=${NO_LOCK:-}" >> "$SBK/locks.log"\nmkdir -p app/node_modules/x dist && echo apk > dist/n62.apk\n' > "$sb9/tools/device-build.sh"
sed -i '/install\*/d' "$sb9/bin/adb"; chmod +x "$sb9/bin/adb" "$sb9/tools/"*; git -C "$sb9" add -A; gc "$sb9" init; git -C "$sb9" branch phase-1
: > "$sbk/locks.log"; rm -f "$sbk/child.pid" "$sbk/child-exited"
out="$(cd "$sb9" && env -u N62_COORD SB7="$sb9" SBK="$sbk" ANDROID_SERIAL=TESTSERIAL PATH="$sb9/bin:$PATH" "$script" device 9 2>&1)"
got="$(grep -E '^(acquire|release) (integ|nodemods|host-cpu) device-9|^BUILD' "$sbk/locks.log" | sed -E 's/ started=.*//; s/ device-9//' | paste -sd, -)"
want='acquire integ,acquire nodemods,acquire host-cpu,BUILD NO_LOCK=1,release host-cpu,release nodemods,release integ'
[[ "$got" == "$want" ]] || fail "A54: the device build is not under host-cpu inside integ and nodemods with NO_LOCK=1: got '$got', want '$want'; $out"

# A55: a run with no package file stops before the worker; a worker that questions its own task stops before the audit; the two idle shell tests are run
nopkg() { env -u N62_ALLOW_UNPACKAGED_IDS "$script" "$@" 2>&1; }
# (a) A46's call shape: a task text, --id of a package's shape, no docs/shifts/packages/<ID>.md on phase-1
out="$(nopkg annabell "Annabell, A9998: some task text" --id A9998 --dry-run)"; rc=$?
grep -qE '^RESULT #[0-9]+ A9998: NOT MERGED \(no package file for A9998\)$' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: a task text with a package's id and no package file is not stopped (rc $rc): $out"
grep -q '^DRY RUN' <<<"$out" && fail "A55: the run with no package file got past the guard: $out"
out="$(nopkg annabell "x" --id A9998b --branch p1/annabell-x --dry-run)"; rc=$?
grep -qF 'NOT MERGED (no package file for A9998b)' <<<"$out" || fail "A55: an id with a letter suffix is not guarded: $out"
# (b) a pass's FIX line: the id ends in f<n>, the branch is the package's own
for fixid in R82f2 G112f1 A47bf1; do
  out="$(nopkg ron "FIX: the audit found x" --id "$fixid" --branch p1/ron-x --dry-run)"; rc=$?
  [[ $rc -eq 0 ]] && grep -q "DRY RUN: pipeline run [0-9]*, package $fixid," <<<"$out" || fail "A55: the FIX id $fixid is stopped (rc $rc): $out"
done
# (c) a task text with no --id; an id that is not a package's shape
out="$(nopkg ron "free text, no id" --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'package task,' <<<"$out" || fail "A55: a task text with no --id is stopped (rc $rc): $out"
out="$(nopkg ron "free text" --id probe-1 --dry-run)"; rc=$?
[[ $rc -eq 0 ]] || fail "A55: an id that is not a package's shape is stopped (rc $rc): $out"
# (d) a package id with its file: by the id alone, and a text run for an existing package
out="$(nopkg ron "$ron_pkg" --id "$ron_pkg" --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q "package $ron_pkg," <<<"$out" || fail "A55: a package id with its file is stopped (rc $rc): $out"
out="$(nopkg ron "task text for an existing package" --id "$ron_pkg" --branch p1/ron-y --dry-run)"; rc=$?
[[ $rc -eq 0 ]] || fail "A55: a text run for a package that has its file is stopped (rc $rc): $out"
# the sandbox: the guard also stops a real (not dry) run, with a run number, a log line and no worker
sb10="$tmp/sb10"; mkdir -p "$sb10/bin" "$sb10/tools" "$sb10/docs/shifts" "$sb10/app/node_modules/x"; git init -q -b main "$sb10"
cp "$sb/tools/devlock.sh" "$sb10/tools/"; cp "$sb/bin/npm" "$sb10/bin/"; : > "$sb10/docs/shifts/brief.md"; echo t > "$sb10/app/keep"
cat > "$sb10/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo audited >> "$SB10/audit-called"; echo APPROVED;;
  *) echo "worker called" >> "$SB10/worker-called"; echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; printf '%s\n' "$SB_REPLY"; [ -z "$SB_SLEEP" ] || sleep "$SB_SLEEP"; exit "${SB_EXIT:-0}";;
esac
STUB
chmod +x "$sb10/bin/claude"; git -C "$sb10" add -A; gc "$sb10" init; git -C "$sb10" branch phase-1
sb10run() { (cd "$sb10" && env -u N62_ALLOW_UNPACKAGED_IDS PATH="$sb10/bin:$PATH" SB10="$sb10" GIAC_OUT="$sb10/engine" "$script" "$@" 2>&1); }
out="$(sb10run annabell "task text" --id A46 --branch p1/annabell-a46 --checks none)"; rc=$?
grep -qE '^RESULT #1 A46: NOT MERGED \(no package file for A46\)$' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: the sandbox run with no package file is not stopped (rc $rc): $out"
[[ ! -e "$sb10/worker-called" ]] || fail "A55: the worker ran although the package file is missing"
grep -q 'pipeline #1 A46: NOT MERGED (no package file for A46)' "$sb10/.coord/log.md" || fail "A55: the stop is not logged"
# (e) the worker questions its own task (the text of .coord/log.md:4248)
rm -f "$sb10/worker-called"
export SB_REPLY='- **Open question:** please regenerate the bundle with the A46 block. Branch `p1/annabell-imestate` suggests an IME-state package.'
out="$(sb10run annabell "task text" --id probe-e1 --branch p1/annabell-e1 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e1: NOT MERGED \(the worker questioned its task' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: a worker that asks for the bundle to be regenerated is not stopped (rc $rc): $out"
[[ ! -e "$sb10/audit-called" ]] || fail "A55: the audit ran after the worker questioned its task"
export SB_REPLY=$'Last commit abc1234; done.\nOpen question: Needs the user: should Enter in Num refill the line? Default kept (decisions.md).'
out="$(sb10run annabell "task text" --id probe-e2 --branch p1/annabell-e2 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e2: APPROVED, not merged' <<<"$out" && [[ $rc -eq 0 ]] || fail "A55: an Open question that is a 'Needs the user' item stops the run (rc $rc): $out"
[[ -e "$sb10/audit-called" ]] || fail "A55: the audit did not run for a run whose open question is a Needs-the-user item"
# A146: a worker killed at its 4-hour limit (timeout's 124; 137 after its KILL) ends the run: it is not logged as done, and no audit
# and no fix round follow (run 951: 24 of 30 shards measured, "worker done", then a fix round that would have measured again)
rm -f "$sb10/audit-called"; export SB_REPLY='' SB_EXIT=124
out="$(sb10run annabell "task text" --id probe-e3 --branch p1/annabell-e3 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e3: NOT MERGED \(the worker reached the 4-hour limit; branch p1/annabell-e3, worktree ' <<<"$out" && [[ $rc -eq 1 ]] || fail "A146: a worker at its 4-hour limit does not end the run (rc $rc): $out"
[[ ! -e "$sb10/audit-called" ]] || fail "A146: the audit ran after the worker reached its limit"
grep -q 'probe-e3: NOT MERGED (the worker reached the 4-hour limit); branch p1/annabell-e3 kept at ' "$sb10/.coord/log.md" || fail "A146: the limit is not logged"
grep -q 'probe-e3: worker done' "$sb10/.coord/log.md" && fail "A146: a worker at its limit is logged as done"
git -C "$sb10" show-ref --verify --quiet refs/heads/p1/annabell-e3 || fail "A146: the branch of a worker at its limit is not kept"
export SB_EXIT=137
out="$(sb10run annabell "task text" --id probe-e4 --branch p1/annabell-e4 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e4: NOT MERGED \(the worker was killed \(claude exit 137\); branch ' <<<"$out" && [[ $rc -eq 1 ]] || fail "A146: a killed worker does not end the run (rc $rc): $out"
export SB_EXIT=1 SB_REPLY='Last commit abc1234; done.'  # any other exit goes on as before
out="$(sb10run annabell "task text" --id probe-e5 --branch p1/annabell-e5 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e5: APPROVED, not merged' <<<"$out" && [[ $rc -eq 0 ]] || fail "A146: a worker with another exit code is stopped (rc $rc): $out"
unset SB_EXIT
grep -q 'agent_cut "worker of fix round $rounds"' "$pipeline_src" || fail "A146: a fix round's worker at its limit is not checked"
[[ "$(grep -c '\$time_note \$no_wait Reply in at most five lines' "$pipeline_src")" -eq 2 ]] || fail "A146: the worker and the fix prompt do not both name the 4-hour limit"
unset SB_REPLY
# A147: a long worker logs "worker alive" every N62_HEARTBEAT_SECONDS (default 1800), until it ends; the pipeline's own loop (kill -0), no pgrep
export SB_REPLY='Last commit abc1234; done.' SB_SLEEP=6 N62_HEARTBEAT_SECONDS=2
out="$(sb10run annabell "task text" --id probe-h1 --branch p1/annabell-h1 --checks none --no-merge)"; rc=$?
unset SB_SLEEP N62_HEARTBEAT_SECONDS
hb="$(grep -E 'pipeline #[0-9]+ probe-h1: worker alive ' "$sb10/.coord/log.md")"
[[ "$(wc -l <<<"$hb")" -ge 2 && -n "$hb" ]] || fail "A147: a worker running 6 s with a 2 s heartbeat logs fewer than 2 'worker alive' lines: $hb"
grep -qvE '^- [0-9:]+ (\[[ABC]\] )?pipeline #[0-9]+ probe-h1: worker alive [0-9]+ min; last commit ([0-9a-f]+ [0-9]+ min ago|none); reply [0-9]+ kB$' <<<"$hb" && fail "A147: a 'worker alive' line has the wrong form: $hb"
echo "$hb" | head -n1 | sed 's/^/    heartbeat line from the sandbox: /' >&2
ha="$(grep -n 'probe-h1: worker alive ' "$sb10/.coord/log.md" | tail -n1 | cut -d: -f1)"; hd="$(grep -n 'probe-h1: worker done' "$sb10/.coord/log.md" | cut -d: -f1)"
[[ -n "$ha" && -n "$hd" && "$ha" -lt "$hd" ]] || fail "A147: a 'worker alive' line comes after the worker ended ($ha, done $hd)"
grep -q 'probe-h1: worker alive' <<<"$(sed -n "$hd,\$p" "$sb10/.coord/log.md")" && fail "A147: the heartbeat goes on after the worker ended"
grep -qE '^RESULT #[0-9]+ probe-h1: APPROVED, not merged' <<<"$out" || fail "A147: a worker with a heartbeat does not finish as before (rc $rc): $out"
unset SB_REPLY
grep -q 'pgrep' <(sed -n '/^agent_end()/,/^}/p' "$pipeline_src") && fail "A147: agent_end's heartbeat uses pgrep"
# the reply check itself
printf 'x\nOpen question: the package file is missing from the bundle\n' > "$tmp/q-a"; printf 'Open questions: Needs the user: use x or y?\n' > "$tmp/q-b"; printf 'done, no questions\n' > "$tmp/q-c"
printf -- '- Open question: the task text is empty, please resend the spec\n' > "$tmp/q-d"
task_questioned "$tmp/q-a" && task_questioned "$tmp/q-d" || fail "A55: task_questioned misses a worker that says its task is missing"
printf 'Open question: the spec says empty list → what should Ans show?\nOpen question: the task wants an empty state; which wording?\n' > "$tmp/q-e"
printf 'Last commit abc.\nOpen questions:\n- please regenerate the bundle with the A46 block\n\nOther text\n' > "$tmp/q-f"
printf 'Open questions:\n- Needs the user: use x or y?\n- the spec is fine\n\nplease regenerate the bundle (not a question)\n' > "$tmp/q-g"
task_questioned "$tmp/q-e" && fail "A55: task_questioned stops an Open question about a maths spec that says empty"
task_questioned "$tmp/q-f" || fail "A55: task_questioned misses a bullet under an Open questions heading"
task_questioned "$tmp/q-g" && fail "A55: task_questioned reads past the blank line after the heading, or stops a Needs-the-user bullet"
task_questioned "$tmp/q-b" && fail "A55: task_questioned stops a Needs-the-user question"
task_questioned "$tmp/q-c" && fail "A55: task_questioned stops a reply with no question"
# A64 (vg-5): an ordinary remark never fires; a request, a missing task or a "not done" status does (the review's probe at `fb1a252e`)
a64q() { printf '%s\n' "$@" > "$tmp/q-a64"; task_questioned "$tmp/q-a64"; }
a64q 'Last commit 1a2b3c4, done.' 'Open questions: the spec block is wrong about the cap (600 s; the code has 1200 s); I followed the code' && fail "A64: 'the spec block is wrong about Y; I followed Z' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: the package file is missing a test name for c63; I used core-c63' && fail "A64: 'the package file is missing a test name' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: none' 'Note: the task text was incomplete on the label wording; I took the brief'"'"'s' && fail "A64: a remark after 'Open questions: none' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: none' '- the task text is missing (I used the brief)' && fail "A64: a line after 'Open questions: none' is read as an open question"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: x or y? (default x)' 'Note: the task text was incomplete on the label wording' && fail "A64: a Note: field after the open questions is read as one"
a64q 'Last commit 1a2b3c4; done. Not done: step 3 (lo-11 waits for the owner).' 'Open questions: none' && fail "A64: a 'Not done:' list fires as a not-done status"
a64q '**Not done:** none' 'Open questions: none' && fail "A64: '**Not done:** none' fires"
a64q 'Last commit 1a2b3c4, NOT done.' 'Open questions: my task block is missing (bundle has no A46 section)' || fail "A64: 'my task block is missing' does not fire"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: my task block is missing' || fail "A64: 'my task block is missing' alone does not fire"
a64q 'Last commit 1a2b3c4.' 'Open questions: please resend the bundle' || fail "A64: 'please resend the bundle' does not fire"
a64q 'Last commit 1a2b3c4, not done.' 'Open questions: none' || fail "A64: a reply whose done field says not done does not fire"
a64q 'Last commit: 1a2b3c4' 'Done or not done: not done (the probe needs a device)' 'Open questions: none' || fail "A64: 'Done or not done: not done' does not fire"
a64q 'Last commit: 1a2b3c4' 'Done or not done: done' 'Open questions: none' && fail "A64: 'Done or not done: done' fires"
a64q 'Last commit abc. Not done in full: the Teal gallery shots are unchecked.' 'Open questions: none' && fail "A64f1: 'Not done in full: x' fires"
a64q 'Last commit abc.' '- **Not done** in full: x' 'Open questions: none' && fail "A64f1: '- **Not done** in full: x' fires"
a64q 'Last commit abc, NOT done' 'Open questions: none' || fail "A64f1: 'Last commit abc, NOT done' (end of line) does not fire"
# A131: a "Not done, …" list item (a colon later) is a list; "not done, step 2 needs a device" after the commit is the status
a64q 'Last commit abc.' 'Not done, same as phase-1: the gallery shots are out of scope.' 'Open questions: none' && fail "A131: 'Not done, same as phase-1: …' fires"
a64q 'Last commit abc.' '- **Not done, step 2:** the device probe needs the tablet.' 'Open questions: none' && fail "A131: '- **Not done, step 2:** …' fires"
a64q 'Last commit abc, not done, step 2 needs a device' 'Open questions: none' || fail "A131: 'Last commit abc, not done, step 2 needs a device' does not fire"
a64q 'Not done, step 2: x' 'Last commit abc, NOT done' 'Open questions: none' || fail "A131: a list item before a real not-done status hides it"
a64q 'Open questions: the bundle has no A64 section' || fail "A64: 'the bundle has no A64 section' does not fire"
[[ "$(task_question_line "$tmp/q-a64")" == 'Open questions: the bundle has no A64 section' ]] || fail "A64: task_question_line does not print the line that fired: $(task_question_line "$tmp/q-a64")"
grep -q 'task_question_line "$run/' "$pipeline_src" || fail "A64: pipeline.sh does not name the line that fired with task_question_line"
# (f) the idle shell tests (A55; release-guard, A75) are in SELFTESTS (run by `pipeline.sh selftest` and the shell check) and in tools/README.md
for t in tools/manifest-backup.test.sh tools/release-gate.test.sh tools/release-guard.test.sh tools/uiwalk-device.test.sh; do
  printf '%s\n' "${SELFTESTS[@]}" | grep -qx "$t" || fail "A55: $t is not in SELFTESTS"
  [[ -x "$here/../$t" ]] || fail "A55: $t is not executable"
  grep -qF "$(basename "$t")" "$here/../tools/README.md" || fail "A55: tools/README.md does not name $t"
done
# --restore-real puts .orig.real back and leaves .orig (the night setting) untouched
sa="$tmp/sa"; mkdir -p "$sa/bin" "$sa/devices"; printf 'STAY_ON=7\nSCREEN_OFF=2147483647\n' > "$sa/devices/S1.orig"; printf 'STAY_ON=0\nSCREEN_OFF=60000\n' > "$sa/devices/S1.orig.real"
printf '#!/bin/sh\ncase "$*" in *get-state*) echo device;; *"settings put"*) echo "$*" >> "%s/puts";; esac\n' "$sa" > "$sa/bin/adb"; chmod +x "$sa/bin/adb"
PATH="$sa/bin:$PATH" N62_COORD="$sa" "$here/../tools/stay-awake.sh" S1 --restore-real >/dev/null 2>&1; r1=$?
[[ $r1 -eq 0 ]] && grep -q 'stay_on_while_plugged_in 0' "$sa/puts" && grep -q 'STAY_ON=7' "$sa/devices/S1.orig" && [[ -f "$sa/devices/S1.orig.real" ]] || fail "A55: --restore-real does not put .orig.real back and leave .orig alone"
grep -qF 'tools/stay-awake.sh <serial> --restore' "$here/../tools/README.md" && grep -q '\.orig\.real' "$here/../tools/README.md" && grep -q '\.orig\.real' "$here/../tools/stay-awake.sh" || fail "A55: stay-awake.sh and tools/README.md do not say what .orig and .orig.real hold"

# A83: the cheap checks fail first. (a) want_checks: docs, typecheck, size, redfirst, vitest, then golden (its stages follow), e2e, shell
eval "$(sed -n '/^want_checks() {/,/^}/p' "$pipeline_src")"
checks=auto; spec_file="$tmp/spec-red"; changed() { printf '%s\n' app/src/engine/x.ts scripts/gc.sh; }
[[ "$(want_checks)" == docs,typecheck,size,redfirst,vitest,golden,e2e,shell ]] || fail "A83: want_checks is not cheap first: $(want_checks)"
spec_file="$tmp/spec-plain"; changed() { echo docs/x.md; }
[[ "$(want_checks)" == docs,typecheck,vitest ]] || fail "A83: want_checks for a docs diff: $(want_checks)"
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -q '^checks order (auto): docs, typecheck, size' <<<"$out" && grep -q '^pre-flight (auto' <<<"$out" || fail "A83: the dry run shows no order or pre-flight: $(grep -E '^(checks|pre-flight)' <<<"$out")"
# A280: e2e (and size) also run when a file outside app/ that the e2e specs or the app's build read changes. Each case is a diff of that
# one file through want_checks (checks auto, no red-first spec); a docs or engine-only diff plans no e2e, as before.
spec_file="$tmp/spec-plain"
want_for() { want_file="$1"; changed() { printf '%s\n' "$want_file"; }; want_checks; }  # (want_checks has its own local f)
for f in tests/core/core.yaml tests/core/MORNING.md tests/core/showcase.yaml tests/tasks/tasks.yaml tests/tasks/benchmark.yaml tests/fixtures/update-from-ef857a6.json \
         tools/probes/library/beams.txt tools/probes/find-cost.mjs tools/probes/unit-presses.mjs tools/trust/wording.mts tests/golden/entrysweep-known.yaml tools/probes/sweep/gen.ts; do
  [[ ",$(want_for "$f")," == *,e2e,* ]] || fail "A280: a diff of only $f does not plan e2e: $(want_for "$f")"
done
for f in spec/keyboard.yaml spec/unit-pad.yaml spec/units-menu.yaml spec/layout-lock.yaml; do
  w=",$(want_for "$f"),"; [[ "$w" == *,e2e,* && "$w" == *,size,* ]] || fail "A280: a diff of only $f does not plan e2e and size: $(want_for "$f")"
done
[[ "$(want_for tests/core/core.yaml)" == docs,typecheck,vitest,e2e ]] || fail "A280: the core list alone plans more than docs, typecheck, vitest, e2e: $(want_for tests/core/core.yaml)"
# what only the build reads (the About text, the golden files the worker and the About page import): size, no e2e
for f in THIRD_PARTY.md LICENSES/GPL-3.0-or-later.txt tools/third-party/parse.mts tests/golden/precision.yaml engine/giac/patches/0001-a.patch; do
  w=",$(want_for "$f"),"; [[ "$w" == *,size,* && "$w" != *,e2e,* ]] || fail "A280: a diff of only $f is not size without e2e: $(want_for "$f")"
done
# controls: docs plan none of them; the engine plans golden as it did; a change under app/ plans size and e2e as now
[[ "$(want_for docs/05-ui-plan.md)" == docs,typecheck,vitest ]] || fail "A280: a diff of only docs/05-ui-plan.md plans more than docs, typecheck, vitest: $(want_for docs/05-ui-plan.md)"
[[ "$(want_for engine/giac/patches/0001-a.patch)" == docs,trust,typecheck,size,vitest,golden ]] || fail "A280 (A279: the patch count is in trust's README block): a diff of only engine/giac/patches/ is not docs, trust, typecheck, size, vitest, golden: $(want_for engine/giac/patches/0001-a.patch)"
[[ "$(want_for app/src/ui/x.ts)" == docs,typecheck,size,vitest,e2e ]] || fail "A280: a change under app/ does not plan size and e2e: $(want_for app/src/ui/x.ts)"
[[ "$(want_for docs/backlog.md)" == docs,typecheck,vitest ]] || fail "A280: a diff of only docs/backlog.md plans more than docs, typecheck, vitest: $(want_for docs/backlog.md)"
# the list is read from the files: every path outside app/ that an e2e spec (app/test) or the app's build (app/src, app/vite*.ts) reads is selected
# by E2E_RE or BUILD_RE. docs/backlog.md is the one exemption: core.spec checks the `known:` ids against it, but every package ticks its line there.
repo="$(cd "$here/.." && pwd)"
outside_reads() {  # <e2e|build>: the repo paths read from a file at depth d under the repo, as "../" x d then the path
  local root="$repo" f rel d ups; local -a files
  if [[ "$1" == e2e ]]; then mapfile -t files < <(find "$root/app/test" -name '*.ts' -not -path '*/gallery/*')
  else mapfile -t files < <({ find "$root/app/src" -type f \( -name '*.ts' -o -name '*.svelte' \) -not -name '*.test.ts'; find "$root/app" -maxdepth 1 -name 'vite*.ts'; } | sort -u); fi  # the whole of app/src, subfolders too
  for f in "${files[@]}"; do
    rel="${f#"$root"/}"; d="$(tr -cd '/' <<<"$rel" | wc -c)"; ups="$(printf '../%.0s' $(seq 1 "$d"))"
    grep -hoE "[\"'\`]${ups//./\\.}(spec|tests|tools|docs|find|engine|THIRD_PARTY|LICENSES)[^\"'\`?\$]*" "$f" 2>/dev/null | sed -E "s|^.${ups//./\\.}||" | grep -vE '_out|_gen' || true
    grep -hoE "[\"'\`][^\"'\`?\$ ]*_gen/[^\"'\`?\$ ]*" "$f" 2>/dev/null | while IFS= read -r p; do  # A280f1: a generated file, inside app/ too, as gen:<its repo path>
      p="${p:1}"; [[ "$p" == app/* ]] || p="$(realpath -m --relative-to="$root" "$(dirname "$f")/$p")"; echo "gen:$p"
    done
  done | sort -u
}
for kind in e2e build; do
  reads="$(outside_reads "$kind")"; [[ $(wc -l <<<"$reads") -gt 5 ]] || fail "A280: the $kind scan found fewer than 6 paths outside app/: $reads"
  while IFS= read -r p; do
    [[ -n "$p" && "$p" != docs/backlog.md && "$p" != gen:* ]] || continue  # (a gen: line: gen_misses, below)
    if [[ "$kind" == e2e ]]; then printf '%s\n' "$p" | e2e_selected || fail "A280: an e2e spec reads $p, which E2E_RE does not select"
    else printf '%s\n' "$p" | build_selected || fail "A280: the app's build reads $p, which BUILD_RE does not select"; fi
  done <<<"$reads"
done
# A280f1: a generated file (a path with _gen/: gitignored, so in no diff) changes with its sources, which the scan dropped: the app imports the Find
# index (app/src/find/finder.ts) and the build holds it (size-check.ts "Find index asset"), yet a diff of find/ or tools/find-index/ planned
# neither e2e nor size (golden only). Each source alone plans both now.
for f in find/units.yaml find/factors.yaml find/functions.yaml tools/find-index/generate.mjs tools/find-index/units-items.mjs; do
  [[ "$(want_for "$f")" == docs,typecheck,size,vitest,golden,e2e ]] || fail "A280f1: a diff of only $f is not docs, typecheck, size, vitest, golden, e2e: $(want_for "$f")"
done
# gen_sources <repo path of a generated file>: the tracked paths it is generated from, one a line: its generator's folder (this table is the one
# place a generated file is mapped) and every repo path the generator's files read (loadYaml("..."), join(REPO, "...")), without the untracked
# caches (_downloads, _out, _gen). A generated file without a row fails.
gen_sources() {
  local tool
  case "$1" in
    app/src/find/_gen/*/*) return 1;;
    app/src/find/_gen/*) tool=tools/find-index;;  # R506f2: every file the Find index generator writes beside its OUT (find-index.json, leaf-labels.json); app/package.json "index": tools/find-index/generate.mjs
    *) return 1;;
  esac
  echo "$tool/"; grep -rhoE '(loadYaml\(|REPO, )"[^"]+"' "$repo/$tool" | sed -E 's/^[^"]*"//; s/"$//' | grep -vE '_downloads|_out|_gen' | sort -u
}
# R506f2: every file generate.mjs writes is app/src/find/_gen/<name> (OUT, or join(dirname(OUT), "<name>")) and has a gen_sources row: a third generated file
# without one fails here, not in a later branch's build scan. A writeFileSync that is neither is counted and fails the same way.
gen_js="$repo/tools/find-index/generate.mjs"
gen_names="$(grep -oE 'join\(dirname\(OUT\), "[^"]+"\)' "$gen_js" | sed -E 's/.*, "//; s/"\)$//'; grep -oE 'join\(REPO, "app/src/find/_gen/[^"]+"\)' "$gen_js" | sed -E 's|.*_gen/||; s/"\)$//')"
[[ -n "$gen_names" && "$(grep -c 'writeFileSync(' "$gen_js")" -eq $(( $(wc -l <<<"$gen_names") )) ]] || fail "R506f2: generate.mjs has $(grep -c 'writeFileSync(' "$gen_js") writeFileSync calls but $(wc -l <<<"$gen_names") are to a file beside OUT (join(dirname(OUT), \"name\") or the default OUT); map a new write to a name in app/src/find/_gen"
while IFS= read -r n; do
  [[ -n "$n" ]] || continue
  gen_sources "app/src/find/_gen/$n" >/dev/null || fail "R506f2: generate.mjs writes $n beside its OUT file but gen_sources has no row for app/src/find/_gen/$n"
done <<<"$gen_names"
gen_misses() {  # <e2e|build>: a line for each source of a generated file the kind's files read that E2E_RE (build: or BUILD_RE) does not select
  local p g s srcs
  while IFS= read -r p; do
    g="${p#gen:}"; srcs="$(gen_sources "$g")" && [[ $(wc -l <<<"$srcs") -gt 5 ]] || { echo "$g has no row in gen_sources, or fewer than 6 sources: $srcs"; continue; }
    while IFS= read -r s; do
      [[ "$s" != tests/golden ]] || continue  # generate.mjs reads it only to refuse a `golden:` id no file has: no byte of the index comes from it (every branch's vitest check runs npm run index)
      printf '%s\n' "$s" | e2e_selected || echo "$g is generated from $s, which E2E_RE does not select"
      [[ "$1" != build ]] || printf '%s\n' "$s" | build_selected || echo "the app's build holds $g, generated from $s, which BUILD_RE does not select"
    done <<<"$srcs"
  done < <(outside_reads "$1" | grep '^gen:')
}
grep -qxF 'gen:app/src/find/_gen/find-index.json' <<<"$(outside_reads build)" || fail "A280f1: the build scan does not see finder.ts's import of the Find index"
gen_sources app/src/x/_gen/y.json >/dev/null && fail "A280f1: gen_sources maps a generated file it has no row for"
for kind in e2e build; do out="$(gen_misses "$kind")"; [[ -z "$out" ]] || fail "A280f1 ($kind scan): $out"; done
# the scan has teeth: with A280's two lists it names find/ and the generator's folder, for e2e and for size
out="$(E2E_RE='^(app/|spec/|tests/(core|tasks|fixtures)/|tools/(trust/|probes/(library/|find-cost\.mjs$|unit-presses\.mjs$)))'; BUILD_RE='^(app/|spec/|tests/(golden|tasks)/|tools/(trust|third-party)/|THIRD_PARTY\.md$|LICENSES/|engine/giac/patches/)'; gen_misses build)"
for want in 'find/units.yaml, which E2E_RE' 'find/factors.yaml, which E2E_RE' 'tools/find-index/, which E2E_RE' 'find/units.yaml, which BUILD_RE' 'tools/find-index/, which BUILD_RE'; do
  grep -qF "generated from $want does not select" <<<"$out" || fail "A280f1: with A280's lists the scan does not say '$want': $out"
done
grep -qE 'spec/keyboard.yaml|app/src/i18n' <<<"$out" && fail "A280f1: with A280's lists the scan names a source they select: $out"
grep -qE 'oracle-counts|THIRD_PARTY\.md|LICENSES' "$repo/app/vite-plugin-about.ts" || fail "A280: the About plugin no longer reads the files BUILD_RE names; revisit BUILD_RE"
grep -q 'e2e_selected' "$pipeline_src" && grep -q 'build_selected' "$pipeline_src" || fail "A280: pipeline.sh does not use e2e_selected and build_selected"
# (b) the lint rules: a new patch without its README row, a branch without a report commit (brief section 2)
pl="$tmp/pl"; mkdir -p "$pl/engine/giac/patches"; git init -q -b phase-1 "$pl"
printf '| Patch | Why |\n|---|---|\n| `0001-a.patch` | x |\n' > "$pl/engine/giac/patches/README.md"; echo a > "$pl/engine/giac/patches/0001-a.patch"
git -C "$pl" add -A; gc "$pl" base; git -C "$pl" checkout -q -b p1/x
echo b > "$pl/engine/giac/patches/0002-b.patch"; echo a2 > "$pl/engine/giac/patches/0001-a.patch"; git -C "$pl" add -A; gc "$pl" "fix: a patch"
out="$(preflight_lint "$pl")" && fail "A83: preflight_lint passes a new patch without its row and no report"
grep -qx 'lint: engine/giac/patches/0002-b.patch has no row in engine/giac/patches/README.md' <<<"$out" && grep -q '^lint: no report commit' <<<"$out" || fail "A83: preflight_lint reasons: $out"
grep -q '0001-a' <<<"$out" && fail "A83: preflight_lint flags a changed patch that has its row: $out"
printf '| `0002-b.patch` | y |\n' >> "$pl/engine/giac/patches/README.md"; git -C "$pl" add -A
git -C "$pl" -c user.name=t -c user.email=t@t commit -q -m 'report(X): b' -m $'Done: b.\nTests: none.\nNot done: nothing.'
out="$(preflight_lint "$pl")" || fail "A83: preflight_lint refuses a branch with the row and a report: $out"
# the report in brief section 2's own form, a bullet list (`- **Done:** ...`, `- **Tests:** ...`), counts as a report (fix round 1 of run 729)
git -C "$pl" checkout -q -b p1/y phase-1; echo c > "$pl/c.txt"; git -C "$pl" add -A
git -C "$pl" -c user.name=t -c user.email=t@t commit -q -m 'report(Y): c' -m $'- **Done:** x.\n- **Tests:** typecheck 0.\n- **Not done:** nothing.'
out="$(preflight_lint "$pl")" || fail "A83: preflight_lint refuses a report written as brief section 2's bullet list: $out"
# A275: the Docs step's files. The bundle's task section names the docs files the package must change (a numbered `**Docs:**` line, or
# `Docs:` in a free-text task); each must be in the branch's diff against phase-1, or covered by a `Docs not changed: <path>: <why>` line
# of a report commit; backlog.md is never required; a name that resolves to no file is ignored.
dsd="$tmp/dsd"; mkdir -p "$dsd/docs/shifts/packages"; git init -q -b phase-1 "$dsd"
for f in docs/05-ui-plan.md docs/04-architecture.md docs/decisions.md docs/backlog.md docs/README.md; do echo base > "$dsd/$f"; done
echo base > "$dsd/src.txt"; git -C "$dsd" add -A; gc "$dsd" base; git -C "$dsd" checkout -q -b p1/d
dspec() { printf '# Pipeline run 1: X1 for ron on branch p1/d\n\n## Task\n%s\n\n## Files the task names (first 400 lines each; read more yourself if you need it)\nnone\n\n## Your report (brief section 2)\nDocs: docs/04 is in the report text, not the task\n' "$1" > "$tmp/dspec"; echo "$tmp/dspec"; }
dwork() { echo "$RANDOM" >> "$dsd/$1"; git -C "$dsd" add -A; gc "$dsd" "work $1"; }
dreport() { git -C "$dsd" -c user.name=t -c user.email=t@t commit -q --allow-empty -m 'report(X1): x' -m "$(printf -- '- **Done:** x.\n- **Tests:** none.\n%s' "$1")"; }
dwork src.txt; dreport ""
step3='1. Tests first.
2. The change.
3. **Docs:** docs/05:142 says what the line shows (plain) and when the note comes.
**Done when:** it works.'
out="$(docs_step_lint "$dsd" "$(dspec "$step3")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275: a Docs step naming docs/05 and a branch without it is not one lint line (rc $rc): $out"
dwork docs/05-ui-plan.md
out="$(docs_step_lint "$dsd" "$(dspec "$step3")")" || fail "A275: the same branch with docs/05 changed fails: $out"
# two files named, one changed: one line, for the other (docs/decisions.md by its bare name)
step2='3. **Docs:** docs/05 3.1 "Fill the screen" gets the row; decisions.md: R832'"'"'s line rewritten in place (owner, 2026-11-23).'
out="$(docs_step_lint "$dsd" "$(dspec "$step2")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/decisions.md and the branch does not change it' ]] || fail "A275: docs/05 changed, decisions.md named: not one line for docs/decisions.md (rc $rc): $out"
# the same step with the number-less form, the full file name, and an unchanged docs/04 named by its number and by its name
out="$(docs_step_lint "$dsd" "$(dspec '**Docs:** docs/04 2.6 and docs/README.md; docs/05-ui-plan.md: a clause.')")"
[[ "$(wc -l <<<"$out")" -eq 2 ]] && grep -qx 'lint: the Docs step names docs/04-architecture.md and the branch does not change it' <<<"$out" && grep -qx 'lint: the Docs step names docs/README.md and the branch does not change it' <<<"$out" || fail "A275: docs/04 by number and docs/README.md by path are not two lines: $out"
# nothing required: "none", no Docs step, an empty task
for t in '3. **Docs:** none.' '**Docs:** none' '3. **Docs:** none (docs/04 4.3 already says the line is the value).' 'Fix it. Docs: none (G642 changes docs/05).' 'No docs step here: change src.txt.'; do
  out="$(docs_step_lint "$dsd" "$(dspec "$t")")" || fail "A275: '$t' fails: $out"
done
docs_step_lint "$dsd" "$tmp/no-such-spec" >/dev/null || fail "A275: a missing bundle fails the lint"
# a free-text task (a FIX prompt): the sentence after `Docs:`, up to its end
free='While a name prompt is up, a tap on a history row picks the row. Make a tap outside the prompt'"'"'s line a dead press. Docs: one clause in docs/05 3.4 at Presets, that a tap outside the name line is the dead press (R918, R921f1). Tests: red first.'
git -C "$dsd" checkout -q -b p1/e phase-1; dwork src.txt; dreport ""
out="$(docs_step_lint "$dsd" "$(dspec "$free")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275: a free-text task with Docs: docs/05 and no docs change passes (rc $rc): $out"
free2='Docs: one clause in docs/05 3.4. The report names docs/04 too.'
out="$(docs_step_lint "$dsd" "$(dspec "$free2")")"
grep -q 'docs/04' <<<"$out" && fail "A275: a name after the Docs sentence's end is required: $out"
# A287: no way out: a report line 'Docs not changed: <path>: at its budget' covers no file, budgeted or not (a run's docs check only warns
# on a full file, so the run writes its fact in its doc)
git -C "$dsd" checkout -q -b p1/f phase-1; dwork docs/05-ui-plan.md
dreport 'Docs not changed: docs/decisions.md: at its budget (brief section 2).'
out="$(docs_step_lint "$dsd" "$(dspec "$step2")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/decisions.md and the branch does not change it' ]] || fail "A287: 'Docs not changed: docs/decisions.md: at its budget' still covers decisions.md (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g2 phase-1; dwork docs/05-ui-plan.md
dreport 'Docs not changed: docs/04-architecture.md: at its budget'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1; docs/04 2.6.')")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/04-architecture.md and the branch does not change it' ]] || fail "A287: 'at its budget' still covers docs/04 (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g3 phase-1; dwork src.txt
dreport 'Docs not changed: docs/05-ui-plan.md: at its budget'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1.')")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275f1: 'at its budget' covers docs/05, which has no docs-check budget (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g4 phase-1; dwork src.txt
dreport 'Docs not changed: docs/05-ui-plan.md: the prompt allows no other shared file'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1.')")"; rc=$?
[[ $rc -ne 0 ]] || fail "A275f1: the old prompt's reason covers docs/05 (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g5 phase-1; dwork src.txt
dreport 'Docs not changed: docs/decisions.md: the prompt allows no other shared file'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** decisions.md: a line.')")"; rc=$?
[[ $rc -ne 0 ]] || fail "A275f1: a reason that does not start 'at its budget' covers decisions.md (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g6 phase-1; dwork src.txt
dreport 'Docs not changed: docs/decisions.md: the file is at its budget'
docs_step_lint "$dsd" "$(dspec '3. **Docs:** decisions.md: a line.')" >/dev/null && fail "A275f1: 'the file is at its budget' (not starting at its budget) covers decisions.md"
# A275f1 (the prompts hold the backticks escaped, as source): the worker prompt and the fix round's prompt let the worker change the Docs step's files and ask for npm run size
for pv in worker_prompt fix_prompt; do
  pl="$(grep -m1 "^ *$pv=" "$pipeline_src")"
  grep -qF "the docs files your package's Docs step names" <<<"$pl" || fail "A275f1: the $pv does not allow the Docs step's files"
  grep -qF 'When app/ changed, run \`npm run size\` from app/ before your report; a size failure is yours to fix, or to bring the pin'"'"'s cut for.' <<<"$pl" || fail "A275f1: the $pv does not ask for npm run size when app/ changed"
done
grep -m1 '^worker_prompt=' "$pipeline_src" | grep -qF 'change no other shared file.' && fail "A275f1: the worker prompt still says 'change no other shared file.'"
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -qF 'at its budget' <<<"$(grep '^pre-flight' <<<"$out")" && fail "A287: the dry run's pre-flight line still offers the 'at its budget' way out"
grep -qF 'docs (--budgets warn' <<<"$(grep '^pre-flight' <<<"$out")" && grep -qF 'node tools/docs-check.mjs --budgets warn &&' "$pipeline_src" || fail "A287: the run's docs check (pre-flight and queue) does not pass --budgets warn"
# A314: a path in a clause with "only if" or "unless" is optional; a plain "if", a clause without those words, and another clause's path stay required
git -C "$dsd" checkout -q -b p1/opt phase-1; dwork src.txt; dreport ""
d4='lint: the Docs step names docs/04-architecture.md and the branch does not change it'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** the patches README row; docs/04 2.4'"'"'s refusal list only if the second road is taken.')")" || fail "A314 (a): 'only if' clause still requires docs/04: $out"
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** unless the patch road is taken, docs/04 2.4 gets the row.')")" || fail "A314 (b): 'unless' clause still requires docs/04: $out"
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/04 2.4 gets the refusal list.')")"; rc=$?
[[ $rc -ne 0 && "$out" == "$d4" ]] || fail "A314 (c): the same step without 'only if' is not one lint line (rc $rc): $out"
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1 gets the row; docs/04 2.4 only if X.')")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A314 (d): a conditional clause excuses docs/05 or hides it (rc $rc): $out"
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1 gets the row. docs/04 2.4 if X.')")"
[[ "$(wc -l <<<"$out")" -eq 2 ]] || fail "A314: a plain 'if' makes a path optional: $out"
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** decisions.md only if X; docs/README.md when the index changes.')")"
[[ "$out" == 'lint: the Docs step names docs/README.md and the branch does not change it' ]] || fail "A314: 'when' makes a path optional, or decisions.md only if X is required: $out"
# backlog.md is never required; a name that is no file is ignored; a file named with a :line or 's
git -C "$dsd" checkout -q -b p1/h phase-1; dwork src.txt; dreport ""
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/backlog.md: tick the line; backlog.md again; docs/99 and docs/nothing.md do not exist.')")" || fail "A275: backlog.md or a name that is no file is required: $out"
# A124: a round that failed only on this lint is free, as a docs failure is
printf '## docsstep failed (full log: /x/preflight-0-docsstep.log)\n1:lint: the Docs step names docs/05-ui-plan.md and the branch does not change it\n' > "$tmp/ds.fail"
round_free "$tmp/ds.fail" 0 0 || fail "A275: a round that failed only on the Docs step is not free"
round_free "$tmp/ds.fail" 1 0 && fail "A275: a Docs step round with an audit FIX is free"
round_free "$tmp/ds.fail" 0 2 && fail "A275: a third free round is free"
printf '## docsstep failed (x)\n## typecheck failed (x)\n' > "$tmp/ds2.fail"; round_free "$tmp/ds2.fail" 0 0 && fail "A275: docsstep with typecheck is free"
printf '## lint failed (x)\n' > "$tmp/ds3.fail"; round_free "$tmp/ds3.fail" 0 0 && fail "A275: the report/patch lint became free"
grep -qF 'docsstep) docs_step_lint "$wt" "$bundle"' "$pipeline_src" && grep -qF 'for name in lint docsstep docs trust typecheck textrules size' "$pipeline_src" || fail "A275: pipeline.sh does not run docs_step_lint in the pre-flight"
grep -qF 'the Docs step' "$pipeline_src" || fail "A275: the dry run's pre-flight line does not name the Docs step"
# (c) the log line names the excerpt's first failing line (120 characters); the excerpt finds docs-check's and the lint's lines
eval "$(sed -n '/^excerpt() {/,/^}/p' "$pipeline_src")"
printf 'warning (untracked, not counted): x\nbudget: docs/backlog.md is 20.1 kB, over 20 kB\ndocs FAILED (1): 3 links\n' > "$tmp/dl.log"
[[ "$(excerpt "$tmp/dl.log" | head -n1)" == '2:budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A83: the excerpt misses docs-check's failure line: $(excerpt "$tmp/dl.log" | head -n2)"
{ echo '## docs failed (full log: /x/check-0-docs.log)'; excerpt "$tmp/dl.log"; } > "$tmp/ff1"
[[ "$(first_failing_line "$tmp/ff1")" == 'budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A83: first_failing_line: $(first_failing_line "$tmp/ff1")"
printf 'checks failed: red-first (x)\n## redfirst failed (full log: y)\n--- tail ---\n\n  red-first: every new test passes\n' > "$tmp/ff2"
[[ "$(first_failing_line "$tmp/ff2")" == 'red-first: every new test passes' ]] || fail "A83: first_failing_line after the tail mark: $(first_failing_line "$tmp/ff2")"
printf '## e2e failed (full log: z)\n12:  %s\n' "$(printf 'x%.0s' $(seq 1 200))" > "$tmp/ff3"
[[ "$(first_failing_line "$tmp/ff3")" == "$(printf 'x%.0s' $(seq 1 120))" ]] || fail "A83: first_failing_line is not cut to 120 characters"
# A83f1: a passing Playwright line whose title holds the multiplication sign (a check mark, "2×2 matrix") is no failure: the excerpt drops it,
# so first_failing_line names the real failing line, and 200 passing lines do not use up the 150-line cap
{ for i in $(seq 1 200); do printf '  ✓  %s [chromium] › bksp-array.spec.ts:%s › 2×2 matrix (1.2s)\n' "$i" "$i"; done
  printf '  ✘  201 [chromium] › solve.spec.ts:9 › solves x (2.0s)\n'; } > "$tmp/pw.log"
{ echo '## e2e failed (full log: /x/check-0-e2e.log)'; excerpt "$tmp/pw.log"; } > "$tmp/ff4"
[[ "$(first_failing_line "$tmp/ff4")" == '✘  201 [chromium] › solve.spec.ts:9 › solves x (2.0s)' ]] || fail "A83f1: first_failing_line names a passing line: $(first_failing_line "$tmp/ff4")"
grep -qE '^[0-9]+[:-] *✓' "$tmp/ff4" && fail "A83f1: the excerpt keeps a passing (check mark) line"
# A130: a skipped Playwright line (a dash) that holds × and a golden stage line that starts with PASS are no failure either; the log line
# takes its text from pipeline-logs.ts names (<N> failing: <first title>, then one line of every failing test), golden's from its first FAIL line
wt="$(cd "$here/.." && pwd)"
pwl() { printf '  -  1 [chromium-phone] › test/showcase.spec.ts:64:5 › E 72.25 kg × g₀\n  ✘  2 [chromium] › units.spec.ts:10:5 › two × two (1.0s)\n  ✘  3 [chromium] › solve.spec.ts:20:5 › solves x (2.0s)\n\n  1) [chromium] › units.spec.ts:10:5 › two × two ──────\n     Error: x\n  2) [chromium] › solve.spec.ts:20:5 › solves x ──────\n     Error: y\n\n  2 failed\n  1 skipped\n'; }
pwl > "$tmp/pw2.log"
{ echo '## e2e failed (full log: /x/check-0-e2e.log)'; excerpt "$tmp/pw2.log"; echo; } > "$tmp/ff5"
sed '/^--- tail ---$/,$d' "$tmp/ff5" | grep -q 'kg × g₀' && fail "A130: the excerpt keeps a skipped Playwright line"
fail_names e2e "$tmp/pw2.log" "$tmp/ff5.names"
[[ "$(fail_line "$tmp/ff5" "$tmp/ff5.names" | head -n1)" == '## e2e failed (full log: /x/check-0-e2e.log): 2 failing: two × two' ]] || fail "A130: the e2e log line does not name the first real failure: $(fail_line "$tmp/ff5" "$tmp/ff5.names" | head -n1)"
[[ "$(fail_line "$tmp/ff5" "$tmp/ff5.names" | sed -n 2p)" == '    units.spec.ts › two × two; solve.spec.ts › solves x' ]] || fail "A130: the e2e continuation line does not name both failing tests: $(fail_line "$tmp/ff5" "$tmp/ff5.names" | sed -n 2p)"
printf ' FAIL  src/a.test.ts > suite > one × two\n FAIL  src/b.test.ts > other\n Test Files  2 failed (2)\n' > "$tmp/vt.log"
{ echo '## vitest failed (full log: /x/check-0-vitest.log)'; excerpt "$tmp/vt.log"; } > "$tmp/ff6"; fail_names vitest "$tmp/vt.log" "$tmp/ff6.names"
[[ "$(fail_line "$tmp/ff6" "$tmp/ff6.names")" == $'## vitest failed (full log: /x/check-0-vitest.log): 2 failing: suite > one × two\n    src/a.test.ts › suite > one × two; src/b.test.ts › other' ]] || fail "A130: the vitest log line: $(fail_line "$tmp/ff6" "$tmp/ff6.names")"
printf 'PASS steps: PASS step-budget-test: … clock ×1 and ×8\nFAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)\nFAIL interrupt: timed out\nGOLDEN GATE FAILED\n' > "$tmp/gd.log"
{ echo '## golden failed (full log: /x/check-0-golden.log)'; excerpt "$tmp/gd.log"; } > "$tmp/ff7"; fail_names golden "$tmp/gd.log" "$tmp/ff7.names"
grep -qE '^[0-9]+[:-] *PASS ' "$tmp/ff7" && fail "A130: the excerpt keeps a golden PASS stage line"
[[ "$(fail_line "$tmp/ff7" "$tmp/ff7.names" | head -n1)" == '## golden failed (full log: /x/check-0-golden.log): FAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)' ]] || fail "A130: the golden log line does not name the FAIL stage: $(fail_line "$tmp/ff7" "$tmp/ff7.names" | head -n1)"
# a check with no parsed items (docs, size, typecheck) logs as today, with no continuation line
fail_names docs "$tmp/dl.log" "$tmp/ff1.names"; [[ ! -s "$tmp/ff1.names" ]] || fail "A130: a docs log gave failing-test names"
[[ "$(fail_line "$tmp/ff1" "$tmp/ff1.names")" == '## docs failed (full log: /x/check-0-docs.log): budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A130: a docs failure no longer logs as before: $(fail_line "$tmp/ff1" "$tmp/ff1.names")"
[[ "$(fail_line "$tmp/ff1")" == "$(fail_line "$tmp/ff1" "$tmp/ff1.names")" ]] || fail "A130: fail_line without a names file differs"
grep -q 'checks failed (round 0): ## stages failed (full log: [^)]*): sweep NOW PASSING g1' "$s5/.coord/log.md" || fail "A83: the checks-failed line lacks the first failing line: $(grep 'checks failed' "$s5/.coord/log.md")"
# (b), (c) behaviour: --checks auto in a sandbox; a failing pre-flight is a fix round, never enters the queue, never takes integ
pf="$tmp/pf"; mkdir -p "$pf/bin" "$pf/tools" "$pf/docs/shifts" "$pf/app" "$pf/engine/giac/patches"; git init -q -b main "$pf"
printf '#!/bin/sh\necho "$*" >> "%s/locks"\nexit 0\n' "$pf" > "$pf/tools/devlock.sh"
echo 'process.exit(0);' > "$pf/tools/docs-check.mjs"; cp "$pf/tools/docs-check.mjs" "$pf/tools/docs-check.test.mjs"
printf '| Patch | Why |\n|---|---|\n' > "$pf/engine/giac/patches/README.md"; : > "$pf/docs/shifts/brief.md"; echo t > "$pf/app/keep"; echo node_modules/ > "$pf/.gitignore"
printf '#!/bin/sh\ncase "$*" in\n  ci*) mkdir -p node_modules/x;;\n  *"run -s build"*) [ "$PF_WORK" != size ] || { echo "FAIL start chunk 99.00 kB gzip, over its pin 61.00 kB"; exit 1; };;\nesac\nexit 0\n' > "$pf/bin/npm"
cat > "$pf/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
case "\$*" in
  *"--agent sofia"*) echo APPROVED;;
  *"fix round"*) echo fix >> "$pf/fixes-\$PF_WORK"; echo f >> fix.txt; c -m fix; echo fixed;;
  *) : > "$pf/locks"
     case "\$PF_WORK" in raise|within) mkdir -p app/src; echo "\$PF_WORK" > "app/src/\$PF_WORK.ts"; c -m "report: t" -m "Done: t.
Tests: none."; echo done; exit 0;; esac
     if [ "\$PF_WORK" = patch ]; then echo p > engine/giac/patches/0099-x.patch; c -m "fix: a patch"
     else echo w > app/w.txt; c -m "report: w" -m "Done: w.
Tests: none."; fi; echo done;;
esac
STUB
# A320: the text-rules baseline test alone; the stand-in fails as vitest does while a file under src/ says "raise"
mkdir -p "$pf/app/scripts"; echo '// stand-in' > "$pf/app/scripts/text-rules.test.ts"
cat > "$pf/bin/npx" <<STUB
#!/bin/sh
case "\$*" in *"vitest run scripts/text-rules.test.ts"*)
  echo "\$*" >> "$pf/textruns"
  grep -rqs raise src || exit 0
  echo " FAIL  scripts/text-rules.test.ts > the baseline holds (G88f1) > the real counts pass the real baseline"
  echo "AssertionError: src/input/unitCarry.ts: 3 text lines, baseline 2 (lines 1,2,3): expected false to be true"; exit 1;;
esac
exit 0
STUB
chmod +x "$pf/bin/"* "$pf/tools/devlock.sh"; git -C "$pf" add -A; gc "$pf" init; git -C "$pf" branch phase-1
pfrun() { (cd "$pf" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$pf/bin:$PATH" GIAC_OUT="$pf/engine" "$@"); }
out="$(PF_WORK=patch pfrun "$script" annabell "pf task" --id F1 --branch p1/f1 2>&1)"
grep -q '^RESULT #[0-9]* F1: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A83: a lint failure in every round does not end as NOT MERGED after two fix rounds: $out"
grep -q 'F1: pre-flight failed (round 0): ## lint failed (full log: [^)]*): lint: engine/giac/patches/0099-x.patch has no row' "$pf/.coord/log.md" || fail "A83: the pre-flight's lint failure is not logged: $(grep F1 "$pf/.coord/log.md")"
grep -q 'F1: in the queue' "$pf/.coord/log.md" && fail "A83: a branch failing the pre-flight entered the queue"
grep -qs 'lint: no report commit' "$pf"/.tasks/*-f1/fix-1.in || fail "A83: the fix round's input lacks the lint reasons"
[[ "$(wc -l < "$pf/fixes-patch" 2>/dev/null)" -eq 2 ]] || fail "A83: the pre-flight failures did not count as the two fix rounds"
grep -qE '^acquire integ' "$pf/locks" && fail "A83: integ taken after the worker (lint): $(cat "$pf/locks")"
out="$(PF_WORK=size pfrun "$script" annabell "pf task" --id F2 --branch p1/f2 2>&1)"
grep -q '^RESULT #[0-9]* F2: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A83: a size failure does not end as NOT MERGED after two fix rounds: $out"
grep -q 'F2: pre-flight failed (round 0): ## size failed (full log: [^)]*): FAIL start chunk 99.00 kB' "$pf/.coord/log.md" || fail "A83: the size pre-flight failure is not logged: $(grep F2 "$pf/.coord/log.md")"
grep -qE '^acquire host-cpu' "$pf/locks" || fail "A83: the size pre-flight ran without host-cpu: $(cat "$pf/locks")"
grep -qE '^acquire integ' "$pf/locks" && fail "A83: a failing size pre-flight took integ: $(cat "$pf/locks")"
grep -q 'F2: in the queue' "$pf/.coord/log.md" && fail "A83: a branch failing the size pre-flight entered the queue"
# A124: the size failures are free for two rounds (see the FR cases below), so F2 ended after four fix rounds, not two
[[ "$(wc -l < "$pf/fixes-size" 2>/dev/null)" -eq 4 ]] || fail "A124: a size failure in every round: expected 2 free and 2 counted fix rounds, got $(wc -l < "$pf/fixes-size" 2>/dev/null)"
# A320 (F639): the pre-flight runs the text-rules baseline test alone when a file under app/src/ or app/scripts/ changed
out="$(PF_WORK=raise pfrun "$script" annabell "pf task" --id F3 --branch p1/f3 2>&1)"
grep -q '^RESULT #[0-9]* F3: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A320: a raised text-rule count does not fail the pre-flight: $out"
grep -q 'F3: pre-flight failed (round 0): ## textrules failed (full log: [^)]*): .*src/input/unitCarry.ts: 3 text lines, baseline 2' "$pf/.coord/log.md" || fail "A320: the pre-flight's line does not name the count: $(grep F3 "$pf/.coord/log.md")"
grep -qE '^acquire (integ|host-cpu)' "$pf/locks" && fail "A320: a failing text-rules pre-flight took integ or host-cpu: $(cat "$pf/locks")"
grep -q 'F3: in the queue' "$pf/.coord/log.md" && fail "A320: a branch failing the text-rules pre-flight entered the queue"
out="$(PF_WORK=within pfrun "$script" annabell "pf task" --id F4 --branch p1/f4 2>&1)"
grep -q '^RESULT #[0-9]* F4: MERGED' <<<"$out" || fail "A320: a branch within the baseline does not merge: $out"
grep -qs 'pre-flight textrules: ok' "$pf"/.tasks/*-f4/run.log || fail "A320: the passing pre-flight does not run the text-rules test: $(cat "$pf"/.tasks/*-f4/run.log)"


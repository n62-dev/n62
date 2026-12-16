#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A303 (scripts/pipeline-lockwaits.sh cpu_wait_released; pipeline.sh's device step, a start's npm ci in phase-1 and rebuild of phase-1's
# engine, the engine's promotion after a merge): no step holds the merge queue (integ) while it waits for host-cpu. Sourced at the end of
# scripts/pipeline.test.sh after pipeline-lockwaits.test-part.sh, never run alone: it uses A301's sandbox $lw and its helpers (lwrun,
# lwhold, lwfree, lwsee), and fail, tmp, here, script, gc and JOUT. Its stubs: adb, tools/device-build.sh (writes the HEAD it builds and
# the locks it holds), tools/core-device.sh, engine/giac/build-wasm.sh (for a managed engine) and a claude whose worker can change the
# engine's inputs and whose audit can take host-cpu and remove the engine builds (LW_PROMO).
p1w="$lw/.claude/worktrees/phase-1"
own() { cat "$lw/.coord/locks/$1/owner" 2>/dev/null || echo free; }
cat > "$p1w/tools/device-build.sh" <<STUB
#!/bin/sh
echo "\$(git rev-parse --short HEAD) integ=\$(cat "$lw/.coord/locks/integ/owner" 2>/dev/null || echo free) nodemods=\$(cat "$lw/.coord/locks/nodemods/owner" 2>/dev/null || echo free) host-cpu=\$(cat "$lw/.coord/locks/host-cpu/owner" 2>/dev/null || echo free)" >> "$lw/dbuild"
mkdir -p dist && echo apk > dist/n62.apk
STUB
printf '#!/bin/sh\necho "CORE DEVICE 1/1 (known 0, needs 0)"\n' > "$p1w/tools/core-device.sh"
mkdir -p "$p1w/engine/giac"
printf '#!/bin/sh\necho b >> "%s/ebuilds"; sleep 1; mkdir -p "$GIAC_BUILD_OUT/gsl" && echo wasm > "$GIAC_BUILD_OUT/gsl/giac.wasm"\n' "$lw" > "$p1w/engine/giac/build-wasm.sh"
chmod +x "$p1w/tools/device-build.sh" "$p1w/tools/core-device.sh" "$p1w/engine/giac/build-wasm.sh"
git -C "$p1w" add -A && git -C "$p1w" -c user.name=t -c user.email=t@t commit -qm "A303 stubs" || fail "A303: could not commit the stubs on phase-1"
cat > "$lw/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  level: 80";;
  *"dumpsys window"*) echo "  isKeyguardShowing=false";;
esac
exit 0
STUB
cat > "$lw/bin/claude" <<STUB
#!/bin/sh
. "\$JOUT"
br=\$(git rev-parse --abbrev-ref HEAD 2>/dev/null | tr / -)
case "\$*" in
  *"--agent sofia"*) if [ -n "\${LW_PROMO:-}" ]; then (cd "$lw" && unset N62_LOCK_PID && tools/devlock.sh acquire host-cpu holder-p 30 >/dev/null 2>&1); rm -rf "$lw"/engine/giac/_out/key-*; fi
     jout "\$*" APPROVED;;
  *) echo w > "\$br.txt"; [ -z "\${LW_ENGINE:-}" ] || { mkdir -p engine/giac/patches; echo p > "engine/giac/patches/\$br.patch"; }
     git add -A; git -c user.name=t -c user.email=t@t commit -qm "work \$br"; jout "\$*" done;;
esac
STUB
chmod +x "$lw/bin/adb" "$lw/bin/claude"
lwdev() { (cd "$lw" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$lw/bin:$PATH" ANDROID_SERIAL=TESTSERIAL N62_LOCK_POLL=1 timeout -k 10 300 "$script" device "$@" 2>&1); }
lwrunm() { (cd "$lw" && unset N62_COORD PW_PORT N62_LOCK_PID GIAC_OUT && PATH="$lw/bin:$PATH" N62_LOCK_POLL=1 timeout -k 10 300 "$script" ron "lock task" --checks "$@" 2>&1); }  # a managed engine

# D1: the device step finds host-cpu busy: integ and nodemods are released while it waits; a run merges meanwhile; the step takes integ
# and nodemods again with host-cpu and builds the HEAD it then holds (the run's merge), under all three
lwhold host-cpu holder-d1 120
lwdev 31 > "$tmp/d31.out" & d31=$!
lwsee 'pipeline device 31: host-cpu busy \(holder-d1\): integ released while the step waits for it \(nodemods too\)$' \
  || fail "A303: the device step did not release integ and nodemods while it waited for host-cpu: $(grep 'device 31' "$lwlog" | tail -n 4)"
[[ "$(own integ) $(own nodemods)" == "free free" ]] || fail "A303: the device step holds integ or nodemods while it waits for host-cpu: integ $(own integ), nodemods $(own nodemods)"
out="$(N62_INTEG_WAIT=40 LW_WORK=0 lwrun none --id Q11 --branch p1/q11)"
grep -q '^RESULT #[0-9]* Q11: MERGED' <<<"$out" || fail "A303: a run could not merge while the device step waited for host-cpu (hold and wait): $out"
head11="$(git -C "$p1w" rev-parse --short HEAD)"
lwfree host-cpu holder-d1; wait "$d31"
grep -q "^RESULT device 31: CORE DEVICE 1/1 (known 0, needs 0, new none) on $head11 (" "$tmp/d31.out" || fail "A303: the device step did not run on phase-1's HEAD after the merge ($head11): $(cat "$tmp/d31.out")"
[[ "$(tail -n 1 "$lw/dbuild" 2>/dev/null)" == "$head11 integ=device-31 nodemods=device-31 host-cpu=device-31" ]] || fail "A303: the device build did not run on $head11 under integ, nodemods and host-cpu: $(tail -n 1 "$lw/dbuild" 2>&1)"
grep -q 'pipeline device 31: integ taken again with host-cpu (nodemods too)$' "$lwlog" || fail "A303: the device step did not log taking integ again with host-cpu: $(grep 'device 31' "$lwlog" | tail -n 4)"
[[ "$(own integ) $(own nodemods) $(own host-cpu)" == "free free free" ]] || fail "A303: D1 left a lock held: $(ls "$lw/.coord/locks")"

# D2: host-cpu busy past the step's wait (N62_CPU_WAIT, 7200 s; 4 s here): DEVICE SKIPPED, nothing held, no hang
lwhold host-cpu holder-d2 120
t0=$SECONDS; out="$(N62_CPU_WAIT=4 lwdev 32)"; dt=$((SECONDS - t0)); lwfree host-cpu holder-d2
grep -qE '^RESULT device 32: DEVICE SKIPPED \(host-cpu lock busy for [0-9]+ s\)$' <<<"$out" && (( dt < 60 )) || fail "A303: a device step past its host-cpu wait is not DEVICE SKIPPED (host-cpu lock busy for <s> s) at once ($dt s): $out"
grep -q 'pipeline device 32: host-cpu busy (holder-d2): integ released while the step waits for it' "$lwlog" || fail "A303: D2 held integ while it waited for host-cpu: $(grep 'device 32' "$lwlog" | tail -n 3)"
[[ "$(own integ) $(own nodemods) $(own host-cpu)" == "free free free" ]] || fail "A303: the skipped device step left a lock held: $(ls "$lw/.coord/locks")"

# D3: integ busy when the step has host-cpu again, past N62_PAIR_WAIT: host-cpu is dropped, integ (then nodemods) waited for, host-cpu tried again
lwhold host-cpu holder-d3 120
N62_PAIR_WAIT=5 lwdev 33 > "$tmp/d33.out" & d33=$!
lwsee 'pipeline device 33: host-cpu busy \(holder-d3\)' || fail "A303: D3: the device step did not wait for host-cpu"
(cd "$lw" && unset N62_LOCK_PID && tools/devlock.sh acquire integ holder-i3 0 >/dev/null 2>&1) || fail "A303: D3: integ could not be taken while the step waited"
lwfree host-cpu holder-d3
lwsee 'pipeline device 33: waiting for integ \(holder-i3\)' || fail "A303: D3: the device step did not wait for integ after taking host-cpu: $(grep 'device 33' "$lwlog" | tail -n 3)"
[[ "$(own host-cpu)" == free ]] || fail "A303: D3: the device step holds host-cpu while it waits for integ: $(own host-cpu)"
(cd "$lw" && tools/devlock.sh release integ holder-i3 >/dev/null 2>&1); wait "$d33"
grep -q '^RESULT device 33: CORE DEVICE 1/1 ' "$tmp/d33.out" && grep -q 'pipeline device 33: integ taken again (host-cpu dropped while integ was busy) (nodemods too)$' "$lwlog" \
  || fail "A303: D3: the device step did not wait for integ without host-cpu, then build: $(cat "$tmp/d33.out"; grep 'device 33' "$lwlog" | tail -n 4)"

# S1: a start whose phase-1 node_modules are stale (npm ci in phase-1) finds host-cpu busy: integ and nodemods are released while it waits
rm -rf "$p1w/app/node_modules"
lwhold host-cpu holder-s1 120
LW_WORK=0 lwrun none --id Q12 --branch p1/q12 > "$tmp/q12.out" & q12=$!
lwsee "Q12: host-cpu busy \(holder-s1\): integ released while the run.s start waits for it \(nodemods too\)$" || fail "A303: a start's npm ci in phase-1 held integ while it waited for host-cpu: $(grep ' Q12: ' "$lwlog" | tail -n 4)"
[[ "$(own integ) $(own nodemods)" == "free free" ]] || fail "A303: S1: integ or nodemods held while the start waits for host-cpu: integ $(own integ), nodemods $(own nodemods)"
lwfree host-cpu holder-s1; wait "$q12"
grep -q '^RESULT #[0-9]* Q12: MERGED' "$tmp/q12.out" && grep -q 'Q12: integ taken again with host-cpu (nodemods too)$' "$lwlog" || fail "A303: S1: the start did not take its locks again and merge: $(cat "$tmp/q12.out")"
[[ -d "$p1w/app/node_modules" ]] || fail "A303: S1: npm ci did not run in phase-1"

# S2: a start that rebuilds phase-1's engine (a managed engine, none built) finds host-cpu busy: integ is released while it waits
lwhold host-cpu holder-s2 120
LW_WORK=0 lwrunm none --id Q14 --branch p1/q14 > "$tmp/q14.out" & q14=$!
lwsee "Q14: host-cpu busy \(holder-s2\): integ released while the run.s start waits for it$" || fail "A303: a start's engine rebuild held integ while it waited for host-cpu: $(grep ' Q14: ' "$lwlog" | tail -n 4)"
[[ "$(own integ)" == free ]] || fail "A303: S2: integ held while the start waits for host-cpu: $(own integ)"
lwfree host-cpu holder-s2; wait "$q14"
grep -q '^RESULT #[0-9]* Q14: MERGED' "$tmp/q14.out" && grep -q 'Q14: integ taken again with host-cpu$' "$lwlog" && grep -q 'Q14: shared engine rebuilt' "$lwlog" || fail "A303: S2: the start did not take integ again, build and merge: $(cat "$tmp/q14.out"; grep ' Q14: ' "$lwlog" | tail -n 5)"

# P1: a merge that changes the engine's key, its build gone and host-cpu busy: the promotion is left to the next start, no wait under integ
t0=$SECONDS; out="$(N62_CPU_WAIT=20 LW_PROMO=1 LW_ENGINE=1 lwrunm none --id Q15 --branch p1/q15)"; dt=$((SECONDS - t0))
(cd "$lw" && tools/devlock.sh release host-cpu holder-p >/dev/null 2>&1)
grep -q '^RESULT #[0-9]* Q15: MERGED' <<<"$out" || fail "A303: P1: the engine-changing run did not merge: $out"
grep -q 'Q15: engine promotion for key [0-9a-f]* left to the next start (host-cpu busy: holder-p)$' "$lwlog" || fail "A303: P1: the promotion did not leave the build to the next start: $(grep ' Q15: ' "$lwlog" | tail -n 4)"
sed -n '/Q15: MERGED/,$p' "$lwlog" | grep -q 'Q15: waiting for host-cpu' && fail "A303: P1: the promotion waited for host-cpu under integ"
(( dt < 20 )) || fail "A303: P1: the run took $dt s (a host-cpu wait under integ?)"

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A309 (scripts/pipeline-e2efirst.sh, pipeline.sh run_checks): a fix round after an e2e red runs the failed spec files first, after the
# cheap checks and before golden. Sourced at the end of scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, here, script, gc,
# JOUT and ENGINE_STAGES. A sandbox whose stub npm, npx and claude write one sequence to $ef/calls (typecheck, golden, e2e, npx <files>,
# fix). EF_RED_UNTIL=<n>: npx fails until n fix rounds ran; EF_FAIL: what the full e2e prints while no fix round has run (one, none,
# many: 21 files, golden: the golden gate fails instead, late: golden fails in round 1 instead).
ef="$tmp/ef"; mkdir -p "$ef/bin" "$ef/tools" "$ef/docs/shifts" "$ef/app/scripts" "$ef/app/test"; git init -q -b main "$ef"
printf '#!/bin/sh\necho "$*" >> "%s/locks"\nexit 0\n' "$ef" > "$ef/tools/devlock.sh"
echo 'process.exit(0);' > "$ef/tools/docs-check.mjs"; cp "$ef/tools/docs-check.mjs" "$ef/tools/docs-check.test.mjs"
for st in "${ENGINE_STAGES[@]}"; do echo 'console.log("fine");' > "$ef/app/scripts/$st.ts"; done
cp "$here/../app/scripts/pipeline-logs.ts" "$ef/app/scripts/"; echo 'console.log("none");' > "$ef/behaviour.mjs"
for i in $(seq 1 21); do echo 'export {};' > "$ef/app/test/s$i.spec.ts"; done
: > "$ef/docs/shifts/brief.md"; echo node_modules/ > "$ef/.gitignore"
cat > "$ef/bin/npm" <<STUB
#!/bin/sh
fixes=\$(cat "$ef/fixes" 2>/dev/null || echo 0)
case "\$*" in
  ci*) mkdir -p node_modules/x;;
  *"run -s typecheck"*) echo typecheck >> "$ef/calls";;
  *"run -s golden"*) echo golden >> "$ef/calls"
     { [ "\$EF_FAIL" = golden ] && [ "\$fixes" -eq 0 ]; } || { [ "\$EF_FAIL" = late ] && [ "\$fixes" -eq 1 ]; } && { echo "FAIL units: the stand-in golden failure"; exit 1; };;
  *"run -s test:e2e"*) echo e2e >> "$ef/calls"
     [ "\$fixes" -eq 0 ] || exit 0
     case "\$EF_FAIL" in
       golden) exit 0;;
       none) echo "Error: Timed out waiting 60000 ms from config.webServer"; exit 1;;
       many) for i in \$(seq 1 21); do echo "  \$i) [chromium-phone] › test/s\$i.spec.ts:12:1 › case \$i ────────"; done; printf '\n  21 failed\n'; exit 1;;
       *) echo "  1) [chromium-phone] › test/s1.spec.ts:12:1 › case one ────────"; printf '\n  1 failed\n  300 passed\n'; exit 1;;
     esac;;
esac
exit 0
STUB
cat > "$ef/bin/npx" <<STUB
#!/bin/sh
echo "npx \$*" >> "$ef/calls"
fixes=\$(cat "$ef/fixes" 2>/dev/null || echo 0)
[ -z "\$EF_HANG" ] || [ "\$fixes" -ne 1 ] || { sleep 120; exit 1; }
[ "\$fixes" -ge "\${EF_RED_UNTIL:-1}" ] && { echo "  1 passed"; exit 0; }
echo "  1) [chromium-phone] › test/s2.spec.ts:12:1 › case two ────────"; printf '\n  1 failed\n'; exit 1
STUB
printf '#!/bin/sh\ncase "$1" in scripts/*.ts) case "$1" in */pipeline-logs.ts) ;; *) echo fine; exit 0;; esac;; esac\nexec "%s" "$@"\n' "$(command -v node)" > "$ef/bin/node"  # the engine stages' stand-ins need no node start
cat > "$ef/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
. "\$JOUT"
case "\$*" in
  *"--agent sofia"*) n=\$(cat "$ef/fixes" 2>/dev/null || echo 0)
     [ -z "\$EF_AUDIT_LATE" ] || [ "\$EF_AUDIT_FIX" != "\$n" ] || { i=0; while [ "\$(grep -cx e2e "$ef/calls")" -lt 2 ] && [ \$i -lt 600 ]; do sleep 0.1; i=\$((i + 1)); done; sleep 4; }  # the verdict after the full e2e
     if [ "\$EF_AUDIT_FIX" = "\$n" ]; then jout "\$*" "\$(printf 'FIX\napp/src/x.ts:1 the stand-in audit finding: fix it')"; else jout "\$*" APPROVED; fi;;
  *"fix round"*) echo fix >> "$ef/calls"; echo fix >> "$ef/locks"; n=\$(cat "$ef/fixes" 2>/dev/null || echo 0); echo \$((n + 1)) > "$ef/fixes"; date +%s%N > fix.txt; c -m fix; jout "\$*" fixed;;
  *) mkdir -p app/src; date +%s%N > app/src/x.ts
     for i in \$(seq 1 21); do date +%s%N > "app/test/s\$i.spec.ts"; done  # the branch changed every spec: no flake rerun (A129)
     c -m "report: w" -m "Done: w.
Tests: none."; jout "\$*" done;;
esac
STUB
chmod +x "$ef/bin/"* "$ef/tools/devlock.sh"; git -C "$ef" add -A; gc "$ef" init; git -C "$ef" branch phase-1
efrun() {  # <id> <EF_FAIL> <env...>: the run's output in $out, its sequence in $seq, its run dir in $efd
  local id="$1" f="$2"; shift 2
  rm -f "$ef/calls" "$ef/locks" "$ef/fixes"; : > "$ef/calls"
  out="$(cd "$ef" && unset N62_COORD PW_PORT N62_LOCK_PID && env "$@" PATH="$ef/bin:$PATH" GIAC_OUT="$ef/engine" N62_BEHAVIOUR_TOOL="$ef/behaviour.mjs" N62_NPROC=100000 N62_QUIET_MAX=0 EF_FAIL="$f" \
    timeout -k 10 240 "$script" annabell "ef task" --id "$id" --branch "p1/${id,,}" --checks docs,typecheck,golden,e2e 2>&1)"
  seq_="$(paste -sd';' "$ef/calls")"; efd="$(ls -d "$ef"/.tasks/*-"${id,,}" 2>/dev/null | head -n1)"
}
# round 0: e2e red in s1. Round 1: s1 first, still red (its output names s2): no golden, no full e2e. Round 2: s2 first (the pre-step's
# own red chains), green: golden and the full e2e as usual.
efrun E1 one EF_RED_UNTIL=2
[[ "$seq_" == "typecheck;golden;e2e;fix;typecheck;npx playwright test s1.spec.ts;fix;typecheck;npx playwright test s2.spec.ts;golden;e2e" ]] || fail "A309: the rounds after an e2e red do not run the failed specs first and stop while they fail: $seq_"
grep -q '^RESULT #[0-9]* E1: MERGED' <<<"$out" || fail "A309: the run with the pre-step does not merge: $out"
grep -q '^## e2e failed (full log: .*/check-1-e2e.log)$' "$efd/fail-1.txt" 2>/dev/null && grep -q 'case two' "$efd/fail-1.txt" || fail "A309: a red pre-step is not under '## e2e failed' with its log: $(cat "$efd/fail-1.txt" 2>/dev/null)"
grep -q 'case two' "$efd/fix-2.in" 2>/dev/null || fail "A309: the next fix round's input lacks the pre-step's failing output"
grep -qE 'pipeline #[0-9]+ E1: checks failed \(round 1\): ## e2e failed .*: 1 failing: case two$' "$ef/.coord/log.md" || fail "A309: the red pre-step's log line does not name the failing test: $(grep 'E1: checks failed' "$ef/.coord/log.md")"
al="$(grep -n 'audit 1 started beside the long checks' "$efd/run.log" 2>/dev/null | cut -d: -f1)"; fl1="$(grep -n 'check e2e: FAILED' "$efd/run.log" 2>/dev/null | sed -n 2p | cut -d: -f1)"
[[ -n "$al" && -n "$fl1" && "$al" -lt "$fl1" ]] || fail "A309: the audit does not start before the pre-step: $(cat "$efd/run.log" 2>/dev/null)"
pre="$(awk '/^fix$/ { if (++k == 2) exit } { print }' "$ef/locks")"
[[ "$(grep -c '^acquire host-cpu ' <<<"$pre")" -ge 2 && "$(grep -c '^acquire host-cpu ' <<<"$pre")" -eq "$(grep -c '^release host-cpu ' <<<"$pre")" ]] || fail "A309: host-cpu is not dropped after a red pre-step: $(tr '\n' ';' <<<"$pre")"
grep -q 'case one' "$efd/check-0-e2e.log" 2>/dev/null && grep -q 'passed' "$efd/check-2-e2e.first.log" 2>/dev/null || fail "A309: a passed pre-step's log is not kept beside the full run's"
# no full e2e passed since the red: a round that fails in golden after a green pre-step keeps the pre-step for the next one
efrun E2 late
[[ "$seq_" == "typecheck;golden;e2e;fix;typecheck;npx playwright test s1.spec.ts;golden;fix;typecheck;npx playwright test s1.spec.ts;golden;e2e" ]] || fail "A309: a golden red after a green pre-step changes what the next round runs first: $seq_"
grep -q '^RESULT #[0-9]* E2: MERGED' <<<"$out" || fail "A309: E2 does not merge: $out"
# a full e2e that passed ends it: the round after the audit's FIX on that commit runs no pre-step
efrun E3 one EF_AUDIT_FIX=1 EF_AUDIT_LATE=1
[[ "$seq_" == "typecheck;golden;e2e;fix;typecheck;npx playwright test s1.spec.ts;golden;e2e;fix;typecheck;golden;e2e" ]] || fail "A309: a pre-step ran after a full e2e had passed: $seq_"
# no pre-step after a red that is not e2e, after an e2e red with no parsed test, or with more than 20 failing files
efrun E4 golden
[[ "$seq_" == "typecheck;golden;fix;typecheck;golden;e2e" ]] || fail "A309: a golden red got a pre-step: $seq_"
efrun E5 none
[[ "$seq_" == "typecheck;golden;e2e;fix;typecheck;golden;e2e" ]] || fail "A309: an e2e red with no parsed test got a pre-step: $seq_"
efrun E6 many
[[ "$seq_" == "typecheck;golden;e2e;fix;typecheck;golden;e2e" ]] || fail "A309: an e2e red in 21 files got a pre-step: $seq_"
# A276: an audit FIX ends a running pre-step too
efrun E7 one EF_HANG=1 EF_AUDIT_FIX=1
sl="$(grep -E 'E7: checks stopped after audit FIX \(round 1; e2e ran [0-9]+ s\)$' "$ef/.coord/log.md" | head -n1)"
es="$(sed -nE 's/.*e2e ran ([0-9]+) s\)$/\1/p' <<<"$sl")"
[[ -n "$es" && "$es" -le 40 && "$seq_" == "typecheck;golden;e2e;fix;typecheck;npx playwright test s1.spec.ts;fix;"* ]] || fail "A309: an audit FIX does not stop the running pre-step (ran ${es:-?} s): $seq_"

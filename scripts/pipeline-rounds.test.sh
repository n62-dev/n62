#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Part of scripts/pipeline.test.sh (A290): free rounds and trust (A124, A279), the audit beside the long checks (A84), e2e flakes, dead links, strays, a usage limit, --sync, the stock variants.
# Sourced by it in order, never run alone: it uses that file's fail, tmp, here, script, gc, JOUT, pipeline_src and the sandboxes of the
# earlier parts.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || { echo "a part of scripts/pipeline.test.sh: run that" >&2; exit 2; }
# A124: a round whose only failures are docs or size, and where the audit asked for nothing, is free: a run has at most two of them, and
# `rounds` still numbers every round. A sandbox as the pre-flight one, with counters: FR_DOCS=two|always (docs fails its first two runs,
# or always), FR_TC=two (typecheck fails its first two runs), FR_SIZE=fail (the build, so size, always fails), FR_AUDIT=fix (sofia says FIX).
fr="$tmp/fr"; mkdir -p "$fr/bin" "$fr/tools" "$fr/docs/shifts" "$fr/app" "$fr/engine/giac/patches"; git init -q -b main "$fr"
printf '#!/bin/sh\nexit 0\n' > "$fr/tools/devlock.sh"; cp "$pf/tools/docs-check.test.mjs" "$fr/tools/"
cat > "$fr/tools/docs-check.mjs" <<STUB
import fs from 'node:fs';
const f = '$fr/cnt-docs', k = (fs.existsSync(f) ? +fs.readFileSync(f, 'utf8') : 0) + 1; fs.writeFileSync(f, String(k));
const m = process.env.FR_DOCS || '';
if (m === 'always' || (m === 'two' && k <= 2)) { console.log('budget: docs/backlog.md is 20.1 kB, over 20 kB'); process.exit(1); }
STUB
printf '| Patch | Why |\n|---|---|\n' > "$fr/engine/giac/patches/README.md"; : > "$fr/docs/shifts/brief.md"; echo t > "$fr/app/keep"; echo node_modules/ > "$fr/.gitignore"
# A279: the trust files: tests/golden/home.yaml holds one row a line; tests/golden/README.md says how many (npm run trust:check compares, trust:refresh writes it)
mkdir -p "$fr/tests/golden" "$fr/app/scripts"; printf 'cases:\n- { id: a }\n' > "$fr/tests/golden/home.yaml"; echo 'cases: 2' > "$fr/tests/golden/README.md"
for st in "${ENGINE_STAGES[@]}"; do echo 'console.log("fine");' > "$fr/app/scripts/$st.ts"; done
cat > "$fr/bin/npm" <<STUB
#!/bin/sh
case "\$*" in
  ci*) mkdir -p node_modules/x;;
  *"run -s typecheck"*) k=\$(( \$(cat "$fr/cnt-tc" 2>/dev/null || echo 0) + 1 )); echo \$k > "$fr/cnt-tc"
     [ "\$FR_TC" != two ] || [ \$k -gt 2 ] || { echo "error TS2322: the stand-in type error"; exit 1; }
     [ "\$FR_TC" != late ] || [ \$k -lt 2 ] || [ \$k -gt 3 ] || { echo "error TS2322: the stand-in type error"; exit 1; };;  # late: runs 2 and 3 fail (1 is the pre-flight, 2 the queue's)
  *"run -s build"*) [ "\$FR_SIZE" != fail ] || { echo "FAIL start chunk 99.00 kB gzip, over its pin 61.00 kB"; exit 1; };;
  *trust:check*) echo "\$*" >> "$fr/trust-runs"; have=\$(wc -l < ../tests/golden/home.yaml); say=\$(sed 's/cases: //' ../tests/golden/README.md)
     [ "\$have" = "\$say" ] || { echo "trust: tests/golden/README.md: home.yaml says \"\$say\", the files say \"\$have\"" >&2; echo "trust:check: 1 stale (npm run trust:refresh)"; exit 1; };;
  *trust:refresh*) echo "cases: \$(wc -l < ../tests/golden/home.yaml)" > ../tests/golden/README.md;;
esac
exit 0
STUB
cat > "$fr/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
case "\$*" in
  *"--agent sofia"*) if [ "\$FR_AUDIT" = fix ]; then printf 'FIX\napp/w.txt:1 the stand-in audit finding\n'; else echo APPROVED; fi;;
  *"a merge of phase-1 is in progress"*) echo resolved > app/w.txt; c --no-edit; echo resolved;;
  *"fix round"*) echo "\$*" | grep -o 'fix round [0-9]*[^:]*:' >> "$fr/prompts"; echo f >> "$fr/fixes"; date +%s%N > fix.txt
     [ "\$FR_FIX" != refresh ] || (cd app && npm run -s trust:refresh)
     c -m fix; echo fixed;;
  *) date +%s%N > app/w.txt; [ -z "\$FR_GOLDEN" ] || echo "- { id: \$(date +%s%N) }" >> tests/golden/home.yaml
     c -m "report: w" -m "Done: w.
Tests: none."
     if [ -n "\$FR_CONFLICT" ]; then echo theirs > "$fr/.claude/worktrees/phase-1/app/w.txt"; git -C "$fr/.claude/worktrees/phase-1" add -A; git -C "$fr/.claude/worktrees/phase-1" -c user.name=t -c user.email=t@t commit -q -m "other lane: w"; fi  # A124f1: phase-1 moves while the worker works
     echo done;;
esac
STUB
chmod +x "$fr/bin/"* "$fr/tools/devlock.sh"; git -C "$fr" add -A; gc "$fr" init; git -C "$fr" branch phase-1
frrun() { rm -f "$fr/cnt-docs" "$fr/cnt-tc" "$fr/fixes" "$fr/prompts" "$fr/trust-runs";
  (cd "$fr" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$fr/bin:$PATH" GIAC_OUT="$fr/engine" "$@"); }
nfix() { wc -l < "$fr/fixes" 2>/dev/null || echo 0; }
# (a) docs fails twice, then typecheck fails twice, then all passes: the two docs rounds are free, the two typecheck rounds count, it merges
out="$(FR_DOCS=two FR_TC=two frrun "$script" annabell "fr task" --id FR1 --branch p1/fr1 2>&1)"
grep -q '^RESULT #[0-9]* FR1: MERGED' <<<"$out" || fail "A124 (a): docs failing twice, then two real failures, does not merge with both fix rounds left: $out"
[[ "$(nfix)" -eq 4 ]] || fail "A124 (a): expected 4 fix rounds (2 free, 2 counted), got $(nfix)"
grep -q 'FR1: round 1 free (docs or size only; 1 of 2)' "$fr/.coord/log.md" && grep -q 'FR1: round 2 free (docs or size only; 2 of 2)' "$fr/.coord/log.md" || fail "A124 (a): the free rounds are not logged: $(grep FR1 "$fr/.coord/log.md")"
grep -q 'FR1: round 3 free' "$fr/.coord/log.md" && fail "A124 (a): a typecheck round is logged free"
grep -q 'FR1: fix round 4 done' "$fr/.coord/log.md" || fail "A124 (a): the words 'fix round 4 done' are gone"
[[ "$(sed -n 1p "$fr/prompts")" == 'fix round 1 for package FR1:' && "$(sed -n 2p "$fr/prompts")" == 'fix round 2 for package FR1:' ]] || fail "A124 (a): a free round's prompt names an 'of 2' or a wrong number: $(head -n2 "$fr/prompts" | tr '\n' '|')"
[[ "$(sed -n 3p "$fr/prompts")" == 'fix round 1 of 2 for package FR1:' && "$(sed -n 4p "$fr/prompts")" == 'fix round 2 of 2 for package FR1:' ]] || fail "A124 (a): a counted round's prompt does not say 'fix round <counted> of 2': $(tail -n2 "$fr/prompts" | tr '\n' '|')"
# (b) a size failure no worker fixes: two free rounds, two counted ones, then the run ends
out="$(FR_SIZE=fail frrun "$script" annabell "fr task" --id FR2 --branch p1/fr2 2>&1)"
grep -q '^RESULT #[0-9]* FR2: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A124 (b): an unfixable size failure does not end as NOT MERGED after two counted rounds: $out"
[[ "$(nfix)" -eq 4 ]] || fail "A124 (b): expected 4 fix rounds (2 free, 2 counted) for a size failure that stays, got $(nfix)"
grep -q 'FR2: NOT MERGED after two fix rounds' "$fr/.coord/log.md" || fail "A124 (b): the words 'NOT MERGED after two fix rounds' are gone"
grep -q 'FR2: round 3 free' "$fr/.coord/log.md" && fail "A124 (b): a third size failure is free"
# (c) --checks with a long check before docs: the audit runs first; docs failing with an audit FIX counts, with APPROVED it is free
out="$(FR_DOCS=always FR_AUDIT=fix frrun "$script" annabell "fr task" --id FR3 --branch p1/fr3 --checks e2e,docs 2>&1)"
grep -q '^RESULT #[0-9]* FR3: NOT MERGED' <<<"$out" && [[ "$(nfix)" -eq 2 ]] || fail "A124 (c): a docs failure with a failed audit is not an ordinary round (fix rounds $(nfix)): $out"
grep -q 'FR3: round [0-9] free' "$fr/.coord/log.md" && fail "A124 (c): a docs failure with an audit FIX is logged free"
out="$(FR_DOCS=always frrun "$script" annabell "fr task" --id FR4 --branch p1/fr4 --checks e2e,docs 2>&1)"
[[ "$(nfix)" -eq 4 ]] || fail "A124 (c): a docs failure beside an approved audit is not free (fix rounds $(nfix)): $out"
# (d) a typecheck failure counts as today: two fix rounds, then the end
out="$(FR_TC=two frrun "$script" annabell "fr task" --id FR5 --branch p1/fr5 2>&1)"
grep -q '^RESULT #[0-9]* FR5: MERGED' <<<"$out" && [[ "$(nfix)" -eq 2 ]] || fail "A124 (d): two typecheck failures are not two counted rounds (fix rounds $(nfix)): $out"
# (e) A124f1: a queue-entry merge of phase-1 that conflicts, in a worker run, is no counted round: after the conflict, a failing queue check
# and a failing next pre-flight still leave both fix rounds, and it merges
out="$(FR_CONFLICT=1 FR_TC=late frrun "$script" annabell "fr task" --id FR6 --branch p1/fr6 2>&1)"
grep -q 'FR6: conflicts with phase-1 resolved by annabell' "$fr/.coord/log.md" || fail "A124f1 (e): the stand-in conflict did not happen: $out"
grep -q '^RESULT #[0-9]* FR6: MERGED' <<<"$out" && [[ "$(nfix)" -eq 2 ]] || fail "A124f1 (e): a queue-entry conflict of a worker run used up a counted round (fix rounds $(nfix)): $out"
# (f) review-only: the first entry's conflict is a counted round (A10), so one fix round is left and the second failure ends the run
fp1="$fr/.claude/worktrees/phase-1"
git -C "$fr" branch p1/fr7 phase-1; git -C "$fr" worktree add -q "$tmp/fr7-b" p1/fr7; echo mine > "$tmp/fr7-b/app/w.txt"; git -C "$tmp/fr7-b" add -A; git -C "$tmp/fr7-b" -c user.name=t -c user.email=t@t commit -q -m "report: w" -m "Done: w.
Tests: none."
git -C "$fr" worktree remove --force "$tmp/fr7-b"; echo theirs2 > "$fp1/app/w.txt"; git -C "$fp1" add -A; gc "$fp1" "other lane: w2"
out="$(FR_TC=late frrun "$script" annabell "fr task" --id FR7 --branch p1/fr7 --no-worker 2>&1)"
grep -q 'FR7: conflicts with phase-1 resolved by annabell' "$fr/.coord/log.md" || fail "A124f1 (f): the stand-in conflict did not happen: $out"
grep -q '^RESULT #[0-9]* FR7: NOT MERGED' <<<"$out" && [[ "$(nfix)" -eq 1 ]] || fail "A124f1 (f): a review-only first-entry conflict is not a counted round (fix rounds $(nfix)): $out"

# A279: trust:check in the pre-flight when a file under tests/golden/ (or another file trust reads) changed. FR_GOLDEN=1: the worker adds a golden
# row; the stand-in trust:check compares the row count with the README's; FR_FIX=refresh: the fix round runs npm run trust:refresh from app/.
# (a) a golden row without the refresh: a trust failure in the pre-flight, naming the stale count and the refresh; no queue entry
out="$(FR_GOLDEN=1 frrun "$script" annabell "fr task" --id FR8 --branch p1/fr8 2>&1)"
grep -q 'FR8: pre-flight failed (round 0): ## trust failed (full log: [^)]*): trust: tests/golden/README.md: home.yaml says "2", the files say "3"' "$fr/.coord/log.md" || fail "A279 (a): the pre-flight does not fail on a stale trust count: $(grep FR8 "$fr/.coord/log.md")"
grep -qs 'npm run trust:refresh' "$fr"/.tasks/*-fr8/fix-1.in && grep -qs 'from app/' "$fr"/.tasks/*-fr8/fix-1.in || fail "A279 (a): the fix round's input does not say to run npm run trust:refresh from app/"
grep -q 'FR8: in the queue' "$fr/.coord/log.md" && fail "A279 (a): the stale branch entered the queue"
[[ "$(head -n1 "$fr/trust-runs" 2>/dev/null)" == *trust:check* ]] || fail "A279 (a): trust:check was not run: $(cat "$fr/trust-runs" 2>/dev/null)"
# a round that failed only on trust is free, as docs is: two free rounds, then two counted ones, then the end (the stand-in worker never refreshes)
[[ "$(nfix)" -eq 4 ]] && grep -q 'FR8: round 1 free (docs or size only; 1 of 2)' "$fr/.coord/log.md" || fail "A279 (a): a trust-only failure is not a free round (fix rounds $(nfix)): $(grep FR8 "$fr/.coord/log.md" | grep -i 'free\|NOT MERGED')"
# (b) the same branch after the refresh (the fix round runs it): the pre-flight passes in round 1 and the run merges; the failed round was free
out="$(FR_GOLDEN=1 FR_FIX=refresh frrun "$script" annabell "fr task" --id FR9 --branch p1/fr9 2>&1)"
grep -q '^RESULT #[0-9]* FR9: MERGED' <<<"$out" || fail "A279 (b): a branch refreshed in its fix round does not merge: $out"
[[ "$(nfix)" -eq 1 ]] && grep -q 'FR9: round 1 free' "$fr/.coord/log.md" || fail "A279 (b): the trust failure is not one free round (fix rounds $(nfix))"
grep -qE 'pre-flight trust: ok' "$fr"/.tasks/*-fr9/run.log || fail "A279 (b): the pre-flight does not log trust ok after the refresh"
# (c) a branch that changes nothing under tests/golden/ (nor another file trust reads): trust:check is never run
out="$(frrun "$script" annabell "fr task" --id FR10 --branch p1/fr10 2>&1)"
grep -q '^RESULT #[0-9]* FR10: MERGED' <<<"$out" || fail "A279 (c): a plain branch does not merge: $out"
[[ ! -e "$fr/trust-runs" ]] || fail "A279 (c): trust:check ran for a branch that changed no file trust reads: $(cat "$fr/trust-runs")"
# (d) the plan: trust follows docs and comes before typecheck, only when a trust file changed; docs_size_only counts trust as docs
checks=auto; spec_file="$tmp/spec-plain"
for tf in tests/golden/home.yaml tests/golden/oracle-counts.json README.md engine/giac/patches/0001-a.patch engine/giac/patches/README.md tools/trust/facts.mts; do
  changed() { echo "$tf"; }; [[ "$(want_checks | cut -d, -f1-3)" == docs,trust,typecheck ]] || fail "A279 (d): $tf does not plan trust after docs: $(want_checks)"
done
for tf in docs/x.md app/src/ui/a.ts scripts/gc.sh docs/README.md tests/core/core.yaml; do
  changed() { echo "$tf"; }; [[ ",$(want_checks)," != *,trust,* ]] || fail "A279 (d): $tf plans trust: $(want_checks)"
done
printf '## trust failed (full log: /x)\ntrust: a\n' > "$tmp/tf1"; printf '## trust failed (full log: /x)\n## docs failed (full log: /y)\n' > "$tmp/tf2"; printf '## trust failed (full log: /x)\n## vitest failed (full log: /y)\n' > "$tmp/tf3"
docs_size_only "$tmp/tf1" && docs_size_only "$tmp/tf2" || fail "A279 (d): docs_size_only does not treat trust like docs"
docs_size_only "$tmp/tf3" && fail "A279 (d): docs_size_only calls trust and vitest a free round"
round_free "$tmp/tf1" 0 0 && ! round_free "$tmp/tf1" 1 0 && ! round_free "$tmp/tf1" 0 2 || fail "A279 (d): round_free does not free a trust-only round (not after a FIX, not past two)"
# the dry run says when trust runs; the worker prompt names the refresh
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep '^pre-flight' <<<"$out" | grep -q 'trust' && grep '^pre-flight' <<<"$out" | grep -q 'tests/golden/' || fail "A279: the dry run's pre-flight line does not say when trust runs"
grep '^checks order' <<<"$out" | grep -q 'trust follows docs' || fail "A279: the dry run's order line does not say trust follows docs: $(grep '^checks order' <<<"$out")"
grep '^worker_prompt=' "$pipeline_src" | grep -qF 'npm run trust:refresh' && grep '^worker_prompt=' "$pipeline_src" | grep -qF 'from app/ and commit what it rewrites' || fail "A279: the worker prompt does not name npm run trust:refresh from app/"

# A84: the audit runs beside the long checks. A sandbox with a stand-in sofia and stand-in checks: golden and e2e wait (5 s at most) for
# the audit to start; sofia waits for e2e to run; the behaviour tool notes when it ran. (a) the audit runs beside golden and e2e on the
# HEAD they read, the behaviour diff before them under host-cpu; (c) that commit merges; (b) a failing e2e and a FIX make one fix-round
# input, the check output first; (d) a failing cheap check starts no audit.
ab="$tmp/ab"; mkdir -p "$ab/bin" "$ab/tools" "$ab/docs/shifts" "$ab/app/scripts"; git init -q -b main "$ab"
printf '#!/bin/sh\necho "$*" >> "%s/locks"\nexit 0\n' "$ab" > "$ab/tools/devlock.sh"
echo 'process.exit(0);' > "$ab/tools/docs-check.mjs"; cp "$ab/tools/docs-check.mjs" "$ab/tools/docs-check.test.mjs"
for st in "${ENGINE_STAGES[@]}"; do echo 'console.log("fine");' > "$ab/app/scripts/$st.ts"; done
: > "$ab/docs/shifts/brief.md"; echo node_modules/ > "$ab/.gitignore"
printf '%s\n' "import fs from 'node:fs'; fs.appendFileSync('$ab/seen', 'behaviour\n'); fs.appendFileSync('$ab/locks', 'behaviour\n'); console.log('none');" > "$ab/behaviour.mjs"
cat > "$ab/bin/npm" <<STUB
#!/bin/sh
w() { i=0; while [ ! -e "\$1" ] && [ \$i -lt 50 ]; do sleep 0.1; i=\$((i + 1)); done; [ -e "\$1" ]; }
case "\$*" in
  ci*) mkdir -p node_modules/x;;
  *"run -s typecheck"*) [ -z "\$AB_TC_FAIL" ] || { echo "error TS2322: the stand-in type error"; exit 1; };;
  *"run -s golden"*) echo "golden \$(git rev-parse HEAD)" >> "$ab/seen"; ! w "$ab/audit-on" || echo "golden beside the audit" >> "$ab/seen";;
  *"run -s test:pwa"*) echo "pwa port \$PW_PWA_PORT pw \$PW_PORT" >> "$ab/seen"; [ -z "\$AB_PWA_FAIL" ] || [ -e "$ab/pwa-failed-once" ] || { : > "$ab/pwa-failed-once"; echo "  ✘ 1 [chromium-phone] › harden.spec.ts:90:1 › the stand-in pwa failure"; exit 1; };;
  *"run -s test:e2e"*) : > "$ab/e2e-running"; echo "e2e \$(git rev-parse HEAD)" >> "$ab/seen"
     ! w "$ab/audit-on" || echo "e2e beside the audit" >> "$ab/seen"; w "$ab/audit-saw-e2e"
     if [ -n "\$AB_E2E_HANG" ] && { [ "\$AB_E2E_HANG" = always ] || [ ! -e "$ab/hung-once" ]; }; then  # A276: a dev server child on PW_PORT, then a long wait (once, or every round)
       : > "$ab/hung-once"; setsid node -e "require('net').createServer().listen(+process.env.PW_PORT)" & echo \$! > "$ab/vite.pid"; echo "\$PW_PORT" >> "$ab/pwport"; sleep 120
     fi
     [ -z "\$AB_E2E_SLOW" ] || sleep 4; rm -f "$ab/e2e-running"
     [ -z "\$AB_E2E_FAIL" ] || [ -e ../fix.txt ] || { echo "  ✘ c1 the stand-in e2e failure"; exit 1; };;
esac
exit 0
STUB
cat > "$ab/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
. "\$JOUT"
case "\$*" in
  *"--agent sofia"*) echo "audit \$(git rev-parse HEAD)" >> "$ab/seen"; : > "$ab/audit-on"
     i=0; while [ ! -e "$ab/e2e-running" ] && [ \$i -lt 300 ]; do sleep 0.1; i=\$((i + 1)); done
     [ ! -e "$ab/e2e-running" ] || { echo "audit beside e2e" >> "$ab/seen"; : > "$ab/audit-saw-e2e"; }
     [ -z "\$AB_AUDIT_LATE" ] || { while [ -e "$ab/e2e-running" ]; do sleep 0.1; done; sleep 2; }  # A276: the verdict comes after every check ended
     if [ -n "\$AB_FIX" ] && { [ "\$AB_FIX" = always ] || [ ! -e "$ab/fixed-once" ]; }; then : > "$ab/fixed-once"; jout "\$*" "\$(printf 'FIX\napp/src/engine/x.ts:1 the stand-in audit finding: fix it')"; else jout "\$*" APPROVED; fi;;
  *"fix round"*) echo fix-start >> "$ab/locks"; date +%s%N > fix.txt; c -m fix; jout "\$*" fixed;;
  *) if [ -n "\$AB_PLAIN" ]; then f=plain.txt; else mkdir -p app/src/engine; f=app/src/engine/x.ts; fi; date +%s%N > "\$f"; c -m "report: w" -m "Done: w.
Tests: none."; jout "\$*" done;;
esac
STUB
chmod +x "$ab/bin/"* "$ab/tools/devlock.sh"; git -C "$ab" add -A; gc "$ab" init; git -C "$ab" branch phase-1
abrun() { rm -f "$ab/seen" "$ab/locks" "$ab"/audit-* "$ab/e2e-running" "$ab/fixed-once" "$ab/vite.pid" "$ab/pwport" "$ab/hung-once" "$ab/pwa-failed-once"
  (cd "$ab" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$ab/bin:$PATH" GIAC_OUT="$ab/engine" N62_BEHAVIOUR_TOOL="$ab/behaviour.mjs" "$@"); }
out="$(abrun "$script" annabell "ab task" --id B1 --branch p1/b1 --checks docs,typecheck,golden,e2e 2>&1)"
grep -q '^RESULT #[0-9]* B1: MERGED' <<<"$out" || fail "A84: a passing round with APPROVED does not merge: $out"
grep -qx 'golden beside the audit' "$ab/seen" && grep -qx 'e2e beside the audit' "$ab/seen" && grep -qx 'audit beside e2e' "$ab/seen" || fail "A84 (a): the audit does not run beside golden and e2e: $(cat "$ab/seen")"
heads="$(grep -E '^(audit|golden|e2e) [0-9a-f]{40}$' "$ab/seen" | cut -d' ' -f2 | sort -u)"; mp="$(git -C "$ab" log -1 --format=%P phase-1 | cut -d' ' -f2)"
[[ "$(wc -l <<<"$heads")" -eq 1 && "$heads" == "$mp" ]] || fail "A84 (a, c): the audit, the checks and the merge read different commits: $(cat "$ab/seen"); merged $mp"
[[ "$(grep -nx behaviour "$ab/seen" | head -n1 | cut -d: -f1)" -lt "$(grep -nE '^golden [0-9a-f]{40}$' "$ab/seen" | head -n1 | cut -d: -f1)" ]] 2>/dev/null || fail "A84: the behaviour diff does not run before the long checks: $(cat "$ab/seen")"
[[ "$(grep -E '^(acquire|release) host-cpu|^behaviour$' "$ab/locks" | grep -B1 -x behaviour | head -n1)" == "acquire host-cpu"* ]] || fail "A84: the behaviour diff runs without host-cpu: $(cat "$ab/locks")"
grep -q '^audit beside the checks (A84): ' <<<"$("$script" ron "$ron_pkg" --dry-run 2>&1)" || fail "A84: the dry run does not show the audit beside the checks"
grep -q 'the checks run meanwhile; judge the diff' "$pipeline_src" && ! grep -q 'the deterministic checks passed' "$pipeline_src" || fail "A84: the audit prompt still says the checks passed"
# A259: a run's end logs its tokens (the worker's and the audit's counts of the JSON replies), each reply file holds the plain text, the JSON is beside it
tl="$(grep -E 'pipeline #[0-9]+ B1: tokens' "$ab/.coord/log.md")"
grep -qE 'pipeline #[0-9]+ B1: tokens 9k in, 2k out, \$1\.00 \(annabell sonnet 6k, audit opus 6k\); waits [0-9]+ s$' <<<"$tl" && [[ "$(wc -l <<<"$tl")" -eq 1 ]] || fail "A259: the run's tokens line is not 'tokens 9k in, 2k out, \$1.00 (annabell sonnet 6k, audit opus 6k)', once: $tl"
b1d="$(ls -d "$ab"/.tasks/*-b1 | head -n1)"
[[ "$(cat "$b1d/worker-0.log" 2>/dev/null)" == done && "$(cat "$b1d/audit-0.log" 2>/dev/null)" == APPROVED ]] || fail "A259: a reply file does not hold the plain reply text: $(head -c 200 "$b1d/worker-0.log")"
jq -e '.usage.output_tokens == 1200 and .result == "done"' "$b1d/worker-0.log.json" >/dev/null 2>&1 && [[ -s "$b1d/audit-0.log.json" ]] || fail "A259: the JSON is not kept beside the reply (<reply>.json)"
grep -rq -- '--output-format text' "$pipeline_src" "$here/night.sh" && fail "A259: pipeline.sh or night.sh still asks for --output-format text"
grep -q -- 'claude_common=(--permission-mode auto --output-format json' "$pipeline_src" || fail "A259: claude_common is not --output-format json"
# A262: under model-cap sonnet an opus worker runs on sonnet (its own log line, the start line unchanged) and a maths diff keeps an opus audit
out="$(abrun env N62_MODEL_CAP=sonnet "$script" annabell "ab task" --id B6 --branch p1/b6 --model opus --checks docs 2>&1)"
grep -q '^RESULT #[0-9]* B6: MERGED' <<<"$out" || fail "A262: a capped run does not merge: $out"
grep -qE 'pipeline #[0-9]+ B6: tokens .*\(annabell sonnet 6k, audit opus 6k\); waits [0-9]+ s$' "$ab/.coord/log.md" && grep -qE 'pipeline #[0-9]+ B6 \(annabell, sonnet, effort high\) on p1/b6: started' "$ab/.coord/log.md" && grep -qE 'pipeline #[0-9]+ B6: worker model opus capped to sonnet \(model-cap, A262\)$' "$ab/.coord/log.md" || fail "A262: a capped maths run: $(grep B6 "$ab/.coord/log.md")"
out="$(abrun env N62_MODEL_CAP=sonnet AB_PLAIN=1 "$script" annabell "ab task" --id B7 --branch p1/b7 --audit-model opus --checks docs 2>&1)"
grep -qE 'pipeline #[0-9]+ B7: tokens .*\(annabell sonnet 6k, audit sonnet 6k\); waits [0-9]+ s$' "$ab/.coord/log.md" || fail "A262: a capped diff that is not maths is not audited on sonnet (--audit-model opus): $(grep B7 "$ab/.coord/log.md")"
# a reply that is not JSON (an old CLI, a crash) is kept as text, logged 'tokens: unknown', and never fails the run
out="$(JOUT_TEXT=1 abrun "$script" annabell "ab task" --id B4 --branch p1/b4 --checks docs 2>&1)"
grep -q '^RESULT #[0-9]* B4: MERGED' <<<"$out" || fail "A259: a text reply fails the run: $out"
grep -qE 'pipeline #[0-9]+ B4: tokens: unknown; waits [0-9]+ s$' "$ab/.coord/log.md" || fail "A259: a text reply is not logged 'tokens: unknown': $(grep B4 "$ab/.coord/log.md")"
b4d="$(ls -d "$ab"/.tasks/*-b4 | head -n1)"; [[ "$(cat "$b4d/worker-0.log")" == done && ! -e "$b4d/worker-0.log.json" ]] || fail "A259: a text reply was changed or got a .json"
# A259f1: jq is a checked requirement: on a PATH without it a run, a pass and a report stop at once with a clear RESULT (no run number, no
# raw JSON in a reply file, no agent started); a dry run needs no jq
nj="$tmp/nojq"; mkdir -p "$nj"; for d in /usr/bin /bin; do for f in "$d"/*; do [[ "${f##*/}" == jq || -e "$nj/${f##*/}" ]] || ln -s "$f" "$nj/${f##*/}" 2>/dev/null; done; done
PATH="$nj" command -v jq >/dev/null 2>&1 && fail "A259f1: the test's PATH still has jq"
for c in 'annabell|ab task|--id|B5|--branch|p1/b5|--checks|docs' 'pass|9|B5|none' 'report'; do
  IFS='|' read -ra av <<<"$c"
  out="$(abrun env PATH="$ab/bin:$nj" "$script" "${av[@]}" 2>&1)"; rc=$?
  [[ $rc -eq 2 ]] && grep -q '^RESULT -: NOT STARTED (jq is not installed' <<<"$out" || fail "A259f1: ${av[0]} without jq does not stop with 'NOT STARTED (jq is not installed': rc $rc: $out"
done
[[ ! -e "$ab"/.tasks/*-b5 ]] 2>/dev/null || fail "A259f1: a run without jq took a run number"
grep -q 'jq is not installed' "$ab/.coord/log.md" || fail "A259f1: the refusal is not logged"
out="$(abrun env PATH="$ab/bin:$nj" "$script" annabell "ab task" --id B5 --branch p1/b5 --dry-run 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A259f1: a dry run without jq fails (rc $rc): $out"
out="$(AB_E2E_FAIL=1 AB_FIX=1 abrun "$script" annabell "ab task" --id B2 --branch p1/b2 --checks docs,typecheck,e2e 2>&1)"
f1="$(ls "$ab"/.tasks/*-b2/fix-1.in 2>/dev/null | head -n1)"
fe="$(grep -n '^## e2e failed' "$f1" 2>/dev/null | head -n1 | cut -d: -f1)"; fa="$(grep -n 'the stand-in audit finding' "$f1" 2>/dev/null | head -n1 | cut -d: -f1)"
[[ -n "$fe" && -n "$fa" && "$fe" -lt "$fa" ]] || fail "A84 (b): the fix-round input lacks the failing e2e, then the audit findings: $(cat "$f1" 2>/dev/null | head -n 20)"
grep -q '^RESULT #[0-9]* B2: MERGED' <<<"$out" && ! ls "$ab"/.tasks/*-b2/fix-2.in >/dev/null 2>&1 || fail "A84 (b): one fix round does not settle both the e2e failure and the FIX: $out"
grep -q 'B2: checks failed (round 0)' "$ab/.coord/log.md" && grep -q 'B2: audit FIX (round 0)' "$ab/.coord/log.md" || fail "A84 (b): the log lacks the round's check failure or its FIX: $(grep B2 "$ab/.coord/log.md")"
out="$(AB_TC_FAIL=1 abrun "$script" annabell "ab task" --id B3 --branch p1/b3 --checks docs,typecheck,e2e 2>&1)"
grep -q '^RESULT #[0-9]* B3: NOT MERGED (the checks failed twice' <<<"$out" || fail "A84 (d): a failing typecheck does not end as NOT MERGED after two fix rounds: $out"
grep -q '^audit' "$ab/seen" 2>/dev/null && fail "A84 (d): a failed cheap check started an audit: $(cat "$ab/seen")"
# A306 (after B2: a fix round commits a file to phase-1): the pwa check runs npm run test:pwa with a port of the job's own (PW_PORT + 100); its failure is a fix round whose input names it
out="$(abrun "$script" annabell "ab task" --id B8 --branch p1/b8 --checks docs,pwa 2>&1)"
grep -q '^RESULT #[0-9]* B8: MERGED' <<<"$out" || fail "A306: a passing pwa check does not merge: $out"
pl="$(grep -E '^pwa port ' "$ab/seen" | head -n1)"
[[ "$pl" =~ ^pwa\ port\ (5[3][0-9]{2})\ pw\ (5[2][0-9]{2})$ && "$((BASH_REMATCH[1] - BASH_REMATCH[2]))" -eq 100 ]] || fail "A306: the pwa check's PW_PWA_PORT is not PW_PORT + 100 (5300-5399): ${pl:-no pwa line}"
out="$(AB_PWA_FAIL=1 abrun "$script" annabell "ab task" --id B9 --branch p1/b9 --checks docs,pwa 2>&1)"
f1="$(ls "$ab"/.tasks/*-b9/fix-1.in 2>/dev/null | head -n1)"
grep -q '^## pwa failed' "$f1" 2>/dev/null && grep -q 'the stand-in pwa failure' "$f1" && grep -q '^RESULT #[0-9]* B9: MERGED' <<<"$out" || fail "A306: a failing pwa check is not a fix round with its output: $(head -n 8 "$f1" 2>/dev/null) $out"

# A276: an audit FIX stops the round's long checks. The stand-in e2e starts a dev-server child on PW_PORT and waits 120 s; the stand-in audit
# answers FIX within seconds (the verdict lands while e2e runs). The check must end in a few seconds with the stop line, integ and host-cpu
# released before the fix round, no process of its group and its port free; the fix round reads the findings.
tport_free() { ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
t0=$SECONDS
out="$(AB_E2E_HANG=1 AB_FIX=1 abrun "$script" annabell "ab task" --id S1 --branch p1/s1 --checks docs,typecheck,golden,e2e 2>&1)"; took=$((SECONDS - t0))
sl="$(grep -E 'pipeline #[0-9]+ S1: checks stopped after audit FIX' "$ab/.coord/log.md" || true)"
grep -qE 'pipeline #[0-9]+ S1: checks stopped after audit FIX \(round 0; e2e ran [0-9]+ s\)$' <<<"$sl" && [[ "$(wc -l <<<"$sl")" -eq 1 ]] || fail "A276: no 'checks stopped after audit FIX (round 0; e2e ran <s> s)' line, once: $sl"
echo "A276 stop line: $sl" >&2
es="$(sed -nE 's/.*e2e ran ([0-9]+) s\)$/\1/p' <<<"$sl")"
[[ -n "$es" && "$es" -le 12 ]] || fail "A276: the e2e was not stopped within a few seconds of the FIX (ran ${es:-?} s)"
[[ $took -lt 100 ]] || fail "A276: the round took $took s (the stand-in e2e waits 120 s)"
grep -q '^RESULT #[0-9]* S1: MERGED' <<<"$out" || fail "A276: the run does not merge after the fix round: $out"
s1d="$(ls -d "$ab"/.tasks/*-s1 | head -n1)"
grep -q 'the stand-in audit finding' "$s1d/fix-1.in" 2>/dev/null || fail "A276: the fix round's input lacks the audit's findings"
[[ ! -e "$s1d/fix-2.in" ]] || fail "A276: a second fix round ran"
grep -q 'S1: checks passed (round 0)' "$ab/.coord/log.md" && fail "A276: a stopped round is logged 'checks passed'"
grep -q 'S1: round [0-9] free' "$ab/.coord/log.md" && fail "A276: a stopped round is logged free"
pre="$(sed '/^fix-start$/q' "$ab/locks")"
for r in host-cpu integ; do
  [[ "$(grep -c "^acquire $r " <<<"$pre")" -ge 1 && "$(grep -c "^acquire $r " <<<"$pre")" -eq "$(grep -c "^release $r " <<<"$pre")" ]] || fail "A276: $r is not released before the fix round: $(tr '\n' ';' <<<"$pre")"
done
vp="$(cat "$ab/vite.pid" 2>/dev/null)"
if [[ -n "$vp" ]]; then
  st="$(ps -o stat= -p "$vp" 2>/dev/null)"; [[ -z "$st" || "$st" == Z* ]] || { fail "A276: the stopped check left its dev-server child $vp running"; kill -9 "$vp" 2>/dev/null; }
else fail "A276: the stand-in e2e did not start its child"; fi
pp="$(head -n1 "$ab/pwport" 2>/dev/null)"
[[ -n "$pp" ]] && tport_free "$pp" || fail "A276: the stopped check's PW_PORT ${pp:-?} is still held (or never recorded)"
# a FIX every round, a long e2e every round: three stopped rounds, each counted; two fix rounds, then NOT MERGED ("never free")
out="$(AB_E2E_HANG=always AB_FIX=always abrun "$script" annabell "ab task" --id S2 --branch p1/s2 --checks docs,typecheck,e2e 2>&1)"
grep -q '^RESULT #[0-9]* S2: NOT MERGED (the audit asked for fixes twice' <<<"$out" || fail "A276: a stopped round does not count as the audit's FIX round: $out"
[[ "$(grep -cE 'S2: checks stopped after audit FIX' "$ab/.coord/log.md")" -eq 3 ]] || fail "A276: three stopped rounds expected: $(grep S2 "$ab/.coord/log.md" | tr '\n' ';' | cut -c1-600)"
grep -q 'S2: round [0-9] free' "$ab/.coord/log.md" && fail "A276: a stopped round is free"
for pt in $(sort -u "$ab/pwport"); do tport_free "$pt" || fail "A276: port $pt is held after three stopped rounds"; done
# the audit APPROVED while the long check runs: the check runs to the end
out="$(AB_E2E_SLOW=1 abrun "$script" annabell "ab task" --id S3 --branch p1/s3 --checks docs,typecheck,golden,e2e 2>&1)"
grep -q '^RESULT #[0-9]* S3: MERGED' <<<"$out" || fail "A276: an APPROVED audit beside a slow e2e does not merge: $out"
grep -q 'S3: checks stopped' "$ab/.coord/log.md" && fail "A276: an APPROVED audit stopped the checks"
grep -q 'check e2e: ok' "$(ls -d "$ab"/.tasks/*-s3 | head -n1)/run.log" && grep -q 'S3: checks passed (round 0)' "$ab/.coord/log.md" || fail "A276: the long checks did not run to the end under an APPROVED audit"
# the audit's FIX comes after every check finished: nothing changes (no stop line, 'checks passed', the FIX as before)
out="$(AB_AUDIT_LATE=1 AB_FIX=1 abrun "$script" annabell "ab task" --id S4 --branch p1/s4 --checks docs,typecheck,golden,e2e 2>&1)"
grep -q '^RESULT #[0-9]* S4: MERGED' <<<"$out" || fail "A276: a late FIX does not end in a merge after its fix round: $out"
grep -q 'S4: checks stopped' "$ab/.coord/log.md" && fail "A276: a FIX after every check finished stopped something"
grep -q 'S4: checks passed (round 0)' "$ab/.coord/log.md" && grep -q 'S4: audit FIX (round 0)' "$ab/.coord/log.md" || fail "A276: a late FIX is not logged as before: $(grep S4 "$ab/.coord/log.md" | tr '\n' ';' | cut -c1-500)"

# A316 (F583): a stopped check leaves no dev server behind. Playwright starts vite detached (a session of its own), so a stage's
# session kill misses it: every stage carries a tag in its environment and what still carries it after the stage is stopped.
dp_free_port() { local p; for p in $(shuf -i 47000-48999 -n 30); do tport_free "$p" && { echo "$p"; return; }; done; }
dp_wait_listen() { local i; for ((i = 0; i < 50; i++)); do tport_free "$1" || return 0; sleep 0.1; done; return 1; }
dp_dead() { local st; st="$(ps -o stat= -p "$1" 2>/dev/null)"; [[ -z "$st" || "$st" == Z* ]]; }
cat > "$tmp/dp-stage.sh" <<'DPS'
#!/bin/bash
# a stage whose child detaches, as vite under Playwright's webServer does; its timeout stops the stage, not the child
setsid node -e 'require("net").createServer().listen(+process.argv[1])' "$1" &
echo $! > "$2"
sleep 60
DPS
chmod +x "$tmp/dp-stage.sh"
dpp="$(dp_free_port)"; rm -f "$tmp/dp.pid"
own_sh 'timeout 3 "$1" "$2" "$3"' "$tmp/dp-stage.sh" "$dpp" "$tmp/dp.pid" > /dev/null 2>&1 < /dev/null
[[ -s "$tmp/dp.pid" ]] || fail "A316: the stand-in stage did not start its listener"
tport_free "$dpp" || { fail "A316: a stage stopped by its timeout left a listener on port $dpp (ss: $(ss -ltn "sport = :$dpp" | tail -n +2 | tr -s ' ' | head -n 1))"; kill "$(cat "$tmp/dp.pid")" 2>/dev/null; }
dp_dead "$(cat "$tmp/dp.pid")" || fail "A316: the detached child $(cat "$tmp/dp.pid") of a stopped stage is still running"
[[ ${#owned_sessions[@]} -eq 0 ]] || fail "A316: own_sh left a session registered"
# a stale listener on the job's port: a vite under .claude/worktrees/ of this repo is stopped and logged; anything else is refused, named, and left alone
dpr="$tmp/dp-root"; dpw="$dpr/.claude/worktrees/pl-001-x/app"; mkdir -p "$dpw" "$tmp/dp-else"
for d in "$dpw" "$tmp/dp-else"; do echo 'require("net").createServer().listen(+process.argv[3]); setInterval(() => {}, 1e6);' > "$d/vite.js"; done
echo 'require("net").createServer().listen(+process.argv[3]); setInterval(() => {}, 1e6);' > "$dpw/other.js"
dp_start() {  # <dir> <script> <port> [env assignments]: a detached listener, its pid in $dp_pid
  # -u: under a pipeline's shell stage or a worker's session this shell has a live run's N62_OWN_TAG, which the listener must not inherit
  (cd "$1" && env -u N62_OWN_TAG A=1 "${@:4}" setsid node "$2" --port "$3" &) > /dev/null 2>&1; dp_wait_listen "$3" || fail "A316: the stand-in listener on $3 did not start"
  dp_pid="$(ss -ltnpH "sport = :$3" | grep -o 'pid=[0-9]*' | head -n 1 | cut -d= -f2)"  # setsid may fork: the listener's own pid
}
export N62_WT_ROOT="$dpr/.claude/worktrees"
dpp="$(dp_free_port)"; dp_start "$dpw" vite.js "$dpp"
out="$(dev_port_clear "$dpp")"; rc=$?
[[ $rc -eq 0 && "$out" == "stale dev server on $dpp (pid $dp_pid, not ours): stopped" ]] || fail "A316: a stale vite of a worktree is not stopped and logged (rc $rc): $out"
tport_free "$dpp" && dp_dead "$dp_pid" || { fail "A316: the stale vite still listens on $dpp"; kill -9 "$dp_pid" 2>/dev/null; }
out="$(dev_port_clear "$dpp")"; rc=$?
[[ $rc -eq 0 && -z "$out" ]] || fail "A316: a free port is not silent success (rc $rc): $out"
dpp="$(dp_free_port)"; dp_start "$dpw" other.js "$dpp"
out="$(dev_port_clear "$dpp")"; rc=$?
[[ $rc -eq 1 && "$out" == "port $dpp is held by pid $dp_pid ("*"), not a vite under $dpr/.claude/worktrees/: refusing to stop it" ]] || fail "A316: a listener that is no vite is not refused by name (rc $rc): $out"
dp_dead "$dp_pid" && fail "A316: a listener that is no vite was killed"; kill -9 "$dp_pid" 2>/dev/null
dpp="$(dp_free_port)"; dp_start "$tmp/dp-else" vite.js "$dpp"
out="$(dev_port_clear "$dpp")"; rc=$?
[[ $rc -eq 1 && "$out" == *"refusing to stop it" ]] && ! dp_dead "$dp_pid" || fail "A316: a vite outside .claude/worktrees/ is not refused and left alone (rc $rc): $out"
kill -9 "$dp_pid" 2>/dev/null
sleep 60 > /dev/null 2>&1 & dplive=$!
dpp="$(dp_free_port)"; dp_start "$dpw" vite.js "$dpp" "N62_OWN_TAG=own.$dplive.3"
out="$(dev_port_clear "$dpp")"; rc=$?
[[ $rc -eq 1 && "$out" == *"belongs to the live run $dplive"* ]] && ! dp_dead "$dp_pid" || fail "A316: a vite of another live run is stopped or not named (rc $rc): $out"
kill -9 "$dp_pid" "$dplive" 2>/dev/null
# stage_ports_clear <log> <ports...> puts the line into the stage's log; a refusal fails it
dpp="$(dp_free_port)"; dp_start "$dpw" vite.js "$dpp"; : > "$tmp/dp.log"
stage_ports_clear "$tmp/dp.log" "$dpp" && grep -qxF "stale dev server on $dpp (pid $dp_pid, not ours): stopped" "$tmp/dp.log" || fail "A316: stage_ports_clear does not log the stop in the stage's log: $(cat "$tmp/dp.log")"
kill -9 "$dp_pid" 2>/dev/null  # a failed case leaves it listening
dpp="$(dp_free_port)"; dp_start "$dpw" other.js "$dpp"; : > "$tmp/dp.log"
! stage_ports_clear "$tmp/dp.log" "$dpp" && grep -q 'refusing to stop it' "$tmp/dp.log" || fail "A316: stage_ports_clear passes a refused port: $(cat "$tmp/dp.log")"
kill -9 "$dp_pid" 2>/dev/null
# the selftest job has runlog but no $run: under set -u, stopping a detached child and logging a refused port must not end the script
cat > "$tmp/dp-norun.sh" <<'DPS'
set -euo pipefail
unset run
source "$1/pipeline-lib.sh"
eval "$(grep '^runlog()' "$1/pipeline.sh")"
declare -F runlog >/dev/null
own_sh 'setsid sleep 60 & echo $! > "$1"' "$2"
! stage_ports_clear "$3" "$4"
echo survived
DPS
dpp="$(dp_free_port)"; dp_start "$dpw" other.js "$dpp"; rm -f "$tmp/dp.pid"
out="$(timeout 60 bash "$tmp/dp-norun.sh" "$here" "$tmp/dp.pid" "$tmp/dp.log" "$dpp" 2>&1 < /dev/null)"; rc=$?
[[ $rc -eq 0 && "$out" == survived ]] || fail "A316: without \$run a stopped child or a refused port ends the script (rc $rc): $out"
[[ -s "$tmp/dp.pid" ]] && dp_dead "$(cat "$tmp/dp.pid")" || { fail "A316: the detached child is not stopped when \$run is unset"; kill -9 "$(cat "$tmp/dp.pid")" 2>/dev/null; }
kill -9 "$dp_pid" 2>/dev/null; unset N62_WT_ROOT
# the wiring: the e2e run, the pwa check and the e2e rerun clear their port first
[[ "$(cat "$here/pipeline-rounds.sh" "$here/pipeline-e2efirst.sh" | grep -c 'stage_ports_clear')" -ge 3 ]] || fail "A316: the e2e run, the pwa check and the e2e rerun do not call stage_ports_clear"
! grep -q 'reuseExistingServer: *true' "$here/../app/playwright.config.ts" || fail "A316: playwright.config.ts reuses an existing server"

# A129: an e2e failure in a spec the branch did not change runs once more before a fix round (FLAKE line when it passes); a spec the
# branch changed, a shared test helper, more than 5 failures, no parsed test and a count mismatch get no rerun. A sandbox with stand-in
# npm (test:e2e fails until the fix round's file exists), npx (the rerun: FL_RERUN=pass|fail; it passes after the fix round, A309) and a worker that writes FL_WORKER's files.
fl="$tmp/fl"; mkdir -p "$fl/bin" "$fl/tools" "$fl/docs/shifts" "$fl/app/scripts"; git init -q -b main "$fl"
printf '#!/bin/sh\nexit 0\n' > "$fl/tools/devlock.sh"; echo 'process.exit(0);' > "$fl/tools/docs-check.mjs"; cp "$fl/tools/docs-check.mjs" "$fl/tools/docs-check.test.mjs"
cp "$here/../app/scripts/pipeline-logs.ts" "$fl/app/scripts/"; : > "$fl/docs/shifts/brief.md"; echo node_modules/ > "$fl/.gitignore"
echo 'console.log("none");' > "$fl/behaviour.mjs"
cat > "$fl/bin/npm" <<STUB
#!/bin/sh
case "\$*" in
  ci*) mkdir -p node_modules/x;;
  *"run -s test:e2e"*) [ -e "../fix-\$FL_ID.txt" ] && exit 0
     case "\$FL_FAIL" in
       none) echo "Error: Timed out waiting 60000 ms from config.webServer"; exit 1;;
       two) echo "  -  1 [chromium-phone] › test/s1.spec.ts:64:5 › E 72.25 kg × g₀"; echo "  ✘  2 [chromium-phone] › test/s1.spec.ts:12:1 › case one (1s)"; echo "  ✘  3 [chromium-phone] › test/s2.spec.ts:12:1 › case two (1s)"
          echo "  1) [chromium-phone] › test/s1.spec.ts:12:1 › case one ────────"; echo "  2) [chromium-phone] › test/s2.spec.ts:12:1 › case two ────────"; printf '\n  2 failed\n  1 skipped\n';;
       many) for i in 1 2 3 4 5 6; do echo "  \$i) [chromium-phone] › test/s\$i.spec.ts:12:1 › case \$i ────────"; done; printf '\n  6 failed\n';;
       mismatch) echo "  1) [chromium-phone] › test/s1.spec.ts:12:1 › case 1 ────────"; printf '\n  3 failed\n';;
       imp) echo "  1) [chromium-phone] › test/s9.spec.ts:12:1 › case nine ────────"; printf '\n  1 failed\n  300 passed\n';;
       *) echo "  1) [chromium-phone] › test/s1.spec.ts:12:1 › case one ────────"; printf '\n  1 failed\n  300 passed\n';;
     esac; exit 1;;
esac
exit 0
STUB
cat > "$fl/bin/npx" <<STUB
#!/bin/sh
echo "\$*" >> "$fl/npx.log"
[ -e "../fix-\$FL_ID.txt" ] && { echo "  1 passed"; exit 0; }  # A309: the pre-step of the round after the fix
[ "\$FL_RERUN" = pass ] && { echo "  1 passed"; exit 0; }
echo "  1) [chromium-phone] › test/s1.spec.ts:12:1 › case one ────────"; printf '\n  1 failed\n'; exit 1
STUB
cat > "$fl/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
case "\$*" in
  *"--agent sofia"*) echo APPROVED;;
  *"fix round"*) date +%s%N > "fix-\$FL_ID.txt"; c -m fix; echo fixed;;
  *) mkdir -p app/test; for f in \$FL_WORKER; do mkdir -p "\$(dirname "\$f")"; date +%s%N > "\$f"; done; c -m "report: w" -m "Done: w.
Tests: none."; echo done;;
esac
STUB
# A284: s9.spec.ts imports shared.ts and nothing else of app/test/ (a module another run changes is read from the worktree)
mkdir -p "$fl/app/test"; for i in 1 2 3 4 5 6; do echo 'export {};' > "$fl/app/test/s$i.spec.ts"; done; echo 'import "./shared.ts";' > "$fl/app/test/s9.spec.ts"; echo 'export {};' > "$fl/app/test/shared.ts"
chmod +x "$fl/bin/"* "$fl/tools/devlock.sh"; git -C "$fl" add -A; gc "$fl" init; git -C "$fl" branch phase-1
flrun() {  # <id> <FL_FAIL> <FL_RERUN> <FL_WORKER>: the run's output; $fl/npx.log lists the reruns
  rm -f "$fl/npx.log"; local id="$1"
  (cd "$fl" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$fl/bin:$PATH" GIAC_OUT="$fl/engine" N62_BEHAVIOUR_TOOL="$fl/behaviour.mjs" N62_NPROC=100000 N62_QUIET_MAX=0 \
    FL_ID="$id" FL_FAIL="$2" FL_RERUN="$3" FL_WORKER="$4" "$script" annabell "fl task" --id "$id" --branch "p1/${id,,}" --checks e2e 2>&1)
}
flfix() { ls "$fl"/.tasks/*-"${1,,}"/fix-1.in >/dev/null 2>&1; }
out="$(flrun FL1 one pass app/src/x.ts)"
grep -q '^RESULT #[0-9]* FL1: MERGED' <<<"$out" && ! flfix FL1 && [[ "$(wc -l < "$fl/npx.log" 2>/dev/null)" -eq 1 ]] || fail "A129: an e2e failure in an untouched spec that passes on the rerun costs a fix round or is not merged: $out"
grep -qE 'pipeline #[0-9]+ FL1: FLAKE s1.spec.ts › case one$' "$fl/.coord/log.md" || fail "A129: no FLAKE line for the passing rerun: $(grep FL1 "$fl/.coord/log.md")"
ls "$fl"/.tasks/*-fl1/check-0-e2e.log.failed >/dev/null 2>&1 && grep -q 'case one' "$fl"/.tasks/*-fl1/check-0-e2e.log.failed || fail "A129: the failing log is not kept in the run directory"
grep -q 're-run (flake) passed' "$fl"/.tasks/*-fl1/run.log || fail "A129: the run log does not say the flake rerun passed"
out="$(flrun FL2 one fail app/src/x.ts)"
grep -q '^RESULT #[0-9]* FL2: MERGED' <<<"$out" && flfix FL2 && [[ "$(wc -l < "$fl/npx.log")" -eq 2 ]] || fail "A129, A309: a failure that fails again on the rerun is not one fix round after one rerun, then the pre-step: $out"
grep -q 'FL2: FLAKE' "$fl/.coord/log.md" && fail "A129: a rerun that failed again logged a FLAKE line"
for c in "FL3|one|app/test/s1.spec.ts|a changed spec" "FL4|many|app/src/x.ts|more than 5 failures" "FL5|none|app/src/x.ts|no parsed test" "FL6|mismatch|app/src/x.ts|a count mismatch" "FL7|imp|app/test/shared.ts|a changed test module the failing spec imports"; do
  IFS='|' read -r fid ffail fwork what <<<"$c"
  out="$(flrun "$fid" "$ffail" pass "$fwork")"
  flfix "$fid" && ! grep -q 're-run (flake)' "$fl"/.tasks/*-"${fid,,}"/run.log || fail "A129: $what: the e2e failure was rerun or got no fix round: $(cat "$fl/npx.log" 2>/dev/null)"
  grep -q "$fid: FLAKE" "$fl/.coord/log.md" && fail "A129: $what: a FLAKE line was logged"
done
# A284: a changed test module that no failing spec imports does not cost the rerun (run 1823: R953f1's entry-sweep modules, flakes in other specs)
out="$(flrun FL9 imp pass app/test/entrysweep/checks.ts)"
grep -q '^RESULT #[0-9]* FL9: MERGED' <<<"$out" && ! flfix FL9 && [[ "$(wc -l < "$fl/npx.log" 2>/dev/null)" -eq 1 ]] || fail "A284: a changed test module the failing spec does not import costs a fix round or is not merged: $out"
grep -qE 'pipeline #[0-9]+ FL9: FLAKE s9.spec.ts › case nine$' "$fl/.coord/log.md" || fail "A284: no FLAKE line for the unrelated test module: $(grep FL9 "$fl/.coord/log.md")"
! grep -q 'retries' "$here/../app/playwright.config.ts" || fail "A129: playwright.config.ts sets retries"
# A130 behaviour: two failing e2e tests next to a skipped line with × (the changed spec s1 gets no rerun): the "checks failed" line names the first
# real failure, one indented line names both tests, and the fix round's input starts with that list
out="$(flrun FL8 two pass app/test/s1.spec.ts)"
grep -qE '^- [0-9:]+ (\[[ABC]\] )?pipeline #[0-9]+ FL8: checks failed \(round 0\): ## e2e failed \(full log: [^)]*\): 2 failing: case one$' "$fl/.coord/log.md" || fail "A130: the checks-failed line does not name the first failing test: $(grep 'FL8: checks failed' "$fl/.coord/log.md")"
grep -qxF '    s1.spec.ts › case one; s2.spec.ts › case two' "$fl/.coord/log.md" || fail "A130: no continuation line naming both failing tests in the log"
grep -q 'FL8.*kg × g₀' "$fl/.coord/log.md" && fail "A130: the log names the skipped test"
[[ "$(sed -n 3p "$fl"/.tasks/*-fl8/fix-1.in 2>/dev/null)" == 'Failing tests (every one, once each): s1.spec.ts › case one; s2.spec.ts › case two' ]] || fail "A130: the fix round's input does not start with the failing tests: $(sed -n 1,4p "$fl"/.tasks/*-fl8/fix-1.in 2>/dev/null)"

# A75 gave way to A287 (the books after the merge): scripts/pipeline-books.test.sh.
# A140: after every merge of phase-1 into a branch, no link to a missing docs/shifts/packages/*.md is left, for any id (R274f1's flow:
# a kept branch edits its row, phase-1 deleted that row, its neighbours and their files, the merge is resolved with the branch's side,
# then a FIX run on it); a link to a file that exists stays, and a run with no dead link makes no commit
dl="$tmp/dl"; mkdir -p "$dl/bin" "$dl/tools" "$dl/docs/shifts/packages" "$dl/app/node_modules/x"; git init -q -b main "$dl"
cp "$sb/tools/devlock.sh" "$here/../tools/docs-check.mjs" "$here/../tools/docs-check.test.mjs" "$dl/tools/"; cp "$sb/bin/npm" "$dl/bin/"; echo t > "$dl/app/keep"
cat > "$dl/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo APPROVED; exit 0;;
esac
if git rev-parse -q --verify MERGE_HEAD >/dev/null; then  # a resolve round: the branch's side of every conflict
  for f in $(git diff --name-only --diff-filter=U); do git checkout -q --ours "$f"; git add "$f"; done
  git -c user.name=t -c user.email=t@t commit -q --no-edit -s; echo resolved; exit 0
fi
echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; echo done
STUB
chmod +x "$dl/bin/claude"
printf '| 1 | [Y1](packages/Y1.md) one |\n| 2 | [Y2](packages/Y2.md) two |\n| 3 | [Y3](packages/Y3.md) three |\n| 4 | [Y9](packages/Y9.md) nine |\n' > "$dl/docs/shifts/brief.md"
for p in Y1 Y2 Y3 Y9; do printf '### ron, %s: a sandbox package, branch `p1/%s`\nbody\n' "$p" "${p,,}" > "$dl/docs/shifts/packages/$p.md"; done
git -C "$dl" add -A; gc "$dl" init; git -C "$dl" branch phase-1; git -C "$dl" branch p1/y1; git -C "$dl" branch p1/y9
git -C "$dl" worktree add -q "$tmp/dlw" p1/y1
printf '| 1 | [Y1](packages/Y1.md) one, edited |\n| 2 | [Y2](packages/Y2.md) two |\n| 3 | [Y3](packages/Y3.md) three |\n| 4 | [Y9](packages/Y9.md) nine |\n' > "$tmp/dlw/docs/shifts/brief.md"
printf 'see [Y3](shifts/packages/Y3.md#why) and `[Y3](packages/Y3.md)` and [Y9](shifts/packages/Y9.md)\n' > "$tmp/dlw/docs/notes.md"  # a link in a file phase-1 never touched
git -C "$tmp/dlw" add -A; gc "$tmp/dlw" "branch edits its row"; git -C "$dl" worktree remove --force "$tmp/dlw"
dlp="$tmp/dlp"; git -C "$dl" worktree add -q "$dlp" phase-1  # the opus pass: the merged rows and their files go
git -C "$dlp" rm -q docs/shifts/packages/Y1.md docs/shifts/packages/Y2.md docs/shifts/packages/Y3.md
printf '| 4 | [Y9](packages/Y9.md) nine |\n' > "$dlp/docs/shifts/brief.md"; git -C "$dlp" add -A; gc "$dlp" "pass deletes merged rows"; git -C "$dl" worktree remove --force "$dlp"
dlrun() { (cd "$dl" && env -u SB_DIRTY PATH="$dl/bin:$PATH" GIAC_OUT="$dl/engine" "$script" "$@" 2>&1); }
out="$(dlrun ron "fix" --id Y1f1 --branch p1/y1 --checks docs)"
grep -q '^RESULT #[0-9]* Y1f1: MERGED' <<<"$out" || fail "A140: the FIX run on a kept branch with dead package links did not merge: $out"
grep -q 'conflicts with phase-1 resolved by ron' "$dl/.coord/log.md" || fail "A140: the sandbox did not reach the resolve round"
[[ "$(git -C "$dl" show phase-1:docs/shifts/brief.md)" == $'| 1 | Y1 one, edited |\n| 2 | Y2 two |\n| 3 | Y3 three |\n| 4 | [Y9](packages/Y9.md) nine |' ]] || fail "A140: the brief keeps a dead link or lost the live one: $(git -C "$dl" show phase-1:docs/shifts/brief.md)"
[[ "$(git -C "$dl" show phase-1:docs/notes.md)" == 'see Y3 and `[Y3](packages/Y3.md)` and [Y9](shifts/packages/Y9.md)' ]] || fail "A140: notes.md: a dead link stays, a code span or a live link changed: $(git -C "$dl" show phase-1:docs/notes.md)"
(cd "$dl/.claude/worktrees/phase-1" && node tools/docs-check.mjs >/dev/null 2>&1) || fail "A140: docs-check fails on phase-1 after the merge"
dls="$(git -C "$dl" log --format=%s phase-1^2)"  # captured first: grep -q under pipefail can SIGPIPE git log (141) and fail the case at random
[[ "$(git -C "$dl" log --format=%s --grep='(A140)' phase-1^2 | wc -l)" -eq 1 ]] && grep -qxF 'chore(Y1f1): drop links to deleted package files (A140)' <<<"$dls" || fail "A140: no commit of its own named chore(Y1f1): drop links to deleted package files (A140): $(git -C "$dl" log --format=%s phase-1^2 -5)"
grep -qE 'Y1f1: dropped 4 link\(s\) to deleted package files in 2 file\(s\)' "$dl/.coord/log.md" || fail "A140: the drop is not logged with its count: $(grep 'Y1f1' "$dl/.coord/log.md" | grep -i dropped)"
# control: a run whose merge of phase-1 brings no dead link makes no such commit
printf 'more\n' > "$dl/.claude/worktrees/phase-1/more.md"; git -C "$dl/.claude/worktrees/phase-1" add more.md; gc "$dl/.claude/worktrees/phase-1" "phase-1 moves on"
out="$(dlrun ron "fix" --id Y9f1 --branch p1/y9 --checks docs)"
grep -q '^RESULT #[0-9]* Y9f1: MERGED' <<<"$out" || fail "A140: the control run did not merge: $out"
[[ -z "$(git -C "$dl" log --format=%s --grep='(A140)' phase-1^1..phase-1^2)" ]] || fail "A140: a run with no dead link made a drop commit"
[[ "$(git -C "$dl" show phase-1:docs/shifts/brief.md | tail -n1)" == '| 4 | [Y9](packages/Y9.md) nine |' ]] || fail "A140: the link to a package file that exists is gone"

# A88: a file a worker leaves outside its worktree is logged, never removed, and never changes the run's result. The stand-in worker
# makes one file in the main checkout's parent ($tmp), or a folder in .claude/worktrees/ that git worktree list does not know, or
# a worktree of its own (known), or nothing; the log line names only what appeared during the run.
sx="$tmp/sx"; mkdir -p "$sx/bin" "$sx/tools" "$sx/docs/shifts" "$sx/app/node_modules/x"; git init -q -b main "$sx"
cp "$sb/tools/devlock.sh" "$sx/tools/"; : > "$sx/docs/shifts/brief.md"; echo t > "$sx/app/keep"; cp "$sb/bin/npm" "$sx/bin/"
cat > "$sx/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo APPROVED; exit 0;;
esac
case "$SX_MODE" in
  parent) echo x > "$SX_PARENT/stray-$SX_MODE.txt";;
  loc) echo x > "$SX_PARENT/stray-loc.txt";;
  worktrees) mkdir -p "$SX_MAIN/.claude/worktrees/stray-dir";;
  own) git -C "$SX_MAIN" worktree add -q -b p1/side "$SX_MAIN/.claude/worktrees/side" phase-1;;
esac
echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; echo done
STUB
chmod +x "$sx/bin/claude"; git -C "$sx" add -A; gc "$sx" init; git -C "$sx" branch phase-1
# a comm that records the locale it runs in (the list is sorted under LC_ALL=C, so comm must run there too)
printf '#!/bin/sh\necho "${LC_ALL:-unset}" >> "$SX_COMMLOG"\nexec %s "$@"\n' "$(command -v comm)" > "$sx/bin/comm"; chmod +x "$sx/bin/comm"
sxrun() { (cd "$sx" && env -u LC_ALL LANG=en_US.UTF-8 SX_COMMLOG="$tmp/comm.log" PATH="$sx/bin:$PATH" GIAC_OUT="$sx/engine" SX_MAIN="$sx" SX_PARENT="$tmp" SX_MODE="$1" "$script" ron "sandbox task" --id "$2" --branch "p1/${2,,}" --checks none 2>&1); }
out="$(sxrun parent S1)"
grep -q '^RESULT #[0-9]* S1: MERGED' <<<"$out" || fail "A88: a stray file in the parent changed the run's result: $out"
grep -qE "S1: WARN new file outside the worktree: $tmp/stray-parent.txt\$" "$sx/.coord/log.md" || fail "A88: no WARN line for a file left in the main checkout's parent: $(grep S1 "$sx/.coord/log.md")"
[[ -f "$tmp/stray-parent.txt" ]] || fail "A88: the stray file was removed (it only warns)"
out="$(sxrun worktrees S2)"
grep -q '^RESULT #[0-9]* S2: MERGED' <<<"$out" || fail "A88: a stray folder in .claude/worktrees changed the run's result: $out"
grep -qE "S2: WARN new file outside the worktree: $sx/.claude/worktrees/stray-dir\$" "$sx/.coord/log.md" || fail "A88: no WARN line for a folder in .claude/worktrees: $(grep S2 "$sx/.coord/log.md")"
[[ -d "$sx/.claude/worktrees/stray-dir" ]] || fail "A88: the stray folder was removed (it only warns)"
out="$(sxrun own S3)"
grep -q '^RESULT #[0-9]* S3: MERGED' <<<"$out" || fail "A88: a run that made a worktree of its own did not merge: $out"
grep -q 'S3: WARN' "$sx/.coord/log.md" && fail "A88: the run's own new worktree is warned about: $(grep S3 "$sx/.coord/log.md")"
git -C "$sx" worktree remove --force "$sx/.claude/worktrees/side" 2>/dev/null; git -C "$sx" branch -D p1/side >/dev/null 2>&1
out="$(sxrun none S4)"
grep -q '^RESULT #[0-9]* S4: MERGED' <<<"$out" || fail "A88: a clean run did not merge: $out"
grep -q 'S4: WARN' "$sx/.coord/log.md" && fail "A88: a run that left nothing outside logs a WARN: $(grep S4 "$sx/.coord/log.md")"
# A88f2: names that sort differently in C and in en_US (SY99 before drafts in C) stay in the before-list; a new entry is reported
# once, the old ones not, and comm ran under LC_ALL=C
mkdir -p "$tmp/SY99" "$tmp/drafts"; : > "$tmp/comm.log"
out="$(sxrun loc S5)"
grep -q '^RESULT #[0-9]* S5: MERGED' <<<"$out" || fail "A88: the mixed-case run did not merge: $out"
[[ "$(grep -c 'S5: WARN' "$sx/.coord/log.md")" -eq 1 ]] && grep -qE "S5: WARN new file outside the worktree: $tmp/stray-loc.txt\$" "$sx/.coord/log.md" || fail "A88: mixed-case before-list: not exactly the one new file reported: $(grep S5 "$sx/.coord/log.md")"
[[ -s "$tmp/comm.log" ]] && ! grep -qv '^C$' "$tmp/comm.log" || fail "A88: comm did not run under LC_ALL=C: $(sort -u "$tmp/comm.log" | paste -sd' ' -)"

# A127: a row whose After names an id not merged on phase-1 stops before the worker (WAITS, exit 2, no worktree, no branch); the merge
# subjects decide, not the package files; a FIX id with no file waits; "–" and plain words wait for nothing; no row, or a task text, starts
aw="$tmp/aw"; mkdir -p "$aw/bin" "$aw/tools" "$aw/docs/shifts/packages" "$aw/app/node_modules/x"; git init -q -b main "$aw"
cp "$sb/tools/devlock.sh" "$aw/tools/"; cp "$sb/bin/npm" "$aw/bin/"; echo t > "$aw/app/keep"
cat > "$aw/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo APPROVED;;
  *) echo "worker called" >> "$AW/worker-called"; echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; echo done;;
esac
STUB
chmod +x "$aw/bin/claude"
{
  echo '### Lane B queue'; echo
  echo '| Step | What | Agent, model | Branch | After |'; echo '|---|---|---|---|---|'
  echo '| 1 | [R901](packages/R901.md) after an unmerged package | ron, Sonnet | `p1/r901` | R900 |'
  echo '| 2 | [R902](packages/R902.md) after a FIX id with no file | ron, Sonnet | `p1/r902` | G909f1 |'
  echo '| 3 | [R903](packages/R903.md) after a merged package whose file stayed | ron, Sonnet | `p1/r903` | R910 |'
  echo '| 4 | [R904](packages/R904.md) after a package whose f1 merged | ron, Sonnet | `p1/r904` | R911 |'
  echo '| 5 | [R905](packages/R905.md) after a dash | ron, Sonnet | `p1/r905` | – |'
  echo '| 6 | [R906](packages/R906.md) after plain words | ron, Sonnet | `p1/r906` | the v0.1.0 tag |'
  echo '| 7 | R908 after a package with no file and no merge subject | ron, Sonnet | `p1/r908` | R920 |'
  echo '| 8 | [R909](packages/R909.md) after one merged and one not | ron, Sonnet | `p1/r909` | R910, R900 |'
  echo '| 9 | [R912](packages/R912.md) after a FIX id that merged | ron, Sonnet | `p1/r912` | R913f1 |'
  echo; echo '### Another table'; echo
  echo '| 1 | [R907](packages/R907.md) not in a lane table | ron, Sonnet | `p1/r907` | R900 |'
} > "$aw/docs/shifts/brief.md"
for p in R900 R901 R902 R903 R904 R905 R906 R907 R908 R909 R910 R911 R912; do
  printf '### ron, %s: a sandbox package, branch `p1/%s`\nbody\n' "$p" "${p,,}" > "$aw/docs/shifts/packages/$p.md"
done
# thousands of older commits (> the 64 KB pipe buffer of `git log --format=%s`): grep -q on the newest subjects must not SIGPIPE git log under pipefail
for i in $(seq 1 4000); do printf 'commit refs/heads/main\ncommitter t <t@t> %s +0000\ndata 41\nfiller commit number %05d of the history\n\n' "$((1000000000 + i))" "$i"; done | git -C "$aw" fast-import --quiet
git -C "$aw" add -A; gc "$aw" init
gc "$aw" "Merge p1/ron-x: R910 (pipeline run 5)"; gc "$aw" "Merge p1/ron-y: R911f1 (pipeline run 6)"; gc "$aw" "Merge p1/ron-z: R913f1 (pipeline run 7)"
gc "$aw" "Merge p1/ron-w: R900x (pipeline run 8)"   # another id that merely starts with R900: not R900
git -C "$aw" branch phase-1; git -C "$aw" branch p1/r901
awrun() { (cd "$aw" && env PATH="$aw/bin:$PATH" AW="$aw" GIAC_OUT="$aw/engine" "$script" "$@" 2>&1); }
awstarts() { # <label> <id> [extra args]: the run is not stopped: the worker ran
  local label="$1" pid="$2"; shift 2; rm -f "$aw/worker-called"
  out="$(awrun ron "$pid" --checks none --no-merge "$@")"; rc=$?
  [[ -e "$aw/worker-called" ]] && ! grep -q 'WAITS' <<<"$out" || fail "A127: $label: $pid did not start (rc $rc): $out"
  git -C "$aw" worktree remove --force "$aw"/.claude/worktrees/pl-*-"${pid,,}" 2>/dev/null; git -C "$aw" branch -D "p1/${pid,,}" >/dev/null 2>&1
}
awwaits() { # <label> <id> <ids it waits for> [extra args]
  local label="$1" pid="$2" want="$3"; shift 3; rm -f "$aw/worker-called"
  out="$(awrun ron "$pid" --checks none --no-merge "$@")"; rc=$?
  grep -qE "^RESULT #[0-9]+ $pid: WAITS for $want\$" <<<"$out" && [[ $rc -eq 2 ]] || fail "A127: $label: $pid did not end WAITS for $want with exit 2 (rc $rc): $out"
  [[ ! -e "$aw/worker-called" ]] || fail "A127: $label: the worker ran for $pid"
  grep -qE "pipeline #[0-9]+ $pid: WAITS for $want\$" "$aw/.coord/log.md" || fail "A127: $label: no WAITS line in the log: $(tail -n 3 "$aw/.coord/log.md")"
  grep -q "$pid: NOT MERGED" "$aw/.coord/log.md" && fail "A127: $label: the wait is logged as NOT MERGED"
  ls "$aw"/.claude/worktrees/ 2>/dev/null | grep -qi "${pid}" && fail "A127: $label: a worktree was made for $pid"
}
awwaits "unmerged package" R901 R900
git -C "$aw" show-ref --verify --quiet refs/heads/p1/r901 || fail "A127: a wait removed the existing branch p1/r901"
git -C "$aw" branch -D p1/r901 >/dev/null; awwaits "unmerged package, no branch" R901 R900
git -C "$aw" show-ref --verify --quiet refs/heads/p1/r901 && fail "A127: a wait made the branch p1/r901"
awwaits "FIX id with no file" R902 G909f1
awwaits "one merged, one not" R909 R900
awstarts "merged id whose file stayed" R903
awstarts "FIX id that merged, a long history after its subject" R912
awstarts "merge subject of its f1" R904
awstarts "a dash" R905
awstarts "plain words" R906
awstarts "no file and no subject counts as merged" R908
awstarts "a FIX id that merged" R912
awstarts "no row in a lane table" R907
out="$(awrun ron "do the R901 thing" --id R901 --checks none --no-merge)"
grep -q 'WAITS' <<<"$out" && fail "A127: a task text with --id R901 is checked: $out"
git -C "$aw" branch p1/r901 2>/dev/null; out="$(awrun ron R901 --no-worker --checks none)"; rc=$?
grep -qE '^RESULT #[0-9]+ R901: WAITS for R900$' <<<"$out" && [[ $rc -eq 2 ]] || fail "A127: --no-worker R901 is not checked (rc $rc): $out"
out="$(awrun ron R901 --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^after: WAITS for R900 ' <<<"$out" && ! grep -q '^RESULT.*WAITS' <<<"$out" || fail "A127: a dry run does not note the wait and go on (rc $rc): $out"
# the lib function alone
# id_merged under pipefail with a long history: a stand-in git writes the matching subject first and far more than a pipe holds after it,
# so grep -q exits while git still writes (SIGPIPE, 141); the id must still count as merged
(set -o pipefail; source "$here/pipeline-lib.sh"
 git() { echo "Merge p1/x: R913f1 (pipeline run 7)"; seq 1 300000; }
 id_merged R913f1 phase-1 || echo "FAIL: A127: id_merged loses a merge subject when git log dies of SIGPIPE") 2>&1 | grep '^FAIL' >&2 && fails=$((fails + 1))
(cd "$aw" && source "$here/pipeline-lib.sh"
 [[ "$(after_ids "$aw/docs/shifts/brief.md" R909)" == $'R910\nR900' ]] || echo "FAIL: A127: after_ids of R909: $(after_ids "$aw/docs/shifts/brief.md" R909)"
 [[ -z "$(after_ids "$aw/docs/shifts/brief.md" R906)" ]] || echo "FAIL: A127: after_ids of plain words is not empty"
 [[ -z "$(after_ids "$aw/docs/shifts/brief.md" R907)" ]] || echo "FAIL: A127: after_ids reads a row outside the lane tables"
 [[ "$(after_waits "$aw/docs/shifts/brief.md" R909 phase-1)" == R900 ]] || echo "FAIL: A127: after_waits of R909: $(after_waits "$aw/docs/shifts/brief.md" R909 phase-1)") 2>&1 | grep '^FAIL' >&2 && fails=$((fails + 1))

# A258: a rerun after a usage limit skips the worker that already finished. The stand-in claude logs each agent's -n name to calls; a file
# limit-once names the agent kind (worker, fix, audit) that hits the CLI's limit once; typecheck fails until fixed.txt is on the branch
lr="$tmp/lr"; mkdir -p "$lr/bin" "$lr/tools" "$lr/docs/shifts" "$lr/app/node_modules/x"; git init -q -b main "$lr"
cp "$sb/tools/devlock.sh" "$lr/tools/"; : > "$lr/docs/shifts/brief.md"; echo t > "$lr/tracked"; echo t > "$lr/app/keep"
cat > "$lr/bin/claude" <<'STUB'
#!/bin/sh
name=""; prev=""; for a in "$@"; do [ "$prev" = "-n" ] && name="$a"; prev="$a"; done
echo "$name" >> "$LR/calls"
case "$name" in pl-*) kind=worker;; fix-*) kind=fix;; audit-*) kind=audit;; *) kind=other;; esac
case "$kind" in
  worker) echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work;;
  fix) echo f > fixed.txt; git add fixed.txt; git -c user.name=t -c user.email=t@t commit -qm fix;;
esac
if [ "$(cat "$LR/limit-once" 2>/dev/null)" = "$kind" ]; then rm -f "$LR/limit-once"; echo "You've hit your 5-hour limit"; exit 1; fi
if [ "$kind" = audit ]; then echo APPROVED; else echo "Last commit abc1234; done."; fi
STUB
cat > "$lr/bin/npm" <<'STUB'
#!/bin/sh
[ "$1" = ci ] && { mkdir -p node_modules/x; exit 0; }
if [ -n "$LR_TC_FAIL" ] && [ ! -e ../fixed.txt ]; then echo "error TS2322: x"; exit 1; fi
exit 0
STUB
chmod +x "$lr/bin/"*; git -C "$lr" add -A; gc "$lr" init; git -C "$lr" branch phase-1
lrrun() { (cd "$lr" && PATH="$lr/bin:$PATH" LR="$lr" GIAC_OUT="$lr/engine" "$script" annabell "limit task" --checks typecheck "$@" 2>&1); }
lrmark() { echo "$lr/.tasks/limit-resume/$1@$2"; }
workers() { grep -c '^pl-' "$lr/calls"; }
# (a) the audit hits the limit after the worker committed: exit 75, the marker names the worker's commit; the rerun starts no worker,
# runs the checks and the audit, merges, and removes the marker
: > "$lr/calls"; echo audit > "$lr/limit-once"
out="$(lrrun --id L1 --branch p1/lr-l1)"; rc=$?
[[ $rc -eq 75 ]] && grep -qE '^RESULT #[0-9]+ L1: LIMIT$' <<<"$out" || fail "A258 (a): an audit at a limit is not exit 75 (rc $rc): $out"
m="$(lrmark L1 p1/lr-l1)"; c="$(head -n1 "$m" 2>/dev/null)"
[[ -n "$c" ]] && git -C "$lr" merge-base --is-ancestor "$c" p1/lr-l1 && [[ "$(git -C "$lr" log -1 --format=%s "$c")" == work ]] || fail "A258 (a): no marker naming the worker's commit: $m: $c"
: > "$lr/calls"; l0="$(wc -l < "$lr/.coord/log.md")"
out="$(lrrun --id L1 --branch p1/lr-l1)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^RESULT #[0-9]+ L1: MERGED ' <<<"$out" || fail "A258 (a): the rerun did not merge (rc $rc): $out"
[[ "$(workers)" -eq 0 ]] && grep -q '^audit-' "$lr/calls" || fail "A258 (a): the rerun started a worker or no audit: $(paste -sd' ' "$lr/calls")"
tail -n +$((l0 + 1)) "$lr/.coord/log.md" | grep -qE "pipeline #[0-9]+ L1: worker finished in an earlier run \(${c:0:9}\); no new worker \(A258\)$" || fail "A258 (a): the skip is not logged: $(tail -n +$((l0 + 1)) "$lr/.coord/log.md")"
tail -n +$((l0 + 1)) "$lr/.coord/log.md" | grep -q 'L1: checks passed (round 0)' || fail "A258 (a): the rerun ran no checks"
[[ ! -e "$m" ]] || fail "A258 (a): the merged run left its marker"
# (b) the worker itself hits the limit: no marker; the rerun starts the worker again on the kept branch
: > "$lr/calls"; echo worker > "$lr/limit-once"
out="$(lrrun --id L2 --branch p1/lr-l2)"; rc=$?
[[ $rc -eq 75 && ! -e "$(lrmark L2 p1/lr-l2)" ]] || fail "A258 (b): a worker at a limit: rc $rc, or a marker was written: $out"
: > "$lr/calls"; out="$(lrrun --id L2 --branch p1/lr-l2)"; rc=$?
[[ $rc -eq 0 && "$(workers)" -eq 1 ]] && grep -qE '^RESULT #[0-9]+ L2: MERGED ' <<<"$out" || fail "A258 (b): the rerun after a worker's limit did not start the worker and merge (rc $rc): $(paste -sd' ' "$lr/calls") $out"
[[ "$(git -C "$lr" log --format=%s phase-1^1..phase-1^2 | grep -c '^work$')" -eq 2 ]] || fail "A258 (b): the rerun did not resume the kept branch (two work commits expected on it)"
# (c) a fix round hits the limit: the rerun starts no first worker, the failing check gets its fix round and the run merges
: > "$lr/calls"; echo fix > "$lr/limit-once"
out="$(LR_TC_FAIL=1 lrrun --id L3 --branch p1/lr-l3)"; rc=$?
[[ $rc -eq 75 && -s "$(lrmark L3 p1/lr-l3)" ]] && grep -q '^fix-' "$lr/calls" || fail "A258 (c): a fix round at a limit: rc $rc, or no marker: $out"
wt3="$(git -C "$lr" worktree list --porcelain | awk '/^worktree /{w=$2} $0=="branch refs/heads/p1/lr-l3"{print w}')"
git -C "$wt3" rm -q fixed.txt && git -C "$wt3" -c user.name=t -c user.email=t@t commit -qm 'undo the fix (the round hit its limit before it ended)'
: > "$lr/calls"; l0="$(wc -l < "$lr/.coord/log.md")"
out="$(LR_TC_FAIL=1 lrrun --id L3 --branch p1/lr-l3)"; rc=$?
[[ $rc -eq 0 && "$(workers)" -eq 0 ]] && grep -q '^fix-' "$lr/calls" && grep -qE '^RESULT #[0-9]+ L3: MERGED ' <<<"$out" || fail "A258 (c): the rerun after a fix round's limit (rc $rc): $(paste -sd' ' "$lr/calls") $out"
tail -n +$((l0 + 1)) "$lr/.coord/log.md" | grep -q 'L3: checks failed (round 0)' || fail "A258 (c): the rerun's check did not fail first: $(tail -n +$((l0 + 1)) "$lr/.coord/log.md")"
[[ ! -e "$(lrmark L3 p1/lr-l3)" ]] || fail "A258 (c): the merged run left its marker"
# (d) a marker of another id, of the same id on another branch, or naming a commit the branch lacks changes nothing
gc "$lr" other; oc="$(git -C "$lr" rev-parse HEAD)"; git -C "$lr" branch p1/lr-l4 phase-1; git -C "$lr" branch p1/lr-x "$oc"
mkdir -p "$lr/.tasks/limit-resume/L9@p1" "$lr/.tasks/limit-resume/L4@p1"
git -C "$lr" rev-parse p1/lr-l4 > "$(lrmark L9 p1/lr-l4)"; git -C "$lr" rev-parse p1/lr-x > "$(lrmark L4 p1/lr-x)"
echo "$oc" > "$(lrmark L4 p1/lr-l4)"   # on p1/lr-x, not on p1/lr-l4
: > "$lr/calls"; out="$(lrrun --id L4 --branch p1/lr-l4)"; rc=$?
[[ $rc -eq 0 && "$(workers)" -eq 1 ]] && grep -qE '^RESULT #[0-9]+ L4: MERGED ' <<<"$out" || fail "A258 (d): a marker of another id or branch, or of a commit not on the branch, skipped the worker (rc $rc): $(paste -sd' ' "$lr/calls") $out"
[[ -s "$(lrmark L9 p1/lr-l4)" && -s "$(lrmark L4 p1/lr-x)" ]] || fail "A258 (d): the run removed another id's or branch's marker"
# (e) a NOT MERGED rerun removes its marker (the phase-1 worktree is dirty at the queue entry)
: > "$lr/calls"; echo audit > "$lr/limit-once"
out="$(lrrun --id L5 --branch p1/lr-l5)"; rc=$?
[[ $rc -eq 75 && -s "$(lrmark L5 p1/lr-l5)" ]] || fail "A258 (e): no marker after an audit at a limit (rc $rc): $out"
echo dirty >> "$lr/.claude/worktrees/phase-1/tracked"
out="$(lrrun --id L5 --branch p1/lr-l5)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^RESULT #[0-9]+ L5: NOT MERGED \(phase-1 worktree not clean' <<<"$out" || fail "A258 (e): the dirty rerun is not NOT MERGED (rc $rc): $out"
[[ ! -e "$(lrmark L5 p1/lr-l5)" ]] || fail "A258 (e): a NOT MERGED run left its marker"
git -C "$lr/.claude/worktrees/phase-1" checkout -q tracked

# A256: --sync: a sync run (a clone's SYNC<k>, the merge-back) is audited by its conflict resolutions and its own commits, not by all of main
sy="$tmp/sy"; mkdir -p "$sy/bin" "$sy/tools" "$sy/docs/shifts" "$sy/app/node_modules/x"; git init -q -b main "$sy"
cp "$sb/tools/devlock.sh" "$sy/tools/"; cp "$sb/bin/npm" "$sy/bin/"; : > "$sy/docs/shifts/brief.md"
cat > "$sy/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) cat > "$SY_IN"; . "$JOUT"; jout "$*" APPROVED;;
  *) . "$JOUT"; jout "$*" done;;
esac
STUB
chmod +x "$sy/bin/claude"
syc() { git -C "$sy" -c user.name=t -c user.email=t@t commit -q "$@"; }
seq 1 12 > "$sy/f"; echo keep > "$sy/app/keep"; printf '.claude/\n.tasks/\n.coord/\naudit.stdin\nout.txt\n' > "$sy/.gitignore"; git -C "$sy" add -A; syc -m base
rl() { sed "$2s/.*/$3/" "$1" > "$1.n"; mv "$1.n" "$1"; }  # <file> <line> <text>: replace one line
# the clone's phase-1 changes line 2; "mainside" (main's phase-1, to be synced in) changes it another way, line 11 apart, and adds a file
git -C "$sy" checkout -q -b phase-1; rl "$sy/f" 2 CLONESIDE; git -C "$sy" add -A; syc -m "clone: change"
git -C "$sy" checkout -q -b mainside main; rl "$sy/f" 2 MAINSIDE; rl "$sy/f" 11 MAINLINE11; echo MAINONLYFILE > "$sy/main-only.txt"; git -C "$sy" add -A; syc -m "main: change"
# the sync branch: phase-1 plus main's merged in (conflict on line 2, resolved by hand), then a fix round's commit
git -C "$sy" checkout -q -b p1/sy1 phase-1; git -C "$sy" merge -q mainside >/dev/null 2>&1; seq 1 12 | sed '2s/.*/RESOLVED/;11s/.*/MAINLINE11/' > "$sy/f"
git -C "$sy" add f; syc -q -m "Merge mainside into p1/sy1"
echo fixround > "$sy/fix.txt"; git -C "$sy" add fix.txt; syc -m "fix: round"
git -C "$sy" checkout -q main
syrun() { (cd "$sy" && PATH="$sy/bin:$PATH" GIAC_OUT="$sy/engine" SY_IN="$sy/audit.stdin" "$@"); }
sy_in() { rm -f "$sy/audit.stdin"; local o; o="$(syrun "$script" ron "sync task" --id "$1" --branch "$2" --no-worker --checks none --no-merge "${@:3}" 2>&1)"; rc=$?; echo "$o" > "$sy/out.txt"; }
sy_in SY1 p1/sy1 --sync
[[ $rc -eq 0 && -s "$sy/audit.stdin" ]] || fail "A256: a --sync run did not reach the audit (rc $rc): $(tail -n 3 "$sy/out.txt")"
syin="$(cat "$sy/audit.stdin" 2>/dev/null)"
grep -q 'RESOLVED' <<<"$syin" && grep -q 'CLONESIDE' <<<"$syin" && grep -q 'MAINSIDE' <<<"$syin" || fail "A256: the sync input lacks the merge's remerge-diff (the resolution against both sides)"
grep -q 'MAINLINE11' <<<"$syin" && fail "A256: the sync input holds lines main changed without a conflict (not only the conflicted hunks)"
grep -q 'fix.txt' <<<"$syin" && grep -q 'fixround' <<<"$syin" || fail "A256: the sync input lacks the run's own non-merge commit in full"
grep -q 'MAINONLYFILE' <<<"$syin" && fail "A256: the sync input holds main's own change in full, not only in the stat"
grep -q 'main-only.txt *| *1 +' <<<"$syin" && grep -q 'audited where it was made' <<<"$syin" || fail "A256: the sync input has no stat with the 'audited where it was made' heading"
grep -q 'judge the resolutions and the run.s own commits; the stat lists what was audited elsewhere' <<<"$syin" || fail "A256: the sync criteria lack the one line"
a="$(grep -n 'remerge' <<<"$syin" | head -n1 | cut -d: -f1)"; b="$(grep -n 'fixround' <<<"$syin" | head -n1 | cut -d: -f1)"; c="$(grep -n 'audited where it was made' <<<"$syin" | head -n1 | cut -d: -f1)"
[[ -n "$a" && -n "$b" && -n "$c" && "$a" -lt "$b" && "$b" -lt "$c" ]] || fail "A256: the sync input is not in the order resolutions, own commits, stat ($a $b $c)"
# the other direction (the merge-back): the branch is main's side, the clone's branch is merged in; the id is not SYNC<k>
git -C "$sy" checkout -q -b clone main; rl "$sy/f" 2 NEXTSIDE; git -C "$sy" add -A; syc -m "next: change"; echo nextonly > "$sy/next-only.txt"; git -C "$sy" add -A; syc -m "next: file"
git -C "$sy" checkout -q -b p1/nb1 phase-1; git -C "$sy" merge -q clone >/dev/null 2>&1; seq 1 12 | sed '2s/.*/BACKRESOLVED/' > "$sy/f"; git -C "$sy" add f; syc -q -m "Merge clone"
echo revert >> "$sy/f"; syc -q -am "revert: next's factory change"; git -C "$sy" checkout -q main
sy_in NEXT1 p1/nb1 --sync
syin="$(cat "$sy/audit.stdin" 2>/dev/null)"
grep -q 'BACKRESOLVED' <<<"$syin" && grep -q 'NEXTSIDE' <<<"$syin" && grep -q "revert: next's factory change\|+revert" <<<"$syin" && grep -q 'next-only.txt *| *1 +' <<<"$syin" && ! grep -q '^+nextonly' <<<"$syin" || fail "A256: the other direction (NEXT1) is not audited by its resolution, its own commits and a stat"
# a clean merge: the one line
git -C "$sy" checkout -q -b clean-side main; echo cleanfile > "$sy/clean.txt"; git -C "$sy" add -A; syc -m "clean side"
git -C "$sy" checkout -q -b p1/sy3 phase-1; git -C "$sy" merge -q --no-ff -m "Merge clean-side" clean-side >/dev/null 2>&1; git -C "$sy" checkout -q main
sy_in SY3 p1/sy3 --sync
grep -q 'no conflicts: the merge resolved nothing by hand' "$sy/audit.stdin" || fail "A256: a clean merge does not give 'no conflicts: the merge resolved nothing by hand'"
# a plain run's input is unchanged: the diff section is `git diff -U5 phase-1...<sha>` and nothing of the sync
git -C "$sy" checkout -q -b p1/sy4 phase-1; echo plain > "$sy/plain.txt"; git -C "$sy" add -A; syc -m plain; git -C "$sy" checkout -q main
sy_in SY4 p1/sy4
psha="$(git -C "$sy" rev-parse p1/sy4)"; want="$(git -C "$sy" diff -U5 "phase-1...$psha")"
grep -q "^## Diff (git diff -U5 phase-1...$psha, the HEAD of p1/sy4, $(wc -l <<<"$want") lines)" "$sy/audit.stdin" && [[ "$(awk '/^## Diff /{p=1;next} /^## Behaviour changes/{p=0} p' "$sy/audit.stdin" | sed '/./,$!d' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}')" == "$want" ]] || fail "A256: a plain run's diff section changed"
grep -q 'audited where it was made\|resolutions' "$sy/audit.stdin" && fail "A256: a plain run's input mentions the sync sections"
# --sync on a branch with no merge commit since phase-1 is refused at the start
git -C "$sy" checkout -q -b p1/sy5 phase-1; echo p > "$sy/p5.txt"; git -C "$sy" add -A; syc -m p5; git -C "$sy" checkout -q main
sy_in SY5 p1/sy5 --sync
[[ $rc -eq 2 ]] && grep -q '^RESULT -: NOT STARTED (--sync: .*no merge commit' "$sy/out.txt" && [[ ! -s "$sy/audit.stdin" ]] || fail "A256: --sync with no merge commit is not refused at the start (rc $rc): $(tail -n 2 "$sy/out.txt")"
grep -q -- '--sync' <<<"$("$script" 2>&1 | head -n 1; sed -n 1,40p "$script")" || fail "A256: the usage lines do not document --sync"
# A256f1: that usage refusal logged NOT STARTED into the scratch coord dir (the default one above), never the main checkout's log
grep -q 'pipeline: NOT STARTED (usage' "$tmp/coord-default/log.md" 2>/dev/null || fail "A256f1: the no-argument usage call did not log into the scratch N62_COORD"

# A162: build-wasm.sh names a stock build by its variant: stock-<key> (gsl, read by pipeline-redfirst.sh), stock-base-<key>, stock-mpfi-<key>;
# two variants never share a key; the patched variants keep gsl, base, mpfi. Sourced (the script runs only when executed), nothing built.
bw="${A162_BUILD_WASM:-$here/../engine/giac/build-wasm.sh}"
bwv() { (set +eu; export WITH_GSL="$1" WITH_MPFI="$2" GIAC_PATCHES="$3"; source "$bw" && variant); }
bwk() { (set +eu; export WITH_GSL="$1" WITH_MPFI="$2" GIAC_PATCHES=none; source "$bw" && stock_key); }
kg="$(bwk 1 0)"; kb="$(bwk 0 0)"; km="$(bwk 0 1)"
[[ "$kg" =~ ^[0-9a-f]{16}$ ]] || fail "A162: stock_key is not 16 hex digits: '$kg'"
[[ "$kg" != "$kb" && "$kg" != "$km" && "$kb" != "$km" ]] || fail "A162: two variants share a stock key ($kg $kb $km)"
[[ "$(bwv 1 0 none)" == "stock-$kg" ]] || fail "A162: the default stock build is '$(bwv 1 0 none)', not stock-$kg"
[[ "$(bwv 0 0 none)" == "stock-base-$kb" ]] || fail "A162: WITH_GSL=0 GIAC_PATCHES=none is '$(bwv 0 0 none)', not stock-base-$kb"
[[ "$(bwv 0 1 none)" == "stock-mpfi-$km" ]] || fail "A162: WITH_MPFI=1 GIAC_PATCHES=none is '$(bwv 0 1 none)', not stock-mpfi-$km"
[[ "$(bwv 1 1 none)" == "stock-mpfi-$(bwk 1 1)" ]] || fail "A162: WITH_GSL=1 WITH_MPFI=1 GIAC_PATCHES=none is '$(bwv 1 1 none)'"
[[ "$(bwv 1 0 all)" == gsl && "$(bwv 0 0 all)" == base && "$(bwv 0 1 all)" == mpfi ]] || fail "A162: the patched variants changed: $(bwv 1 0 all) $(bwv 0 0 all) $(bwv 0 1 all)"
[[ "$(WITH_GSL=1 WITH_MPFI=0 GIAC_PATCHES=none "$bw" stock-key)" == "$kg" ]] || fail "A162: build-wasm.sh stock-key differs from the key of the stock-<key> directory"

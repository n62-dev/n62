#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-rounds.sh (A290): what a package run's rounds do: the agents, the checks and the pre-flight, the merge of phase-1
# into the branch, the queue entry and the audit beside the long checks. Definitions only; scripts/pipeline.sh sources it at its start
# (so a run reads all its code at once, whatever merges meanwhile) and calls them. The functions read pipeline.sh's variables (n, id,
# run, wt, branch, integ, agent, model, checks, ...) and helpers (log, runlog, die, integ_take, queue_leave, want_checks, changed).

# Run one headless agent; exit 75 on a usage limit. A84: agent_start starts it in the background (its pid in agent_pid), agent_end
# waits for it; run_agent does both.
agent_pid=""
agent_rc=0  # A146: the last agent's exit code (agent_end sets it)
agent_t0=0  # A147: when agent_start started the agent (SECONDS), for the heartbeat
agent_start() {  # <name> <log> <agent> <model> <effort> <stdin file> <prompt> [tool options...]
  local name="$1" out="$2" ag="$3" mdl="$4" eff="$5" input="$6" prompt="$7"; shift 7
  own_bg 'export N62_LOCK_PID=$$; cd "$1" && shift && timeout -k 60 14400 claude "$@"' "$wt" -p --agent "$ag" --model "$mdl" --effort "$eff" "${claude_common[@]}" "$@" -n "$name" "$prompt" < "$input" > "$out" 2> "$out.err"
  agent_pid="$own_bg_pid"; agent_t0=$SECONDS
}
# A88: before an agent and after it the run lists the top level of the main checkout's parent and of .claude/worktrees/, and logs
# each new entry; only a warning (nothing is removed or moved, the run's result never changes). Another lane may have made the entry.
stray_note() { stray_list "$main" > "$run/stray-before.txt" 2>/dev/null || : > "$run/stray-before.txt"; }
stray_warn() {
  local f
  while IFS= read -r f; do [[ -z "$f" ]] || log "pipeline #$n $id: WARN new file outside the worktree: $f"; done < <(LC_ALL=C comm -13 "$run/stray-before.txt" <(stray_list "$main" 2>/dev/null) 2>/dev/null || true)
  return 0
}
run_agent() { stray_note; agent_start "$@"; agent_end "$agent_pid" "$1" "$2"; stray_warn; }
# A147: while a worker runs, one log line every N62_HEARTBEAT_SECONDS (default 1800): slow and hung then look different in the log. The
# loop is the pipeline's own: kill -0 on the worker's pid and a one-second sleep in the foreground (never a pgrep -f loop); it ends
# with the worker, and own_wait then collects the exit code.
worker_heartbeat() {  # <pid> <log>
  local pid="$1" out="$2" hb="${N62_HEARTBEAT_SECONDS:-1800}" next c age
  [[ "$hb" =~ ^[0-9]+$ && "$hb" -gt 0 ]] || hb=1800
  next=$((agent_t0 + hb))
  while kill -0 "$pid" 2>/dev/null; do
    if (( SECONDS >= next )); then
      c="$(git -C "$wt" log -1 --format='%h %ct' phase-1..HEAD 2>/dev/null || true)"
      if [[ -n "$c" ]]; then age="${c%% *} $(( ($(date +%s) - ${c##* }) / 60 )) min ago"; else age="none"; fi
      log "pipeline #$n $id: worker alive $(( (SECONDS - agent_t0) / 60 )) min; last commit $age; reply $(( $(stat -c %s "$out" 2>/dev/null || echo 0) / 1024 )) kB"
      next=$((SECONDS + hb))
    fi
    sleep 1
  done
}
agent_end() {  # <pid> <name> <log>
  local name="$2" out="$3" rc=0
  [[ "$name" == audit-* ]] || worker_heartbeat "$1" "$out"
  own_wait "$1" || rc=$?
  agent_rc=$rc
  claude_unwrap "$out" "$([[ "$name" == audit-* ]] && echo audit || echo "$agent")" "$run/tokens.tsv"  # A259: before any read of the reply
  if [[ $rc -ne 0 ]] && grep -qiE "$LIMIT_RE" "$out" "$out.err"; then
    log "pipeline #$n $id: LIMIT during $name (claude exit $rc)"; echo "RESULT #$n $id: LIMIT"; exit 75
  fi
  runlog "$name: claude exit $rc; reply: $(tail -n 3 "$out" | tr '\n' ' ' | cut -c1-200)"
  return 0
}
# A146: agent_cut <who> ends the run when the agent that just ended was killed: timeout's 124 is the 4-hour limit, 137 its KILL 60 s
# later or the system's. A killed worker is not "done" (run 951 was logged so, and a fix round would have started the package again
# from nothing): no checks, no audit and no fix round on half a package; the branch and the worktree stay for the next run.
agent_cut() {  # <who: "worker" | "worker of fix round N">
  local why
  case $agent_rc in 124) why="reached the 4-hour limit" ;; 137) why="was killed (claude exit 137)" ;; *) return 0 ;; esac
  log "pipeline #$n $id: NOT MERGED (the $1 $why); branch $branch kept at $(git -C "$wt" log -1 --format=%h)"
  echo "RESULT #$n $id: NOT MERGED (the $1 $why; branch $branch, worktree $wt kept; see $run)"; exit 1
}

# The deterministic checks; the failing excerpt goes to $run/fail-<round>.txt.
excerpt() {  # the failing lines of a check log, capped (A83: docs-check's and the pre-flight lint's lines, the stage findings too)
  grep -nE 'FAIL|Error|error TS|✘|×|✗|AssertionError|Expected|Received|expected|Timed out|not ok|GOLDEN GATE FAILED|^(budget|path|lines|ids|research|index|lint|trust): |^ {2}(sweep|seq|casback|viewsweep|findcensus|unitsweep) (NEW|NOW PASSING|CHANGED|GONE)' -A4 "$1" | grep -vE '^[0-9]+[:-] *(✓|- +[0-9]+ \[|PASS )' | head -n 150 || true  # A83f1: a passing Playwright line (✓) that holds × is no failure; A130: nor a skipped one (-) or a golden stage line that starts with PASS
  [[ -s "$1" ]] && { echo "--- tail ---"; tail -n 30 "$1"; }
}
# Wall-clock tests: the Find 16 ms/key test, the golden units p95 bar, the solve.spec.ts persistence test, the clipboard
# poll of copy.spec.ts, two golden steps cases and two golden flags sub-tests (the patterns are in app/scripts/pipeline-logs.ts).
# When every failing item of a check is one of them the check runs once more, after the host is quiet (A51: quiet_wait); a
# second failure is a fix round.
TIMING_CHECKS=(vitest e2e golden)
timing_only() {  # <check> <log>
  local c; for c in "${TIMING_CHECKS[@]}"; do [[ "$c" == "$1" ]] && node "$wt/app/scripts/pipeline-logs.ts" timing "$1" "$2" && return 0; done
  return 1
}
rerun_timing() {  # <check> <log>: only the failing files, output appended to the log; A51: after the host is quiet
  quiet_wait | while IFS= read -r line; do runlog "$line"; done
  local files; mapfile -t files < <(node "$wt/app/scripts/pipeline-logs.ts" files "$1" "$2")
  case "$1" in
    vitest) own_sh 'cd "$1" && shift && FORCE_COLOR=0 NO_COLOR=1 FIND_INDEX=required timeout 900 npx vitest run "$@"' "$wt/app" "${files[@]}" >> "$2" 2>&1 < /dev/null;;
    e2e)    stage_ports_clear "$2.port" "$PW_PORT" && cat "$2.port" >> "$2" || { cat "$2.port" >> "$2"; rm -f "$2.port"; return 1; }; rm -f "$2.port"  # A316
            own_sh 'cd "$1" && shift && FORCE_COLOR=0 timeout 1800 npx playwright test "$@"' "$wt/app" "${files[@]}" >> "$2" 2>&1 < /dev/null;;
    golden) own_sh 'cd "$1" && timeout 2700 npm run -s golden' "$wt/app" >> "$2" 2>&1 < /dev/null;;
  esac
}
# A83: the cheap checks' commands, for run_checks and the pre-flight; size runs `npm run index` first (vite build imports the Find
# index, which vitest used to generate before size ran).
# golden_missing_in <worktree> (A285): golden_closure_missing on the worktree's tree, with the worktree's own pipeline-lib.sh (a branch that fixes GOLDEN_RE
# is checked against its fix; the pipeline's own copy when the tree has none).
golden_missing_in() {
  local lib="$1/scripts/pipeline-lib.sh"; [[ -f "$lib" ]] || lib="$self_dir/pipeline-lib.sh"
  GOLDEN_CLOSURE_ROOT="$1" timeout 120 bash -c 'source "$1" && golden_closure_missing' _ "$lib"
}
cheap_check() {  # <docs|trust|typecheck|size> <log>
  case "$1" in
    docs)      own_sh 'cd "$1" && timeout 300 node tools/docs-check.mjs --budgets warn && timeout 120 node tools/docs-check.test.mjs' "$wt" > "$2" 2>&1 < /dev/null;;  # A287: budgets bind at the pass
    trust)     # A279: the counts of tests/golden/README.md against the files; a stale one says how to refresh it
               own_sh 'cd "$1" && timeout 120 npm run -s trust:check' "$wt/app" > "$2" 2>&1 < /dev/null || {
                 echo 'trust: run `npm run trust:refresh` from app/ (needs the oracle venv) and commit what it rewrites: tests/golden/README.md' >> "$2"; return 1; };;
    typecheck) own_sh 'cd "$1" && timeout 900 npm run -s typecheck' "$wt/app" > "$2" 2>&1 < /dev/null;;
    textrules) own_sh 'cd "$1" && FORCE_COLOR=0 NO_COLOR=1 timeout 300 npx vitest run scripts/text-rules.test.ts' "$wt/app" > "$2" 2>&1 < /dev/null;;  # A320
    size)      own_sh 'cd "$1" && timeout 1800 npm run -s index && timeout 1800 npm run -s build && timeout 300 npm run -s size' "$wt/app" > "$2" 2>&1 < /dev/null;;
  esac
}
machine_end() {  # <check> <log>: a machine failure ends the run, no fix round (A24)
  host_cpu_drop; local mline; mline="$(grep -m1 -E "$MACHINE_RE" "$2" | cut -c1-160)"
  log "pipeline #$n $id: NOT MERGED (machine: $1: $mline); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (machine: $1: $mline; worktree $wt kept; see $2)"; exit 1
}
# A83: the pre-flight, after the worker and after each fix round, before queue_enter (--checks auto only): in the run's worktree,
# without integ, the lint rules (preflight_lint), the Docs step's files (docs_step_lint, A275; docsstep, free as docs is), docs, trust (A279; when the list has it, free as docs is), typecheck, the text-rules baseline test (A320;
# textrules, when the branch changed app/src/ or app/scripts/; seconds, no lock) and, when the list has it, size (under host-cpu). It stops at the
# first failure, writes preflight-<round>.txt and returns 1: a fix round, counted with the queue's. Every queue round runs the full list.
preflight() {  # <round>
  local round="$1" name out rc=0 list t0=$SECONDS
  [[ "$checks" == auto ]] || return 0
  list="$(want_checks)"; : > "$run/preflight-$round.txt"
  for name in lint docsstep docs trust typecheck textrules size; do
    case "$name" in
      lint|docsstep) ;;
      textrules) [[ -f "$wt/app/scripts/text-rules.test.ts" ]] && grep -qE '^app/(src|scripts)/' <<<"$(changed)" || continue;;  # A320
      *) [[ ",$list," == *",$name,"* ]] || continue;;
    esac
    out="$run/preflight-$round-$name.log"
    case "$name" in
      lint) preflight_lint "$wt" > "$out" 2>&1 || rc=1;;  docsstep) docs_step_lint "$wt" "$bundle" > "$out" 2>&1 || rc=1;;
      size) host_cpu_take "pipeline-$n" "pipeline #$n $id:" || die "host-cpu lock busy for 7200 s"
            cheap_check size "$out" || rc=1; host_cpu_drop;;
      *)    cheap_check "$name" "$out" || rc=1;;
    esac
    if [[ $rc -eq 1 ]]; then
      [[ "$name" == lint || "$name" == docsstep ]] || ! machine_failure "$out" || machine_end "$name" "$out"
      { echo "## $name failed (full log: $out)"
        [[ $name != textrules ]] || grep -E 'lines, baseline [0-9]' "$out" | head -n 20 || true  # A320: the counts first, for the log line
        excerpt "$out"; echo; } > "$run/preflight-$round.txt"
      runlog "pre-flight $name: FAILED ($((SECONDS - t0)) s)"; return 1
    fi
    runlog "pre-flight $name: ok"
  done
  runlog "pre-flight passed ($((SECONDS - t0)) s)"
}
# A84: golden, its stages, e2e, pwa and shell are the long checks: the audit starts before the first of them (audit_start), so it runs beside
# them; a round whose cheap checks (docs, typecheck, size, redfirst, vitest) fail starts no audit.
long_check() { case "$1" in golden|stages|e2e|pwa|shell) return 0;; *) return 1;; esac; }
# A276: a FIX of the audit ends the round's long checks: they would run on, holding integ and host-cpu, for a commit the fix round replaces.
# own_tick (pipeline-lib.sh own_sh, once a second while a long check runs) and run_checks (between the long checks) ask audit_fix_ready;
# on a FIX the running check's session gets TERM, KILL after 30 s (N62_STOP_GRACE), checks_stopped is set and run_checks goes to the fix round.
checks_stopped=0
audit_fix_ready() {  # succeeds when the audit has ended with a FIX (audit_finish ran: verdict, log line, audit_ran)
  [[ -n "$audit_pid" ]] && ! pid_running "$audit_pid" || return 1
  audit_finish
  [[ "$verdict" == FIX ]]
}
own_tick() {  # <pid of the running check's session>: 0 when the audit's FIX ended it
  audit_fix_ready || return 1
  checks_stopped=1; N62_KILL_GRACE="${N62_STOP_GRACE:-30}" session_kill "$1" || true
}
run_checks() {  # <round>; returns 1 and writes fail-<round>.txt on failure; once the cheap checks passed, the audit runs (audit_start)
  local round="$1" list name pre rc=0 why redwhy="" kind p1_engine="${N62_P1_ENGINE:-$GIAC_OUT}"
  [[ $engine_managed -eq 0 ]] || p1_engine="$engine_root/key-$p1key"
  list="$(want_checks)"; [[ ",$list," == *,stages,* ]] || list="${list//golden/golden,stages}"  # A25: the engine stages follow golden
  [[ -n "$list" ]] || { runlog "checks: none"; audit_start; host_cpu_drop; return 0; }  # A301: a host-cpu the queue took for the behaviour diff
  host_cpu_take "pipeline-$n" "pipeline #$n $id:" || die "host-cpu lock busy for 7200 s"
  : > "$run/fail-$round.txt"; checks_stopped=0; e2e_first_plan
  for name in ${list//,/ }; do
    pre=0; [[ $name != e2efirst ]] || { name=e2e; pre=1; }  # A309: the pre-step is e2e on the failed spec files, its tail included
    ! long_check "$name" || [[ -n "$audit_pid" || $audit_ran -eq 1 ]] || audit_start
    if long_check "$name" && audit_fix_ready; then  # A276: the FIX came before this long check started
      checks_stopped=1; log "pipeline #$n $id: checks stopped after audit FIX (round $round; $name ran 0 s)"; host_cpu_drop; return 0
    fi
    local out="$run/check-$round-$name.log" ct0=$SECONDS
    ! long_check "$name" || own_tick_on=1
    case "$name" in
      typecheck|size|docs|trust) cheap_check "$name" "$out" || rc=1;;  # A83
      vitest)    own_sh 'cd "$1" && timeout 1800 npm run -s index && FORCE_COLOR=0 NO_COLOR=1 FIND_INDEX=required timeout 1800 npm run -s test' "$wt/app" > "$out" 2>&1 < /dev/null || rc=1;;
      e2e)       e2e_run "$out" "$pre" || rc=1;;
      pwa)       # A306: the service worker's tests, the production build under vite preview; a port of the job's own (PW_PORT + 100)
                 stage_ports_clear "$out" "$(pwa_port "$PW_PORT")" && own_sh 'cd "$1" && FORCE_COLOR=0 PW_PWA_PORT="$2" timeout 1800 npm run -s test:pwa' "$wt/app" "$(pwa_port "$PW_PORT")" >> "$out" 2>&1 < /dev/null || rc=1;;  # A316: stale server on its port stopped or refused
      golden)    # A285 (A136): a module the golden gate runs that GOLDEN_RE misses fails the round before the gate runs
                 local gm="" gerr="$out.gm"  # a failing tool (golden_selected's own fallback) is logged and the gate runs
                 gm="$(golden_missing_in "$wt" 2> "$gerr")" || { runlog "A136: the closure check failed, GOLDEN_RE is unchecked: $(head -n 2 "$gerr" | tr '\n' ' ')"; gm=""; }
                 if [[ -n "$gm" ]]; then rc=1; echo "A136: modules the golden gate runs are not in GOLDEN_RE: $(paste -sd' ' - <<<"$gm")" > "$out"
                 else own_sh 'cd "$1" && timeout 2700 npm run -s golden' "$wt/app" > "$out" 2>&1 < /dev/null || rc=1; fi;;
      stages)    : > "$out"; local st sc=0
                 for st in "${ENGINE_STAGES[@]}"; do
                   [[ $checks_stopped -eq 0 ]] || break  # A276
                   echo "== $st" >> "$out"; own_sh 'cd "$1" && timeout 600 node "scripts/$2.ts"' "$wt/app" "$st" >> "$out" 2>&1 < /dev/null || sc=1
                 done
                 # each is a FAIL on NEW or NOW PASSING (the script's exit code too)
                 if [[ $sc -ne 0 ]] || stage_findings "$out" > /dev/null; then rc=1; fi;;
      shell)     # A47a: the shell tests (SELFTESTS); the full output in <log>.full, the FAIL lines here (never a machine failure: tests quote such lines)
                 local sr; selftest_run "$wt" "$out.full" > "$out.sr" || rc=1; sr="$(cat "$out.sr")"
                 { grep -E '^FAIL' "$out.full" | head -n 40 || true; echo "selftest: $sr (full output: $out.full)"; } > "$out";;
      redfirst)  # A71: "fail on the stock build": the stock engine (built once under host-cpu, reused) first; N62_STOCK_ENGINE names one instead
                 local stock=""
                 if red_first_stock_wanted "$spec_file"; then
                   if [[ -n "${N62_STOCK_ENGINE:-}" ]]; then stock="$N62_STOCK_ENGINE"
                   elif stock_engine_ensure "$integ" "$engine_root" "$run/engine-stock-build.log"; then stock="$stock_dir"
                   else why="stock engine: $engine_why"; rc=1; echo "red-first: $why" > "$out"; redwhy="$why"; fi
                 fi
                 if ! red_first_stock_wanted "$spec_file" || [[ -n "$stock" ]]; then
                   red_first "$wt" "$spec_file" "${p1_engine}" "$out" "$stock" > "$out.why" || { rc=1; why="$(cat "$out.why")"; echo "red-first: $why" >> "$out"; redwhy="$why"; }
                   # A67: no counted unit test (the red tests are e2e, or the in-place edits pass there): said in the log, and the checks go on
                   [[ $rc -ne 0 ]] || ! grep -q "^red-first: skipped (no new unit test" "$out" || log "pipeline #$n $id: $(head -n 1 "$out" | cut -c1-240)"
                 fi;;
      *) die "unknown check $name";;
    esac
    own_tick_on=0
    if [[ $checks_stopped -eq 1 ]]; then  # A276: the audit's FIX ended this check; the fix round gets the findings (the caller reads the audit)
      log "pipeline #$n $id: checks stopped after audit FIX (round $round; $name ran $((SECONDS - ct0)) s)"; host_cpu_drop; return 0
    fi
    if [[ $rc -eq 1 && ( "$name" == e2e || "$name" == vitest ) ]] && mm="$(node "$wt/app/scripts/pipeline-logs.ts" mismatch "$name" "$out")"; then
      # the parsed failures differ from the runner's own count: no timing re-run can be trusted; a failure for the fix round
      runlog "check $name: count mismatch: $mm"; echo "count mismatch: $mm" >> "$out"
    elif [[ $rc -eq 1 ]] && kind="$(rerun_kind "$name" "$out")"; then
      # every failing item is a wall-clock test, or an e2e failure the branch cannot have written (A129): run the check once more (not a fix round)
      runlog "check $name: re-run ($kind): $(node "$wt/app/scripts/pipeline-logs.ts" files "$name" "$out" | tr '\n' ' ')"; cp "$out" "$out.failed"
      rc=0; rerun_timing "$name" "$out" || rc=1
      [[ $rc -eq 0 ]] && { runlog "check $name: re-run ($kind) passed"; flake_log "$kind" "$out.failed"; } || runlog "check $name: re-run ($kind) failed"
    fi
    if [[ $rc -eq 1 ]]; then
      if [[ "$name" != shell ]] && machine_failure "$out"; then machine_end "$name" "$out"; fi
      [[ "$name" != e2e ]] || e2e_red="$round"
      { [[ "$name" != redfirst ]] || echo "checks failed: red-first (${redwhy:-every new test passes on phase-1})"; echo "## $name failed (full log: $out)"; excerpt "$out"; echo; } >> "$run/fail-$round.txt"
      runlog "check $name: FAILED"; fail_names "$name" "$out" "$run/fail-$round.names"; host_cpu_drop; return 1
    fi
    [[ "$name" != e2e ]] || e2e_passed "$round" "$out" "$pre"
    if [[ $pre -eq 1 ]]; then runlog "check e2e (the failed specs first): ok"; else runlog "check $name: ok"; fi
  done
  [[ -n "$audit_pid" || $audit_ran -eq 1 ]] || audit_start  # a list without a long check
  host_cpu_drop
  return 0
}

# sofia's model: auto = opus for --model opus or a diff in the input, engine client, units, engine (maths_re) or key layout.
# auto is a floor (A15): a gorge package or such a diff is audited by opus even when sonnet is named; the raise is logged.
resolve_audit_model() {
  local why=""
  if [[ "$model" == "opus" ]]; then why="worker model is opus"
  elif [[ "$agent" == "gorge" ]]; then why="gorge package"
  elif changed | grep -qE "$maths_re|^spec/keyboard\\.yaml"; then why="diff touches input, engine, units or the key layout"
  fi
  if [[ "$(model_cap "$coord")" == sonnet ]]; then  # A262: on Pro only a maths diff is audited by opus (a gorge package, the parser, engine or units)
    if [[ "$agent" == gorge ]] || changed | grep -qE "$maths_re"; then runlog "audit model opus under model-cap: a maths diff (A262)"; echo opus
    else [[ -z "$why" && "$audit_model" != opus ]] || runlog "audit model kept at sonnet by model-cap (A262)${why:+: $why}"; echo sonnet; fi
  elif [[ "$audit_model" == "opus" ]]; then echo opus
  elif [[ -n "$why" ]]; then
    [[ "$audit_model" == "auto" ]] || { log "pipeline #$n $id: audit model raised to opus: $why (line said $audit_model)"; runlog "audit model raised to opus: $why"; }
    echo opus
  else echo sonnet; fi
}

# A140: after a merge of phase-1 into the branch (the books of other runs, A287, or a pass deleted package files there; a conflict resolved
# with the branch's side, or the branch's own edit of a row, brings a link to one back): every link in tracked Markdown whose target is a
# missing docs/shifts/packages/*.md, for any id, becomes its text, in one commit of its own: the net under the books.
dead_links_drop() {
  local f c total=0 files=()
  while IFS= read -r f; do
    c="$(package_links_dead_strip "$wt" "$wt/$f" "$f")" || continue
    files+=("$f"); total=$((total + c))
  done < <(git -C "$wt" grep -lE '\]\([^) ]*\.md' -- '*.md' 2>/dev/null || true)
  [[ ${#files[@]} -gt 0 ]] || return 0
  if ! { git -C "$wt" add -- "${files[@]}" && git -C "$wt" commit -q -s -m "chore($id): drop links to deleted package files (A140)" -- "${files[@]}"; } > "$run/dead-links.log" 2>&1; then
    die "could not drop the links to deleted package files on $branch: $(tail -n 1 "$run/dead-links.log" | cut -c1-160)"
  fi
  log "pipeline #$n $id: dropped $total link(s) to deleted package files in ${#files[@]} file(s) on $branch ($(git -C "$wt" log -1 --format=%h)) (A140)"
}
# A321 (F646): a run cut inside a worker or fix round (usage limit, work cap, a kill) leaves the round's edits uncommitted in the kept
# worktree, and git then refuses the merge of phase-1. At the next run's start (the branch lock held) they become one WIP commit, which
# the checks and the audit judge with the rest: tracked changes and untracked files outside ignored paths, never a half-made
# node_modules copy. Only in a worktree the pipeline made (pl-*), never someone's own checkout. With unmerged files (a resolve round
# cut mid-merge) nothing is committed: merge_phase1 starts that round again. A commit that fails ends the run, the files named.
kept_wip_commit() {
  [[ "$wt" == */.claude/worktrees/pl-* && -z "$(git -C "$wt" diff --name-only --diff-filter=U)" ]] || return 0
  local pick=(-- . ':(exclude)app/node_modules.tmp.*' ':(exclude)app/node_modules.old.*') st files cut trailer out="$run/kept-wip.log"
  st="$(git -C "$wt" status --porcelain --untracked-files=all "${pick[@]}")"
  [[ -n "$st" ]] || git -C "$wt" rev-parse -q --verify MERGE_HEAD >/dev/null || return 0  # a resolved, uncommitted merge is concluded too
  files="$(cut -c4- <<<"$st" | tr '\n' ' ')"
  # the cut run: the last one before this that started on the branch (else the worktree's number); its trailer: the branch's last one
  cut="$({ grep -F " on $branch: started;" "$coord/log.md" 2>/dev/null || true; } | sed -nE 's/.*pipeline #([0-9]+) .*/\1/p' | awk -v n="$n" '$0 != n { last = $0 } END { print last }')"
  [[ -n "$cut" ]] || { cut="${wt##*/pl-}"; cut="${cut%%-*}"; }
  trailer="$(git -C "$wt" log --format='%(trailers:key=Co-Authored-By)' phase-1..HEAD | awk 'NF && !seen { print; seen = 1 }')"
  [[ -n "$trailer" ]] || trailer="Co-Authored-By: Claude <noreply@anthropic.com>"
  if ! { git -C "$wt" add -A "${pick[@]}" && git -C "$wt" commit -q -s -m "wip($id): uncommitted edits of run $cut, cut before its commit" -m "$trailer"; } > "$out" 2>&1; then
    die "could not commit the uncommitted edits of an earlier cut round in $wt: $(cut -c1-600 <<<"$files")($(git_error_line "$out"))"
  fi
  log "pipeline #$n $id: committed the uncommitted edits of an earlier cut round ($(git -C "$wt" log -1 --format=%h))"
}
# git_error_line <log of a failed git command>: its first `error:` or `fatal:` line, else its first line.
git_error_line() { { grep -m1 -E '^(error|fatal):' "$1" || head -n 1 "$1"; } | cut -c1-200; }
# A38: bring phase-1 into the branch (a branch that already contains it is left alone); a conflict is a resolve round for the agent.
# Sets merge_conflicts=1 when a resolve round ran; ends the run when it fails. A140: a merge that happened is followed by dead_links_drop.
merge_phase1() {
  merge_conflicts=0
  git -C "$wt" merge-base --is-ancestor phase-1 HEAD && return 0
  host_cpu_drop; log "pipeline #$n $id: merging phase-1 into $branch"  # A301: never under host-cpu (a resolve round; queue_cpu retakes it)
  if ! git -C "$wt" merge --no-edit --signoff phase-1 > "$run/premerge.log" 2>&1; then
    local conflicts r; conflicts="$(git -C "$wt" diff --name-only --diff-filter=U)"
    if [[ -z "$conflicts" ]]; then
      git -C "$wt" merge --abort >/dev/null 2>&1 || true
      local first last; first="$(git_error_line "$run/premerge.log")"; last="$(tail -n 1 "$run/premerge.log" | cut -c1-200)"
      [[ "$first" == "$last" ]] || first="$first ... $last"  # A321: git's own reason comes first, its last line says little
      die "merge of phase-1 into $branch failed without conflicts: $first"
    fi
    resolves=$((resolves + 1)); r="$run/resolve-$resolves"
    resolve_brief "$wt" "$branch" "$conflicts" > "$r.txt"
    merge_conflicts=1
    run_agent "resolve-$n-$resolves" "$r.log" "$agent" "$model" "$effort" "$r.txt" "$(resolve_prompt "$agent" "$branch" "$id")" "${worker_tools[@]}"
    if merge_unfinished "$wt"; then
      git -C "$wt" merge --abort >/dev/null 2>&1 || true
      die "conflicts merging phase-1 into $branch not resolved (files: $(tr '\n' ' ' <<<"$conflicts"); worktree $wt kept)"
    fi
    log "pipeline #$n $id: conflicts with phase-1 resolved by $agent"
  fi
  dead_links_drop
}

# A47b: the merge queue. The run takes integ (waits up to 7200 s, logged); while it holds it nothing else merges into phase-1, so
# the checks and the audit read the branch with today's phase-1 merged in, and that is what merges. A stop ends the run.
queue_stop() {  # <why>: leaves the queue and ends the run, the branch and the worktree kept
  queue_leave; log "pipeline #$n $id: NOT MERGED ($1); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED ($1; branch $branch, worktree $wt kept)"; exit 1
}
dirty_stop() {  # an edit nobody took integ for (rules section 4 point 5): stop rather than merge into it (A24)
  queue_leave; log "pipeline #$n $id: NOT MERGED (phase-1 worktree not clean); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (phase-1 worktree not clean; branch $branch, worktree $wt kept)"; exit 1
}
# A301: queue_entry, then queue_cpu_wait while host-cpu is busy (the queue's lock helpers are in pipeline-lockwaits.sh)
# Called bare, never in a condition (set -e holds inside): host-cpu needed and busy sets entry_busy (nothing but integ is held then).
queue_entry() {  # under integ
  integ_clean "$integ" || dirty_stop
  merge_phase1
  entry_conflicts=$((entry_conflicts | merge_conflicts))
  queue_node_modules; [[ $entry_busy -eq 0 ]] || return 0  # the merge may have brought a new dependency
  if [[ $engine_managed -eq 1 ]]; then  # phase-1's engine as it is now (red-first; promoted by the last merge, so usually a copy)
    p1key="$(engine_key "$main" phase-1)"
    engine_built "$p1key" || queue_cpu || { entry_busy=1; return 0; }
    engine_ensure "$integ" "$p1key" "$engine_root" "$engine_log" || die "engine build (phase-1, key $p1key): $engine_why"
    engine_built "$(engine_key "$wt" HEAD)" || queue_cpu || { entry_busy=1; return 0; }
  fi
  select_engine  # the merge may have changed the key
  if ! queue_wants_cpu; then host_cpu_drop; elif ! queue_cpu; then entry_busy=1; fi
}
first_entry=1
queue_enter() {
  log "pipeline #$n $id: in the queue (round $rounds)"
  integ_take "pipeline-$n" "pipeline #$n $id:" || queue_stop "integ lock busy for 7200 s"
  in_queue=1; entry_conflicts=0; queue_tries=0
  while :; do entry_busy=0; queue_entry; [[ $entry_busy -eq 1 ]] || break; queue_cpu_wait; done
  [[ $queue_tries -lt 2 ]] || log "pipeline #$n $id: integ and host-cpu held after $queue_tries waits for host-cpu"
  [[ $nowork -eq 0 || $first_entry -eq 0 ]] || { rounds=$((rounds + entry_conflicts)); counted=$((counted + entry_conflicts)); }  # review-only: its first resolve round is a fix round (A10), the only one the new counter takes (A124)
  first_entry=0
}

# A84: the audit beside the long checks. audit_start, from run_checks once the cheap checks passed (host-cpu held): the commit it reads
# (only that sha is merged, A17), its input with the behaviour diff (A18; it runs engines, so under host-cpu and before golden or e2e
# start, never beside their wall-clock tests), then sofia in the background. audit_finish waits for her and sets verdict.
audit_pid=""
audit_start() {
  local took=0
  audited="$(git -C "$wt" rev-parse HEAD)"; runlog "audit $rounds reads $audited"
  if [[ $sync -eq 1 ]]; then  # A256: the resolutions, the run's own commits, a stat of the rest (audited where it was made)
    sync_diff "$wt" "$audited" > "$run/audit-$rounds.diff"
    { cat "$run/criteria.md"; echo "- Sync run (--sync): judge the resolutions and the run's own commits; the stat lists what was audited elsewhere."; echo
      echo "## Sync diff (the merge commits' conflict resolutions, then the run's own commits, then a stat; $branch at $audited, $(wc -l < "$run/audit-$rounds.diff") lines)"; audit_diff_trim < "$run/audit-$rounds.diff"; } > "$run/audit-$rounds.in"
  else
    git -C "$wt" diff -U5 "phase-1...$audited" > "$run/audit-$rounds.diff"
    { cat "$run/criteria.md"; echo; echo "## Diff (git diff -U5 phase-1...$audited, the HEAD of $branch, $(wc -l < "$run/audit-$rounds.diff") lines)"; audit_diff_trim < "$run/audit-$rounds.diff"; } > "$run/audit-$rounds.in"
  fi
  if changed | behaviour_selected; then  # A18: once per audit round, 20-minute cap
    [[ $host_cpu_held -eq 1 ]] || { host_cpu_take "pipeline-$n" "pipeline #$n $id:" || die "host-cpu lock busy for 7200 s"; took=1; }
    b_p1="${N62_P1_ENGINE:-$GIAC_OUT}"; [[ $engine_managed -eq 0 ]] || b_p1="$engine_root/key-$p1key"  # A53: phase-1's engine for A
    behaviour_section "$integ" "$wt" "$run/behaviour-$rounds.md" "$b_p1" "$GIAC_OUT"; { echo; cat "$run/behaviour-$rounds.md"; } >> "$run/audit-$rounds.in"
    [[ $took -eq 0 ]] || host_cpu_drop
  else { echo; echo "## Behaviour changes"; echo "none (the diff touches no engine, input or units code)"; } >> "$run/audit-$rounds.in"; fi
  audit_prompt="AUDIT pipeline run $n, package $id, branch $branch. On stdin: the acceptance criteria, then the diff against phase-1 (the checks run meanwhile; judge the diff). Judge the diff against the criteria and docs/rules-core.md only; read other files only to check a claim in the diff. Look for: a criterion not met; expected values without a trustworthy source; a new parser token without its round-trip case; a fixed bug without a regression test; files outside the task's scope; keys that move; missing SPDX lines; a dependency missing from THIRD_PARTY.md. After the diff, the section Behaviour changes lists inputs whose result differs from phase-1: call each change wanted (named in the criteria Done when) or not; a change not wanted is a FIX finding. Reply with the single word APPROVED on the first line, or FIX on the first line followed by at most five findings, each with file:line, the concrete failure and the fix. Nothing else."
  [[ $sync -eq 0 ]] || audit_prompt+=" This is a sync run (--sync): instead of the whole diff the input holds the merge commits' conflict resolutions (the remerge-diff: only the hunks resolved by hand), the run's own commits in full and a stat of the rest, which was audited where it was made; judge the resolutions and the run's own commits."
  agent_start "audit-$n-$rounds" "$run/audit-$rounds.log" sofia "$(resolve_audit_model)" high "$run/audit-$rounds.in" "$audit_prompt" "${audit_tools[@]}"
  audit_pid="$agent_pid"; runlog "audit $rounds started beside the long checks"
}
audit_finish() {
  agent_end "$audit_pid" "audit-$n-$rounds" "$run/audit-$rounds.log"; audit_pid=""; audit_ran=1
  verdict="$(grep -m1 -oE '^(APPROVED|FIX)' "$run/audit-$rounds.log" || true)"
  if [[ "$verdict" == APPROVED ]]; then log "pipeline #$n $id: audit APPROVED (round $rounds)"
  else log "pipeline #$n $id: audit ${verdict:-unclear} (round $rounds): $(grep -vE '^(FIX|APPROVED)?$' "$run/audit-$rounds.log" | head -n 1 | cut -c1-120)"; fi
}

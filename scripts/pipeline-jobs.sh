#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-jobs.sh (A290): the jobs of scripts/pipeline.sh that are not a package's run: pass, device, flakes, nightly, report
# and selftest, one block each. Sourced by pipeline.sh after its shared helpers (log, die, the integ lock, node_modules), with its
# arguments: a block whose name is $1 runs and exits, otherwise sourcing does nothing. Never run alone.

# ---------- subcommand: pass ----------
if [[ "${1:-}" == "pass" ]]; then
  [[ $# -ge 3 ]] || die "usage: pipeline.sh pass <n> \"<IDs>\" [\"<open questions>\"]"
  n="$2"; ids="$3"; open="${4:-none}"
  [[ "$n" =~ ^[0-9]+$ ]] || die "usage: pipeline.sh pass <n> \"<IDs>\" [\"<open questions>\"]"
  if [[ "${5:-}" == "--dry-run" || "${4:-}" == "--dry-run" ]]; then
    [[ "$open" == "--dry-run" ]] && open=none
    export PW_PORT="$(job_port "$(peek_number "$tasks")")"
    integ="$(integ_dir)"; : "${integ:=$main/.claude/worktrees/phase-1}"  # shown, never created
    echo "DRY RUN: Opus pass $n on: $ids; open questions: $open; PW_PORT=$PW_PORT; first tools/devlock.sh acquire pass pass-$n ${N62_PASS_WAIT:-9000} (A86: one pass at a time; a wait is logged once, past it: RESULT pass $n: NOT RUN (pass lock busy for <s> s), no number, branch or worktree taken), held to the end; worktree $main/.claude/worktrees/pass-$n on branch p1/pass-$n from phase-1 (A85: no integ while sofia runs); then under integ: phase-1 merged into the branch (a conflict: one resolve round by sofia, the runs' prompt, A287), node tools/docs-check.mjs with the hard budgets (a failure: one room round by a fresh sofia with the failing lines, decisions.md The docs budgets stay and the archive rules, A287), git -C $integ merge --no-ff --signoff (nothing when no file changed); starts nothing"; echo "RESULT pass $n: DRY RUN"; exit 0
  fi
  need_jq >/dev/null || die "$(need_jq)"  # A259: the replies are JSON
  ensure_integ
  # A86: one pass at a time: the pass lock before the pass number and the branch, held to the end (the EXIT trap drops it), so a second
  # pass branches from phase-1 after the first's merge and never conflicts with it. Runs and integ are not touched. The wait (9000 s)
  # outlasts a whole pass (sofia's 7200 s plus its merge). Lock order: pass, then integ, nodemods, host-cpu.
  pass_held=0; pass_owner="pass-$n"
  pass_lock_drop() { [[ $pass_held -eq 1 ]] || return 0; tools/devlock.sh release pass "$pass_owner" >/dev/null 2>&1 || true; pass_held=0; }
  trap 'owned_kill; host_cpu_drop; nodemods_drop; integ_drop; pass_lock_drop' EXIT
  if ! lock_wait pass "$pass_owner" "Opus pass $n:" "${N62_PASS_WAIT:-9000}" quiet; then
    log "Opus pass $n: NOT RUN (pass lock busy for $lock_waited s; held by $(cat "$coord/locks/pass/owner" 2>/dev/null || echo '?'))"
    echo "RESULT pass $n: NOT RUN (pass lock busy for $lock_waited s)"; exit 2
  fi
  pass_held=1
  [[ $lock_was_busy -eq 0 ]] || log "Opus pass $n: waited $lock_waited s for the pass lock"
  read -r job used < <(take_number "$tasks" "$n") || die "pass $n: the counter lock is busy"
  [[ -n "${used:-}" ]] || die "pass $n: no pass number taken"
  export PW_PORT="$(job_port "$job")"  # a pass's e2e never meets a dev server of another job
  [[ "$used" == "$n" ]] || log "Opus pass $n: pass number $n is taken; this pass is $used"
  n="$used"; id="(Opus pass)"; run="$tasks/pass-$n"; mkdir -p "$run"; echo $$ > "$run/pid"
  # A85: the pass works on its own branch p1/pass-<n> from phase-1 in its own worktree, so it reads one unmoving HEAD without integ;
  # it takes integ only at the end, to merge what it committed (pass_merge).
  pbranch="p1/pass-$n"; wt="$main/.claude/worktrees/pass-$n"; base="$(git rev-parse phase-1)"
  ! git show-ref --verify --quiet "refs/heads/$pbranch" || die "pass $n: branch $pbranch exists"
  git worktree add -q -b "$pbranch" "$wt" "$base" > "$run/worktree.log" 2>&1 || die "pass $n: no worktree $wt: $(tail -n 1 "$run/worktree.log")"
  setup_node_modules "$wt"  # nodemods alone, as a run's start (integ only for a stale phase-1 copy)
  pass_model=opus; pass_tools=(); [[ "$(model_cap "$coord")" != sonnet ]] || { pass_model=sonnet; pass_tools=(--disallowedTools Agent); }  # A262: no opus subagent either
  log "Opus pass $n (job $job, PW_PORT $PW_PORT): spawned sofia ($pass_model) on: $ids; waiting."
  prompt="Opus pass $n of the night shift: follow \"Opus pass (instructions for the Opus agent)\" in docs/shifts/brief.md section 0c for packages $ids. Open questions from the log: $open. You run in your own worktree $wt on branch $pbranch, made from phase-1 at ${base:0:9}: run the checks there and commit your doc changes there with git commit -s and the Opus trailer (where the brief says to work in the phase-1 worktree or to commit on phase-1, this replaces it); leave nothing uncommitted (the pipeline then merges nothing); switch no branch and touch no other worktree. The log is $coord/log.md. Run any e2e with PW_PORT=$PW_PORT (exported; do not change it). After your reply the pipeline takes the integration lock (integ), merges phase-1 into your branch, runs the docs check and merges the branch into phase-1, so your FIX and QUEUE lines apply to phase-1 after that merge: do not take or release integ yourself, whatever the brief says. Reply in exactly the form the section gives (OPUS PASS, VERDICT, FIX lines, QUEUE, NOTES)."
  rm -f "$run/tokens.tsv"
  set +e
  own_sh 'export N62_LOCK_PID=$$; cd "$1" && shift && timeout -k 60 7200 claude "$@"' "$wt" -p --agent sofia --model "$pass_model" --effort high "${claude_common[@]}" ${pass_tools[@]+"${pass_tools[@]}"} -n "pass-$n" "$prompt" < /dev/null > "$run/reply.md" 2> "$run/stderr.log"
  rc=$?; set -e
  claude_unwrap "$run/reply.md" sofia "$run/tokens.tsv"; log "pipeline #$job pass-$n: $(tokens_summary "$run/tokens.tsv")"  # A259
  # A85f: what she left uncommitted (untracked files too) is never merged nor deleted: the branch and the worktree are kept
  dirty="$(git -C "$wt" status --porcelain 2>/dev/null | head -n 5 | cut -c4- | paste -sd' ' -)"
  # pass_merge: what the pass committed, into phase-1 under integ; sets merged (the RESULT's note). A conflict or a failing docs check
  # leaves phase-1 as it was and keeps the branch and the worktree; so does uncommitted work (nothing is merged then).
  pass_kept() {  # <why>
    merged="NOT MERGED ($1)"; log "Opus pass $n: NOT MERGED ($1); branch $pbranch kept, worktree $wt"
  }
  pass_merge() {
    local tip mc files l
    if [[ -n "$dirty" ]]; then pass_kept "uncommitted changes in $wt: $dirty"; return 0; fi
    if git diff --quiet "$base" "refs/heads/$pbranch" --; then
      merged="nothing to merge"; log "Opus pass $n: changed no file; nothing to merge (integ not taken)"
      git worktree remove --force "$wt" >/dev/null 2>&1 || true; claude_scratch_remove "$wt"
      git -C "$integ" branch -d "$pbranch" >/dev/null 2>&1 || true; return 0
    fi
    integ_take "pass-$n" "Opus pass $n:" || { pass_kept "integ lock busy for 7200 s"; return 0; }
    integ_clean "$integ" || { pass_kept "phase-1 worktree not clean"; return 0; }
    if [[ "$(git -C "$wt" rev-parse --abbrev-ref HEAD)" != "$pbranch" ]]; then pass_kept "the worktree is not on $pbranch"; return 0; fi
    if ! git -C "$wt" merge --no-edit --signoff phase-1 > "$run/premerge.log" 2>&1; then  # A287: a conflict gets one resolve round first
      files="$(git -C "$wt" diff --name-only --diff-filter=U)"
      if [[ -z "$files" ]] || ! pass_resolve "$files"; then
        merge_unfinished "$wt" && git -C "$wt" merge --abort >/dev/null 2>&1 || true
        if [[ -n "$files" ]]; then pass_kept "conflict merging phase-1 into $pbranch: $(paste -sd' ' - <<<"$files")"
        else pass_kept "merge of phase-1 into $pbranch failed: $(tail -n 1 "$run/premerge.log" | cut -c1-160)"; fi
        return 0
      fi
      log "Opus pass $n: conflicts with phase-1 resolved by sofia"
    fi
    if ! own_sh 'cd "$1" && timeout -k 10 300 node tools/docs-check.mjs' "$wt" > "$run/docs-check.log" 2>&1 < /dev/null; then  # the hard budgets
      l="$(grep -m1 -vE '^[[:space:]]*$' "$run/docs-check.log" | cut -c1-160)"
      if ! pass_room "$run/docs-check.log" || ! own_sh 'cd "$1" && timeout -k 10 300 node tools/docs-check.mjs' "$wt" > "$run/docs-check-2.log" 2>&1 < /dev/null; then
        pass_kept "docs check failed: ${l:-no output}; one room round did not mend it"; return 0
      fi
      log "Opus pass $n: the room round mended the docs check ($(git -C "$wt" log -1 --format=%h))"
    fi
    tip="$(git -C "$wt" rev-parse HEAD)"
    weight_check "$tip" "" || { pass_kept "$weight_why"; return 0; }  # A250
    if git -C "$integ" merge --no-ff --signoff -m "Merge $pbranch: Opus pass $n" "$tip" > "$run/merge.log" 2>&1; then
      mc="$(git -C "$integ" rev-parse --short HEAD)"; merged="MERGED $mc"
      log "Opus pass $n: MERGED $mc"
      git worktree remove --force "$wt" >/dev/null 2>&1 || true; claude_scratch_remove "$wt"
      git -C "$integ" branch -d "$pbranch" >/dev/null 2>&1 || true
    else
      l="$(merge_failure_reason "$integ" "$run/merge.log")"; git -C "$integ" merge --abort >/dev/null 2>&1 || true
      pass_kept "$l"
    fi
  }
  merged=""; pass_merge
  [[ $integ_held -eq 0 ]] || { log "Opus pass $n: integ released after $((SECONDS - integ_t0)) s"; integ_drop; }
  if [[ $rc -ne 0 ]] && grep -qiE "$LIMIT_RE" "$run/stderr.log" "$run/reply.md"; then
    log "Opus pass $n: LIMIT (claude exit $rc; $merged)"; echo "RESULT pass $n: LIMIT"; exit 75
  fi
  # the reply from its last OPUS PASS line on (A17, A85); reply.md keeps it whole
  { echo "- $(date +%H:%M) $(lane_tag)Opus pass $n reply:"; from_opus_pass "$run/reply.md" | sed 's/^/    /'; } >> "$coord/log.md"
  from_opus_pass "$run/reply.md"; echo "RESULT pass $n: done (exit $rc; $merged)"; exit 0
fi

# ---------- subcommand: device ----------
# A33: the core list on the night's device ($ANDROID_SERIAL) after an Opus pass; never stops the night (exit 0 always).
if [[ "${1:-}" == "device" ]]; then
  [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]] || die "usage: pipeline.sh device <n> [--dry-run]"
  n="$2"; dev="${ANDROID_SERIAL:-}"; run="$tasks/device-$n"
  if [[ "${3:-}" == "--dry-run" ]]; then
    integ="$(integ_dir)"; : "${integ:=$main/.claude/worktrees/phase-1}"
    echo "DRY RUN: device step $n on ${dev:-<ANDROID_SERIAL unset: DEVICE SKIPPED>}; output in $run; at most 30 minutes (60 on an emulator)"
    echo "1. under integ, then nodemods, then host-cpu (device-$n; integ and nodemods wait up to 7200 s; host-cpu is only tried: busy, integ and nodemods are released while the step waits for it, at most 7200 s in all, then tried again, A303; the build runs npm ci in the phase-1 worktree, A54): (cd $integ && NO_LOCK=1 tools/device-build.sh --test) = the test APK of phase-1's HEAD, built in a session of its own under the host-cpu lock this step holds (build.sh's own lock is off); the APK copied to $run; host-cpu released; the runner's own tree (A56): git archive <sha> into $run/tree, cp -al $integ/app/node_modules $run/tree/app/node_modules; nodemods and integ released"
    echo "2. $run/tree/tools/devlock.sh acquire ${dev:-<serial>} device-$n-install 600; adb -s ${dev:-<serial>} install -r $run/n62.apk (our app only); release"
    echo "3. ANDROID_SERIAL=${dev:-<serial>} $run/tree/tools/core-device.sh   (A32's runner from the run's tree, no lock held: npx --no-install; holds the device lock, stay-awake and restore); the tree removed after a CORE DEVICE line, kept on a skip"
    echo "4. log: - HH:MM pipeline device $n: CORE DEVICE <p>/<a> (known <k>, new <ids or none>) on <sha>"
    echo "skipped, never failed (exit 0): integ busy for 7200 s, host-cpu busy for 7200 s in all, a dirty phase-1 worktree, no device or unauthorized, battery under 10 % (not an emulator on AC), screen locked (KEYCODE_WAKEUP and wm dismiss-keyguard, then dumpsys window isKeyguardShowing=true; checked before the build and again before the runner), a build failure -> DEVICE SKIPPED (<why>)"
    echo "RESULT device $n: DRY RUN"; exit 0
  fi
  ensure_integ; mkdir -p "$run"
  job="$(take_number "$tasks")" || die "device $n: the counter lock is busy"; export PW_PORT="$(job_port "$job")"
  skip() { log "pipeline device $n: DEVICE SKIPPED ($*)"; echo "RESULT device $n: DEVICE SKIPPED ($*)"; exit 0; }
  [[ -n "$dev" ]] || skip "ANDROID_SERIAL not set"
  st="$(timeout -k 5 20 adb -s "$dev" get-state 2>&1 | tr -d '\r' | tail -n1 || true)"
  [[ "$st" == device ]] || skip "device $st"
  batt="$(timeout -k 5 20 adb -s "$dev" shell dumpsys battery 2>/dev/null | tr -d '\r' || true)"
  bat="$(awk '/^ *level:/{print $2}' <<<"$batt")"
  # A317: an emulator on AC has no battery to save
  [[ "$dev" == emulator-* ]] && grep -q 'AC powered: true' <<<"$batt" || [[ -z "$bat" || "$bat" -ge 10 ]] || skip "battery $bat %"
  locked() {  # wake, then dismiss a keyguard without a PIN (a swipe one, as stay-awake.sh does); a PIN or pattern keeps isKeyguardShowing=true
    timeout -k 5 20 adb -s "$dev" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
    timeout -k 5 20 adb -s "$dev" shell wm dismiss-keyguard >/dev/null 2>&1 || true; sleep 1
    local w; w="$(timeout -k 5 20 adb -s "$dev" shell dumpsys window 2>/dev/null | tr -d '\r' || true)"  # captured first: grep -q would SIGPIPE adb
    grep -q 'isKeyguardShowing=true' <<<"$w"
  }
  locked && skip "screen locked"
  # A47b: integ while the APK is built (one HEAD, no merge meanwhile), released before the device run; build.sh takes host-cpu itself
  trap 'owned_kill; host_cpu_drop; nodemods_drop; integ_drop' EXIT
  integ_take "device-$n" "pipeline device $n:" || skip "integ lock busy"
  # nodemods inside integ: build.sh's npm ci (A47bf1) and the runner's own tree (A56): no start's copy, other npm ci or merge meets them
  nodemods_take "device-$n" "pipeline device $n:" || skip "nodemods lock busy"
  # A54: host-cpu after integ and nodemods, around the build only (build.sh runs npm ci, the index and vite build before its own lock).
  # A303: only tried; busy, integ and nodemods are released while the step waits for it (cpu_wait_released), so the lanes merge meanwhile
  cpu_waited=0; cpu_said=0
  until host_cpu_try "device-$n"; do cpu_wait_released "device-$n" "pipeline device $n:" "the step" || skip "$lock_why"; done
  integ_clean "$integ" || skip "phase-1 worktree not clean"; sha="$(git -C "$integ" rev-parse --short HEAD)"  # the HEAD it now holds
  t0=$SECONDS; rm -f "$run/n62.apk"
  rc=0; own_sh 'cd "$1" && NO_LOCK=1 timeout -k 60 1200 tools/device-build.sh --test' "$integ" > "$run/build.log" 2>&1 < /dev/null || rc=$?
  host_cpu_drop
  [[ $rc -ne 0 || ! -f "$integ/dist/n62.apk" ]] || cp "$integ/dist/n62.apk" "$run/n62.apk" || rc=1
  tree="$run/tree"; tinfo=""; [[ $rc -ne 0 ]] || tinfo="$(device_tree "$integ" "$sha" "$tree" 2> "$run/tree.log")" || tinfo=""
  nodemods_drop; integ_drop
  [[ $rc -eq 0 && -f "$run/n62.apk" ]] || skip "build failed, rc=$rc; see $run/build.log"
  [[ -n "$tinfo" ]] || skip "no runner tree; see $run/tree.log"; runlog "runner tree $tree: $tinfo, node_modules hard-linked"
  "$tree/tools/devlock.sh" acquire "$dev" "device-$n-install" 600 >/dev/null || skip "device lock busy"
  rc=0; own_sh 'timeout -k 30 300 adb -s "$1" install -r "$2"' "$dev" "$run/n62.apk" > "$run/install.log" 2>&1 < /dev/null || rc=$?
  "$tree/tools/devlock.sh" release "$dev" "device-$n-install" >/dev/null || true
  [[ $rc -eq 0 ]] || skip "install failed, rc=$rc; see $run/install.log"
  before=0; [[ -f "$coord/device-runs.jsonl" ]] && before="$(wc -l < "$coord/device-runs.jsonl")"
  budget=1800; [[ "$dev" != emulator-* ]] || budget=3600  # A317: software GPU, the core list alone takes about 30 minutes there
  left=$((budget - (SECONDS - t0))); (( left > 120 )) || skip "no time left after the build"
  locked && skip "screen locked (after the build)"
  rc=0; own_sh 'ANDROID_SERIAL="$1" N62_COORD="$2" exec timeout -k 60 "$3" "$4"' "$dev" "$coord" "$left" "$tree/tools/core-device.sh" > "$run/core.log" 2>&1 < /dev/null || rc=$?
  line="$(grep -E '^CORE DEVICE ' "$run/core.log" | tail -n1 || true)"
  [[ -n "$line" ]] || skip "runner gave no CORE DEVICE line, rc=$rc; see $run/core.log"; rm -rf "$tree"  # kept on a skip, for a look
  new="$(tail -n +"$((before + 1))" "$coord/device-runs.jsonl" 2>/dev/null | grep '"kind":"core"' | grep '"ok":false' | grep -o '"case":"c[0-9]*"' | cut -d'"' -f4 | sort -u | paste -sd, - || true)"
  known="$(grep -oE 'known [0-9]+' <<<"$line" | cut -d' ' -f2)"; needs="$(grep -oE 'needs [0-9]+' <<<"$line" | cut -d' ' -f2)"
  counts="$(grep -oE '[0-9]+/[0-9]+' <<<"$line" | head -n1)"
  log "pipeline device $n: CORE DEVICE $counts (known $known, new ${new:-none}) on $sha"
  echo "RESULT device $n: CORE DEVICE $counts (known $known, needs $needs, new ${new:-none}) on $sha ($((SECONDS - t0)) s; runner tree $tinfo)"; exit 0
fi

# ---------- subcommand: flakes ----------
# A37: the flake census: vitest and e2e five times each on phase-1's HEAD (host-cpu lock held throughout); a test that failed in some
# runs and passed in others is a flake. Output: .tasks/flakes-<date>.md and one log line. HEAD is checked before and after each run:
# a run during which it moved is dropped and the census ends (A54; it holds host-cpu only, so a merge or a pass can move HEAD).
if [[ "${1:-}" == "flakes" ]]; then
  [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]] || die "usage: pipeline.sh flakes <n> [--dry-run]"
  n="$2"; runs="${N62_FLAKES_RUNS:-5}"; run="$tasks/flakes-$n"; out_md="$tasks/flakes-$(date +%F).md"
  if [[ "${3:-}" == "--dry-run" ]]; then
    export PW_PORT="$(job_port "$(peek_number "$tasks")")"
    integ="$(integ_dir)"; : "${integ:=$main/.claude/worktrees/phase-1}"
    echo "DRY RUN: flake census $n on the HEAD of $integ; $runs runs each of vitest (npm test) and e2e (npm run test:e2e); PW_PORT=$PW_PORT"
    echo "1. tools/devlock.sh acquire host-cpu flakes-$n 7200 (waits logged), held until the end; npm run index once"
    echo "2. before every run and after it: HEAD must still be the first run's sha (a run during which it moved is dropped, A54; integ is not taken, it would block the merge queue), else FLAKES $n: ABORTED (HEAD moved) after the last whole run; load average noted per run"
    echo "3. logs in $run; a test failing in some runs and passing in others is flaky (always failing is not)"
    echo "4. output $out_md; log: - HH:MM pipeline flakes $n: FLAKES $n: vitest <k> of $runs runs clean, e2e <k> of $runs, flaky: <ids or none>"
    echo "RESULT flakes $n: DRY RUN"; exit 0
  fi
  ensure_integ clean; mkdir -p "$run"; t0=$SECONDS
  job="$(take_number "$tasks")" || die "flakes $n: the counter lock is busy"; export PW_PORT="$(job_port "$job")"
  sha="$(git -C "$integ" rev-parse HEAD)"
  host_cpu_take "flakes-$n" "pipeline flakes $n:" || { log "pipeline flakes $n: FLAKES SKIPPED (host-cpu lock busy)"; echo "RESULT flakes $n: SKIPPED (host-cpu lock busy)"; exit 0; }
  trap 'owned_kill; host_cpu_drop' EXIT
  logs_tool="$integ/app/scripts/pipeline-logs.ts"
  vcmd="${N62_FLAKES_VITEST:-FORCE_COLOR=0 NO_COLOR=1 FIND_INDEX=required timeout 1800 npm run -s test}"
  ecmd="${N62_FLAKES_E2E:-FORCE_COLOR=0 timeout 2700 npm run -s test:e2e}"
  own_sh 'cd "$1" && timeout 1800 npm run -s index' "$integ/app" > "$run/index.log" 2>&1 < /dev/null || true
  clean_v=0; clean_e=0; ran=0; aborted=""; loads=""
  for i in $(seq 1 "$runs"); do
    head_is "$integ" "$sha" || { aborted="HEAD moved before run $i ($(git -C "$integ" rev-parse --short HEAD), not ${sha:0:9})"; break; }
    la="$(cut -d' ' -f1-3 /proc/loadavg 2>/dev/null || echo '?')"
    rv=0; own_sh 'cd "$1" && eval "$2"' "$integ/app" "$vcmd" > "$run/vitest-$i.log" 2>&1 < /dev/null || rv=$?
    re=0; own_sh 'cd "$1" && eval "$2"' "$integ/app" "$ecmd" > "$run/e2e-$i.log" 2>&1 < /dev/null || re=$?
    # A54: the census holds host-cpu only (integ would block the merge queue for hours): a run during which HEAD moved read two commits; it is dropped
    head_is "$integ" "$sha" || { aborted="HEAD moved during run $i ($(git -C "$integ" rev-parse --short HEAD), not ${sha:0:9}); the run is dropped"; break; }
    la2="$(cut -d' ' -f1-3 /proc/loadavg 2>/dev/null || echo '?')"
    loads+="| $i | $la | $la2 | $([[ $rv -eq 0 ]] && echo clean || echo "failed ($rv)") | $([[ $re -eq 0 ]] && echo clean || echo "failed ($re)") |"$'\n'
    [[ $rv -ne 0 ]] || clean_v=$((clean_v + 1)); [[ $re -ne 0 ]] || clean_e=$((clean_e + 1))
    for c in vitest e2e; do node "$logs_tool" items "$c" "$run/$c-$i.log" > "$run/$c-$i.items" 2>/dev/null || : > "$run/$c-$i.items"; done
    ran=$i
  done
  flaky_v=""; flaky_e=""  # no whole run (the first was dropped, A54): no items files to read
  if [[ $ran -gt 0 ]]; then
    flaky_v="$(flaky_items "$ran" "$run"/vitest-*.items | sed 's/^/vitest /')"; flaky_e="$(flaky_items "$ran" "$run"/e2e-*.items | sed 's/^/e2e /')"
  fi
  ids="$(printf '%s\n%s\n' "$flaky_v" "$flaky_e" | awk -F'\t' 'NF >= 3 { print ($3 == "" ? $2 : $2 ": " $3) " (" $1 ")" } NF == 2 { print $2 " (" $1 ")" }' | paste -sd, - | sed 's/,/, /g')"
  {
    echo "# Flake census $n, $(date +%F) $(date +%H:%M)"
    echo; echo "Commit ${sha:0:9}; $ran of $runs runs; vitest $clean_v clean, e2e $clean_e clean.${aborted:+ ABORTED: $aborted.}"
    echo; echo "## Flaky (failed in some runs, passed in others)"
    if [[ -n "$flaky_v$flaky_e" ]]; then printf '%s\n%s\n' "$flaky_v" "$flaky_e" | awk 'NF' | tr '\t' ' ' | sed 's/^/- /; s/ *$//'; else echo "none"; fi
    echo; echo "## Load average and result per run (1/5/15 min before and after)"
    echo "| run | load before | load after | vitest | e2e |"; echo "|---|---|---|---|---|"; printf '%s' "$loads"
  } > "$out_md"
  if [[ -n "$aborted" ]]; then line="FLAKES $n: ABORTED ($aborted) after $ran runs: vitest $clean_v of $runs runs clean, e2e $clean_e of $runs, flaky: ${ids:-none}"
  else line="FLAKES $n: vitest $clean_v of $runs runs clean, e2e $clean_e of $runs, flaky: ${ids:-none}"; fi
  log "pipeline flakes $n: $line (file $out_md)"
  echo "RESULT flakes $n: $line ($((SECONDS - t0)) s; $out_md)"; exit 0
fi

# ---------- subcommand: nightly ----------
# A273: the family tests' nightly runs after an Opus pass (night.sh, after the device step): every tool of NIGHTLY_TOOLS (pipeline-lib.sh) once, in its order (A291: entrysweep first),
# `node <script> --nightly` in the phase-1 worktree's app/ on the shared engine (GIAC_OUT), each under host-cpu (waits N62_NIGHTLY_WAIT, 1800 s; held per tool),
# each at most 20 min (N62_NIGHTLY_TIMEOUT). One log line per tool; a tool that fails or prints no summary is FAILED and the step goes on;
# never fails the night (exit 0). The report .tasks/nightly-<date>-<n>.md holds, by tool, the summary and the findings that are not known rows.
if [[ "${1:-}" == "nightly" ]]; then
  [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]] || die "usage: pipeline.sh nightly <n> [--dry-run]"
  n="$2"; run="$tasks/nightly-$n"; out_md="$tasks/nightly-$(date +%F)-$n.md"; tmax="${N62_NIGHTLY_TIMEOUT:-1200}"
  if [[ "${3:-}" == "--dry-run" ]]; then
    integ="$(integ_dir)"; : "${integ:=$main/.claude/worktrees/phase-1}"
    echo "DRY RUN: nightly step $n: ${NIGHTLY_TOOLS[*]%%:*} (in this order) from $integ/app on GIAC_OUT=$GIAC_OUT; output in $run"
    echo "1. before each tool: tools/devlock.sh acquire host-cpu nightly-$n ${N62_NIGHTLY_WAIT:-1800} (waits logged), released after it; busy past the wait: NIGHTLY $n: SKIPPED (host-cpu)"
    for t in "${NIGHTLY_TOOLS[@]}"; do read -ra targs <<<"${t#*:}"; echo "2. (cd $integ/app && timeout -k 60 $tmax node ${targs[0]} --nightly${targs[1]:+ ${targs[*]:1}}) = ${t%%:*}, at most $tmax s"; done
    echo "3. log: - HH:MM pipeline nightly $n: NIGHTLY $n <tool>: <runs> runs, <known> known, <new> new (seed <s>)  or  NIGHTLY $n <tool>: FAILED (<reason: its last WORD FAILED or Error line, else its first line>); the report $out_md"
    echo "never failed (exit 0)"; echo "RESULT nightly $n: DRY RUN"; exit 0
  fi
  ensure_integ; mkdir -p "$run"; t0=$SECONDS
  trap 'owned_kill; host_cpu_drop' EXIT
  sha="$(git -C "$integ" rev-parse --short HEAD)"
  { echo "# Nightly family tests $n, $(date +%F) $(date +%H:%M), phase-1 $sha"; echo; echo "The findings that are not known rows, by tool."; } > "$out_md"
  lines=()
  for t in "${NIGHTLY_TOOLS[@]}"; do
    name="${t%%:*}"; read -ra targs <<<"${t#*:}"; f="$run/$name.out"; rc=0  # G805: <script> [its own options after --nightly]
    # host-cpu per tool, so the checks of other runs get it between the tools; busy past the wait: the step ends
    if ! N62_CPU_WAIT="${N62_NIGHTLY_WAIT:-1800}" host_cpu_take "nightly-$n" "pipeline nightly $n:"; then
      line="NIGHTLY $n: SKIPPED (host-cpu)"; log "pipeline nightly $n: $line"; lines+=("$line")
      { echo; echo "## $name"; echo; echo "$line"; } >> "$out_md"; break
    fi
    ts=$SECONDS
    own_sh 'cd "$1/app" && timeout -k 60 "$2" node "$3" --nightly "${@:4}"' "$integ" "${N62_NIGHTLY_TIMEOUT:-1200}" "${targs[@]}" > "$f" 2>&1 < /dev/null || rc=$?
    # A305: the reason is the last line "WORD FAILED..." or "Error..." (the tool's own verdict), else the first non-empty line (npm's echo comes first)
    first="$(grep -E '^([A-Z]+ FAILED|Error)' "$f" | tail -n1 | cut -c1-160 || true)"
    [[ -n "$first" ]] || first="$(grep -m1 -vE '^[[:space:]]*$' "$f" | cut -c1-160 || true)"
    if [[ $rc -eq 0 ]] && cnt="$(nightly_counts "$f")"; then
      read -r nruns nknown nnew nseed <<<"$cnt"; line="NIGHTLY $n $name: $nruns runs, $nknown known, $nnew new (seed $nseed)"
    else
      why="${first:-no output}"; [[ $rc -ne 124 && $rc -ne 137 ]] || why="$why; timed out after ${tmax} s"
      line="NIGHTLY $n $name: FAILED ($why)"
    fi
    { echo; echo "## $name ($((SECONDS - ts)) s)"; echo; echo "$line"; echo
      if grep -q '^FINDING ' "$f"; then grep '^FINDING ' "$f" | sed 's/^/- /'; else echo "no new finding"; fi
      grep -E '^[A-Z]+ NIGHTLY: ' "$f" | tail -n1 | sed 's/^/\nSummary: /' || true
      [[ $rc -eq 0 ]] || { echo; echo "Last lines of its output:"; echo; tail -n 8 "$f" | sed 's/^/    /'; }
    } >> "$out_md"
    host_cpu_drop; log "pipeline nightly $n: $line"; lines+=("$line")
  done
  res="$(printf '%s; ' "${lines[@]}")"
  echo "RESULT nightly $n: ${res%; } ($((SECONDS - t0)) s; $out_md)"; exit 0
fi

# ---------- subcommand: report ----------
if [[ "${1:-}" == "report" ]]; then
  need_jq >/dev/null || die "$(need_jq)"  # A259: the reply is JSON
  ensure_integ; run="$tasks/report-$(date +%F)"; mkdir -p "$run"
  job="$(take_number "$tasks")" || die "report: the counter lock is busy"; export PW_PORT="$(job_port "$job")"
  trap 'owned_kill; integ_drop' EXIT  # A47b: the report holds integ for its whole run
  integ_take report "Shift report:" || die "report: integ lock busy for 7200 s"
  integ_clean "$integ" || die "report: phase-1 worktree $integ is not clean"
  log "Shift report (job $job): spawned sonnet writer; waiting."
  prompt="Write the shift report of docs/shifts/brief.md section 0c (\"Shift report\") for the night section of .coord/log.md (the log is on stdin; a line with $(lanes_text or | sed -E 's/\b([A-Z])\b/[\1]/g') after its time belongs to that night lane: report every lane). You run in the phase-1 worktree $integ: commit the report there with git commit -s and the Sonnet trailer. The pipeline holds the integration lock (integ) for you: do not take or release it yourself. Never push. Reply with the commit hash only."
  night_section "$coord/log.md" > "$run/input.txt"
  rm -f "$run/tokens.tsv"  # A259: a report run again the same day (after a limit) counts its own call
  report_tools=(); [[ "$(model_cap "$coord")" != sonnet ]] || report_tools=(--disallowedTools Agent)  # A262
  rc=0; own_sh 'export N62_LOCK_PID=$$; cd "$1" && shift && timeout -k 60 1800 claude "$@"' "$integ" -p --model sonnet --effort high "${claude_common[@]}" ${report_tools[@]+"${report_tools[@]}"} -n report "$prompt" < "$run/input.txt" > "$run/reply.md" 2> "$run/stderr.log" || rc=$?
  claude_unwrap "$run/reply.md" report "$run/tokens.tsv"; log "pipeline #$job report: $(tokens_summary "$run/tokens.tsv")"  # A259
  integ_drop
  # A121: at a usage limit the CLI's message is not the report: exit 75, night.sh waits and runs the report again
  if [[ $rc -ne 0 ]] && grep -qiE "$LIMIT_RE" "$run/stderr.log" "$run/reply.md"; then
    log "Shift report: LIMIT (claude exit $rc)"; echo "RESULT report: LIMIT"; exit 75
  fi
  log "Shift report: $(tail -n1 "$run/reply.md")"; echo "RESULT report: $(tail -n1 "$run/reply.md")"; exit 0
fi

# ---------- subcommand: selftest ----------
# A47a: the shell tests of the scripts next to this one; further options are ignored (night.sh appends --audit-model auto).
if [[ "${1:-}" == "selftest" ]]; then
  here="$(cd "$self_dir/.." && pwd)"; out="$tasks/selftest-$(date +%F-%H%M%S).log"; t0=$SECONDS
  selftest_run "$here" "$out" > "$out.res" || true; r="$(cat "$out.res")"  # not $( ): own_sh needs the main shell (A54)
  log "pipeline selftest: $r ($((SECONDS - t0)) s; $out)"
  echo "RESULT selftest: $r"; [[ "$r" == PASSED ]] && exit 0 || exit 1
fi

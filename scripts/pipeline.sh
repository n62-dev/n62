#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline.sh: one work package, end to end, with fresh headless agents and a small context
# (docs/shifts/rules.md section 4; docs/shifts/brief.md section 0c).
#
#   scripts/pipeline.sh <ron|gorge|annabell|sandra> "<package ID or task text>" [options]
#       --branch B          branch (default: the package heading's branch, or p1/<agent>-<slug>)
#       --id ID             the package ID when the task is free text (a FIX package: G17f1)
#       --model M           worker model: sonnet (default) or opus;  --effort E (worker and fix rounds; default high)
#       --audit-model M     sofia's model for the diff audit: auto (default: opus when --model opus or the diff
#                           touches app/src/input/, app/src/engine/, app/src/units/, engine/ or spec/keyboard.yaml, else
#                           sonnet), sonnet or opus. auto is a floor: a gorge package, or such a diff, gets opus even
#                           when sonnet is named (logged: "audit model raised to opus: <why>")
#       --no-worker         review-only: the branch must exist; phase-1 is merged into it first (a conflict is a
#                           fix round for <agent>), then the checks, the audit and the merge as usual
#       --checks LIST       auto (default), none, or a comma list of docs,trust,typecheck,size,redfirst,vitest,golden,e2e,shell (auto
#                           runs them in that order, A83, and the pre-flight before each queue entry; a list runs no pre-flight)
#       --no-merge          stop after the audit; print the merge command instead
#       --sync              A256: a sync or merge-back run (a clone's SYNC<k>, the merge-back of n62-next): the audit reads the merge
#                           commits' conflict resolutions (--remerge-diff), the run's own commits in full and a stat of the rest,
#                           which was audited where it was made; refused at the start on a branch with no merge commit since phase-1
#       --dry-run           print the bundle and the commands; start no agent, make no worktree
#   scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" ["<open questions>"] [--dry-run]
#                           an Opus pass by sofia (brief section 0c "Opus pass"); n when it is free, else the next
#                           free pass number (.tasks/pass-counter; logged), printed as `RESULT pass <used>: done (exit <rc>; <merge>)`;
#                           A85: she works on p1/pass-<n> from phase-1 in .claude/worktrees/pass-<n>, without integ; then under
#                           integ phase-1 is merged into the branch, the docs check runs and the branch merges --no-ff (MERGED <c>,
#                           nothing to merge, or NOT MERGED (<why>) with the branch kept); A86: first the pass lock (one pass at a
#                           time, waits up to N62_PASS_WAIT, 9000 s, logged once), held to its end; past the wait: RESULT pass <n>:
#                           NOT RUN (pass lock busy for <s> s), exit 2, with no pass number, branch or worktree taken
#   scripts/pipeline.sh device <n> [--dry-run]
#                           A33: the core list on the night's device ($ANDROID_SERIAL): test APK of phase-1's HEAD, install, tools/core-device.sh;
#                           logs `CORE DEVICE <p>/<a> (known <k>, new <ids or none>) on <sha>`; skips (DEVICE SKIPPED), never fails
#                           A303: the build under integ, nodemods and host-cpu; host-cpu busy: integ and nodemods released while it waits
#                           (at most 7200 s in all, then DEVICE SKIPPED), taken again with host-cpu; the APK is of the HEAD it then holds
#   scripts/pipeline.sh nightly <n> [--dry-run]
#                           A273: the family tests' nightly runs (NIGHTLY_TOOLS in order: entrysweep, sweep, casback, viewsweep, unitsweep) on phase-1's engine under host-cpu, each at most 20 min;
#                           logs `NIGHTLY <n> <tool>: <runs> runs, <known> known, <new> new (seed <s>)` or `NIGHTLY <n> <tool>: FAILED (<first line>)`,
#                           `NIGHTLY <n>: SKIPPED (host-cpu)`; report .tasks/nightly-<date>-<n>.md; never fails
#   scripts/pipeline.sh flakes <n> [--dry-run]
#                           A37: the flake census: vitest and e2e five times on phase-1's HEAD (host-cpu lock); .tasks/flakes-<date>.md and
#                           the log line `FLAKES <n>: vitest <k> of 5 runs clean, e2e <k> of 5, flaky: <ids or none>`; stops if HEAD moves
#   scripts/pipeline.sh report
#                           the night's shift report, written and committed on phase-1 by a fresh agent
#   scripts/pipeline.sh selftest [ignored options]
#                           A47a: the shell tests (SELFTESTS in scripts/pipeline-lib.sh: pipeline, night, gc, devlock, release-guard, ...); logs and
#                           prints `RESULT selftest: PASSED` or `RESULT selftest: FAILED (<test>: <first failing line>)`
#
# Lifecycle: bundle → worker (own worktree from phase-1; the branch never deletes its package file nor edits its queue row, A287) →
# the merge queue (A47b): the run takes integ, merges phase-1 into
# the branch (a conflict is a resolve round), runs the cheap checks, then sofia's audit of `git diff -U5 phase-1...<branch>` plus
# the acceptance criteria beside the long checks (A84: the round waits for both), and on APPROVED `git merge --no-ff --signoff
# <the audited sha>` into phase-1 (NOT MERGED when the branch is not at that sha), keeps the books (A287: the next commit on phase-1 deletes
# the package file, its links and its brief 0c row; pipeline-books.sh), promotes the engine and releases integ; so a merge commit's
# tree is the tree the checks and the audit read. A failed check or a FIX releases integ, the fix round (the failing output, then the
# findings) runs outside it and the run queues again (at most two fix rounds, plus two free ones for docs or size alone, A124) → worktree and branch removed.
# Progress goes to .tasks/<n>-<id>/run.log and one line per step to .coord/log.md; stdout gets
# only the final RESULT line, on every exit (die too: "RESULT #n ID: NOT MERGED (why)", or
# "RESULT -: NOT STARTED (why)" before a run number exists). Exit 0 merged, 1 not merged, 2 not started
# or failed early, 75 usage limit (henri stops, night.sh waits).
# Environment: N62_DL_DIR and N62_QALC_DL_DIR (tarball caches, default: the main checkout's
# engine/giac/_downloads and engine/qalc/_downloads), GIAC_OUT, N62_LANE (A, B or C, set by night.sh --lane: each log line
# this script writes starts with [A], [B] or [C] after its time, A47c, A286).
# Jobs apart (A47a): a run, a pass, a flake census, a device step and a report take their number from .tasks/counter under
# flock; PW_PORT=$((5200 + number % 100)) for every kind, exported to the worker, the fix rounds and the checks, so jobs alive
# together never share a dev server. A run holds the lock branch-<branch> (its pid) for its whole life and writes <run>/pid
# (gc leaves a live run alone). GIAC_OUT is always an immutable engine/giac/_out/key-<k>; gsl is a copy for people.
# Locks (each waits up to 7200 s, logged): integ for the merge queue, an npm ci of the phase-1 worktree, a rebuild of phase-1's
# engine at a start, a pass's merge (A85), a whole report and a device step's APK build; nodemods (A47bf1) for every copy out of the
# phase-1 worktree's app/node_modules and every npm ci in it (the device build's and its runner's tree, A56), so a fresh start copies under nodemods
# alone; host-cpu around the checks and builds.
# pass (A86): a whole Opus pass, from before its number to its end, so two passes run one after the other; runs never take it.
# Lock order: integ, then nodemods, then host-cpu, everywhere, all after the pass lock (a pass takes it first, A86). No hold and wait on
# host-cpu (A301 the queue, A303 the rest): under integ host-cpu is only tried; busy, the run releases integ, waits for host-cpu without
# it, waits for integ keeping host-cpu (at most N62_PAIR_WAIT, 60 s, then without it: A311, so runs never trade the two) and repeats the
# queue's entry. So do the device step (integ and nodemods released), a start's rebuild of phase-1's engine and a start's npm ci in
# phase-1 (cpu_wait_released, pipeline-lockwaits.sh; host-cpu waits at most 7200 s in all), and the engine's promotion after a merge
# only tries host-cpu (busy: the next start builds it). nodemods is still waited for under integ: its only holder without integ is a copy.
# Work cap (A301, pipeline-lockwaits.sh): a run ends itself (RESULT ... NOT MERGED (work cap ...), branch and worktree kept) once its time
# minus its lock waits passes N62_WORK_CAP s (21600: the worker's 4 h and 2 h for the checks, the audit and a fix round); its tokens line
# ends in `waits <s> s`. night.sh's timeout (N62_STEP_CAP, 10 h) is only a hang guard.
# Children (A54): every check, agent, npm ci and device build runs in a session of its own (own_sh, pipeline-lib.sh); TERM, HUP, INT and
# every EXIT trap kill those sessions and wait until they are empty (owned_kill) before integ, nodemods and host-cpu are dropped.
# Starts read the package and the brief from phase-1's commit (git show), so a dirty phase-1 worktree never stops a start.
set -euo pipefail
export N62_LOCK_PID=$$   # A35: locks taken here record this pid; an agent gets its own session's pid instead (A311), so its locks die with it
self_dir="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"  # before the cd below: a relative call (night.sh's) resolves here
# shellcheck source=scripts/pipeline-lib.sh
source "$self_dir/pipeline-lib.sh"
source "$self_dir/pipeline-tokens.sh"; source "$self_dir/pipeline-redfirst.sh"; source "$self_dir/pipeline-auditin.sh"  # A274: red_first; A295: huge files
source "$self_dir/pipeline-books.sh"  # A287: the books after a merge, the resolve round's brief and prompt, the pass's two rounds
source "$self_dir/pipeline-lockwaits.sh"  # A301: the work budget (lock waits not counted) and the queue's lock tries
source "$self_dir/pipeline-e2efirst.sh"  # A309: the specs of an e2e red run first in the next round
own_traps  # A54: TERM, HUP and INT end the child sessions first (owned_kill), then the job (its EXIT trap drops the locks)

main="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
cd "$main"
coord="${N62_COORD:-$main/.coord}"
tasks="$main/.tasks"
mkdir -p "$tasks/archive" "$coord"
export N62_DL_DIR="${N62_DL_DIR:-$main/engine/giac/_downloads}"
export N62_QALC_DL_DIR="${N62_QALC_DL_DIR:-$main/engine/qalc/_downloads}"
# A28: unless the caller sets GIAC_OUT, the engine is managed: the shared build is $engine_root/gsl, a branch that changes the
# engine's inputs is built once per key into $engine_root/key-<key>.
engine_root="$main/engine/giac/_out"; engine_managed=1; [[ -z "${GIAC_OUT:-}" ]] || engine_managed=0
export GIAC_OUT="${GIAC_OUT:-$engine_root/gsl}"
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0
maths_re='^(app/src/input/|app/src/engine/|app/src/units/|engine/)'  # A262: a maths diff (the parser, the engine client, units, the engine)
claude_common=(--permission-mode auto --output-format json --no-session-persistence)  # A259: the reply is JSON; claude_unwrap (pipeline-tokens.sh) writes the plain text, the counts go to tokens lines
worker_tools=(--disallowedTools Agent)
# shellcheck disable=SC2054  # one comma-separated argument for --allowedTools
audit_tools=(--allowedTools Read,Grep,Glob --disallowedTools Bash,Edit,Write,Agent,NotebookEdit)

log() { [[ ! -s "$coord/log.md" || -z "$(tail -c1 "$coord/log.md")" ]] || echo >> "$coord/log.md"; printf -- '- %s %s%s\n' "$(date +%H:%M)" "$(lane_tag)" "$*" >> "$coord/log.md"; }  # A47c: [A]/[B]
runlog() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >> "$run/run.log"; }
# Every exit prints one RESULT line; runno and id are set once the run has a number and an ID.
runno=""; id=""
die() {
  echo "pipeline: $*" >&2
  if [[ -n "$runno" ]]; then
    [[ "${dry:-0}" -eq 1 ]] || log "pipeline #$runno $id: NOT MERGED ($*)"; echo "RESULT #$runno $id: NOT MERGED ($*)"
  else
    [[ "${dry:-0}" -eq 1 ]] || log "pipeline: NOT STARTED ($*)"; echo "RESULT -: NOT STARTED ($*)"
  fi
  exit 2
}

# The worktree where phase-1 is checked out (never switch branches in the main checkout).
integ_dir() {
  git worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/phase-1$/{print w}'
}
ensure_integ() {  # [clean]: with "clean", a dirty phase-1 worktree ends the job (the flake census)
  integ="$(integ_dir)"
  if [[ -z "$integ" ]]; then
    integ="$main/.claude/worktrees/phase-1"
    git worktree add "$integ" phase-1 >/dev/null
  fi
  [[ "${1:-}" != clean ]] || integ_clean "$integ" || die "phase-1 worktree $integ is not clean"
}
# A47b: the integ lock of this job; the EXIT trap drops it, so no exit path leaves it held.
integ_held=0; integ_owner=""; integ_t0=0
integ_take() {  # <owner> <log prefix>
  integ_acquire "$1" "$2" || return 1
  integ_held=1; integ_owner="$1"; integ_t0=$SECONDS
}
integ_drop() {
  [[ $integ_held -eq 1 ]] || return 0
  tools/devlock.sh release integ "$integ_owner" >/dev/null 2>&1 || true; integ_held=0
}
# queue_leave: a run leaves the merge queue (integ released), logging its serial time (queue entry to release).
in_queue=0
queue_leave() {
  [[ $in_queue -eq 1 ]] || { integ_drop; return 0; }
  in_queue=0; integ_drop
  log "pipeline #$n $id: integ released after $((SECONDS - integ_t0)) s in the queue"
}

# Node modules: each worktree gets its own hard-link copy of the phase-1 worktree's (A24, A34), under nodemods alone (A47bf1); a
# phase-1 copy that lacks a package of its lock gets npm ci first, under integ, then nodemods, then host-cpu, host-cpu only tried (A303:
# busy, integ and nodemods are released while the start waits for it); a failure is a machine failure. A symlink left by an older run is replaced.
phase1_nm_stale() { [[ ! -e "$integ/app/node_modules" ]] || node_modules_stale "$integ/app"; }
refresh_integ_node_modules() {  # npm ci when stale, under integ, nodemods (no copy reads it meanwhile) and host-cpu, all held by the caller
  [[ $integ_held -eq 1 ]] || die "refresh_integ_node_modules without the integ lock"
  phase1_nm_stale || return 0
  # A303: the callers take nodemods and host-cpu first (host-cpu by a try: setup_node_modules, queue_node_modules), so it never waits here
  [[ $nodemods_held -eq 1 && $host_cpu_held -eq 1 ]] || die "refresh_integ_node_modules without the nodemods and host-cpu locks"
  runlog "node_modules of $integ/app are missing or stale: npm ci"
  local rc=0
  own_sh 'cd "$1" && timeout 1800 npm ci --prefer-offline' "$integ/app" > "$run/npm-ci.log" 2>&1 < /dev/null || rc=1
  if [[ $rc -ne 0 ]]; then
    log "pipeline #$n $id: NOT MERGED (machine: npm ci in phase-1 failed); see $run/npm-ci.log"
    echo "RESULT #$n $id: NOT MERGED (machine: npm ci in the phase-1 worktree failed; see $run/npm-ci.log)"; exit 1
  fi
}
setup_node_modules() {
  local wt="$1" t0=$SECONDS
  [[ ! -L "$wt/app/node_modules" ]] || rm -f "$wt/app/node_modules"
  [[ -e "$wt/app/node_modules" ]] && return 0
  if ! phase1_nm_stale; then  # A47bf1: fresh: nodemods alone, so a start never waits for the other lane's queue
    nodemods_take "pipeline-$n" "pipeline #$n $id:" || die "nodemods lock busy for 7200 s (node_modules)"
    if ! phase1_nm_stale; then
      copy_node_modules "$wt"; nodemods_drop
      runlog "node_modules copied from $integ/app under nodemods ($((SECONDS - t0)) s)"; return 0
    fi
    nodemods_drop  # went stale while it waited (a failed npm ci, a new lock): never wait for integ holding nodemods
  fi
  integ_take "pipeline-$n" "pipeline #$n $id:" || die "integ lock busy for 7200 s (node_modules)"
  nodemods_take "pipeline-$n" "pipeline #$n $id:" || die "nodemods lock busy for 7200 s (node_modules)"
  cpu_waited=0; cpu_said=0  # A303: the npm ci's host-cpu only by a try; busy, integ and nodemods are released while the start waits for it
  while phase1_nm_stale && ! host_cpu_try "pipeline-$n"; do
    cpu_wait_released "pipeline-$n" "pipeline #$n $id:" "the run's start" || die "$lock_why (node_modules)"
  done
  refresh_integ_node_modules  # npm ci when still stale (integ, nodemods and host-cpu held)
  host_cpu_drop; copy_node_modules "$wt"
  nodemods_drop; integ_drop
  runlog "node_modules refreshed in $integ/app and copied under integ and nodemods ($((SECONDS - t0)) s)"
}
# copy_node_modules <wt>: <wt>/app/node_modules becomes a fresh hard-link copy of the phase-1 worktree's; nodemods must be held.
# Copied aside, then renamed: an interrupted copy never leaves a half-filled node_modules; an older copy is swapped out, then removed.
copy_node_modules() {
  local d="$1/app/node_modules" tmp="$1/app/node_modules.tmp.$$" old="$1/app/node_modules.old.$$"
  [[ $nodemods_held -eq 1 ]] || die "copy_node_modules without the nodemods lock"
  rm -rf "$tmp" "$old"
  nm_selflink_drop "$integ"
  cp -al "$integ/app/node_modules" "$tmp" || { rm -rf "$tmp"; die "could not copy node_modules into $1"; }
  if [[ -e "$d" || -L "$d" ]]; then mv -T "$d" "$old"; fi
  mv -T "$tmp" "$d"; rm -rf "$old"
}
# queue_node_modules: in the queue (integ held), after phase-1 was merged into the branch: a branch whose node_modules lack a package
# of its lock (another lane merged a dependency meanwhile) gets the phase-1 worktree's, refreshed first (nodemods inside integ); a
# branch whose own lock differs from phase-1's gets npm ci in its worktree (under host-cpu: integ before host-cpu). A failing npm ci
# is a machine failure. A301: host-cpu only by a try (queue_cpu); busy, it sets entry_busy and queue_enter releases integ while it waits.
queue_node_modules() {
  [[ -f "$wt/app/package-lock.json" ]] && node_modules_stale "$wt/app" || return 0
  local t0=$SECONDS rc=0
  if git -C "$wt" diff --quiet phase-1 HEAD -- app/package-lock.json; then
    queue_nodemods
    ! phase1_nm_stale || queue_cpu || { nodemods_drop; entry_busy=1; return 0; }
    refresh_integ_node_modules  # nodemods, and host-cpu for its npm ci, held already
    copy_node_modules "$wt"; nodemods_drop
    log "pipeline #$n $id: node_modules refreshed from $integ/app after merging phase-1 ($((SECONDS - t0)) s)"; return 0
  fi
  queue_cpu || { entry_busy=1; return 0; }  # A301: kept for the checks
  own_sh 'cd "$1" && timeout 1800 npm ci --prefer-offline' "$wt/app" > "$run/npm-ci-branch.log" 2>&1 < /dev/null || rc=1
  [[ $rc -eq 0 ]] || queue_stop "machine: npm ci in $wt failed; see $run/npm-ci-branch.log"
  log "pipeline #$n $id: npm ci in the branch's worktree after merging phase-1 ($((SECONDS - t0)) s)"
}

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
    echo "DRY RUN: device step $n on ${dev:-<ANDROID_SERIAL unset: DEVICE SKIPPED>}; output in $run; at most 30 minutes"
    echo "1. under integ, then nodemods, then host-cpu (device-$n; integ and nodemods wait up to 7200 s; host-cpu is only tried: busy, integ and nodemods are released while the step waits for it, at most 7200 s in all, then tried again, A303; the build runs npm ci in the phase-1 worktree, A54): (cd $integ && NO_LOCK=1 tools/device-build.sh --test) = the test APK of phase-1's HEAD, built in a session of its own under the host-cpu lock this step holds (build.sh's own lock is off); the APK copied to $run; host-cpu released; the runner's own tree (A56): git archive <sha> into $run/tree, cp -al $integ/app/node_modules $run/tree/app/node_modules; nodemods and integ released"
    echo "2. $run/tree/tools/devlock.sh acquire ${dev:-<serial>} device-$n-install 600; adb -s ${dev:-<serial>} install -r $run/n62.apk (our app only); release"
    echo "3. ANDROID_SERIAL=${dev:-<serial>} $run/tree/tools/core-device.sh   (A32's runner from the run's tree, no lock held: npx --no-install; holds the device lock, stay-awake and restore); the tree removed after a CORE DEVICE line, kept on a skip"
    echo "4. log: - HH:MM pipeline device $n: CORE DEVICE <p>/<a> (known <k>, new <ids or none>) on <sha>"
    echo "skipped, never failed (exit 0): integ busy for 7200 s, host-cpu busy for 7200 s in all, a dirty phase-1 worktree, no device or unauthorized, battery under 10 %, screen locked (KEYCODE_WAKEUP and wm dismiss-keyguard, then dumpsys window isKeyguardShowing=true; checked before the build and again before the runner), a build failure -> DEVICE SKIPPED (<why>)"
    echo "RESULT device $n: DRY RUN"; exit 0
  fi
  ensure_integ; mkdir -p "$run"
  job="$(take_number "$tasks")" || die "device $n: the counter lock is busy"; export PW_PORT="$(job_port "$job")"
  skip() { log "pipeline device $n: DEVICE SKIPPED ($*)"; echo "RESULT device $n: DEVICE SKIPPED ($*)"; exit 0; }
  [[ -n "$dev" ]] || skip "ANDROID_SERIAL not set"
  st="$(timeout -k 5 20 adb -s "$dev" get-state 2>&1 | tr -d '\r' | tail -n1 || true)"
  [[ "$st" == device ]] || skip "device $st"
  bat="$(timeout -k 5 20 adb -s "$dev" shell dumpsys battery 2>/dev/null | tr -d '\r' | awk '/^ *level:/{print $2}')"
  [[ -z "$bat" || "$bat" -ge 10 ]] || skip "battery $bat %"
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
  left=$((1800 - (SECONDS - t0))); (( left > 120 )) || skip "no time left after the build"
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
    echo "3. log: - HH:MM pipeline nightly $n: NIGHTLY $n <tool>: <runs> runs, <known> known, <new> new (seed <s>)  or  NIGHTLY $n <tool>: FAILED (<first line>); the report $out_md"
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
    first="$(grep -m1 -vE '^[[:space:]]*$' "$f" | cut -c1-160 || true)"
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

# ---------- a package ----------
[[ $# -ge 2 ]] || die "usage: pipeline.sh <ron|gorge|annabell|sandra> \"<ID or task>\" [options]"
agent="$1"; task="$2"; shift 2
case "$agent" in ron|gorge|annabell|sandra) ;; *) die "unknown agent $agent";; esac
branch=""; id=""; pkg_drop=""; model="sonnet"; effort="high"; audit_model="auto"; checks="auto"; merge=1; dry=0; nowork=0; sync=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch) branch="$2"; shift 2;; --id) id="$2"; shift 2;; --model) model="$2"; shift 2;;
    --effort) effort="$2"; shift 2;; --audit-model) audit_model="$2"; shift 2;; --checks) checks="$2"; shift 2;;
    --no-merge) merge=0; shift;; --no-worker) nowork=1; shift;; --sync) sync=1; shift;; --dry-run) dry=1; shift;; *) die "unknown option $1";;
  esac
done

# A262: on the Pro plan (model_cap) an opus worker runs on sonnet; the run's start line says so
cap_note=""
if [[ "$(model_cap "$coord")" == sonnet && "$model" != sonnet && "$model" != haiku ]]; then cap_note="worker model $model capped to sonnet (model-cap, A262)"; model=sonnet; fi
[[ $dry -eq 1 ]] || need_jq >/dev/null || die "$(need_jq)"  # A259: a run reads claude's JSON replies with jq; refused before a run number is taken
ensure_integ
# A47b: the brief, the package and the files it names come from phase-1's commit, never from the phase-1 worktree (which may
# be dirty, or mid-edit by a pass or an interactive session holding integ).
p1file() { [[ "$(git cat-file -t "phase-1:$1" 2>/dev/null)" == blob ]]; }  # <path>: a file in phase-1's commit
brief="$(mktemp)"; spec_file="$(mktemp)"; trap 'rm -f "$spec_file" "$brief"' EXIT
git show phase-1:docs/shifts/brief.md > "$brief" 2>/dev/null || true

# The spec: the package file docs/shifts/packages/<ID>.md (its first line is the heading with the branch), or the task text itself.
if [[ "$task" =~ ^[A-Z][0-9]+[a-z0-9]*$ ]]; then
  id="${id:-$task}"
  pkg="docs/shifts/packages/$task.md"
  p1file "$pkg" || die "package $task has no package file $pkg on phase-1"
  ! package_shaped "$task" || pkg_drop="$pkg"  # A75, A287: a package's own file goes in the books after its merge; a FIX id's stays
  ! package_shaped "$task" || after_wait="$(after_waits "$brief" "$task" phase-1)" || true  # A127: its row's After names an id not merged
  git show "phase-1:$pkg" > "$spec_file"
  heading="$(head -n1 "$spec_file")"
  # shellcheck disable=SC2016
  if [[ -z "$branch" ]]; then
    branch="$(grep -oE 'branch `[^`]+`' <<<"$heading" | head -n1 | sed 's/branch `//; s/`$//' || true)"
    [[ -n "$branch" ]] || die "package $task: the first line of $pkg (phase-1) has no branch \`...\`: $heading"
  fi
else
  printf '%s\n' "$task" > "$spec_file"
  id="${id:-task}"
  # A55: a package's own id needs its file on phase-1 (run 312 took A46's task text and merged with no package block); FIX ids and
  # free ids do not. N62_ALLOW_UNPACKAGED_IDS is for pipeline.test.sh's sandboxes only.
  if [[ -z "${N62_ALLOW_UNPACKAGED_IDS:-}" ]] && package_shaped "$id" && ! p1file "docs/shifts/packages/$id.md"; then no_package="$id"; fi
fi
slug="$(tr -cs 'a-z0-9' '-' <<<"${id,,}" | sed 's/^-//; s/-$//')"
[[ -n "$branch" ]] || branch="p1/$agent-$slug"

# A47a: one run per branch: the lock branch-<branch> with this pid, held to the end (a dead pid's lock is broken by the next run).
branch_lock="branch-${branch//\//-}"
# A258: limit_marker is $tasks/limit-resume/<id>@<branch> once this run holds the branch (never in a dry run); a RESULT other than LIMIT
# (exit 75) removes it; a run killed by a signal (exit > 128) prints none and keeps it.
limit_marker=""
cleanup() {
  local rc=$?
  work_cap_stop; owned_kill; host_cpu_drop; nodemods_drop; queue_leave; rm -f "$spec_file" "$brief"
  [[ -z "$runno" || ! -s "${run:-/nonexistent}/tokens.tsv" ]] || log "pipeline #$runno $id: $(tokens_summary "$run/tokens.tsv"); waits $lock_waits_total s" || true  # A259: one line per run, whatever its end; A301: its lock waits
  [[ -z "$limit_marker" || $rc -eq 75 || $rc -gt 128 ]] || rm -f "$limit_marker"
  [[ "${branch_locked:-0}" -eq 0 ]] || tools/devlock.sh release "$branch_lock" "pipeline-$$" >/dev/null 2>&1 || true
}
trap cleanup EXIT; id_once  # A288: before the branch lock and any worker
if [[ $dry -eq 0 ]]; then
  if [[ $nowork -eq 1 ]]; then git show-ref --verify --quiet "refs/heads/$branch" || die "--no-worker: branch $branch does not exist"; fi
  if [[ $sync -eq 1 ]] && git show-ref --verify --quiet "refs/heads/$branch" && [[ -z "$(git log --first-parent --merges -n1 --format=%h "phase-1..$branch")" ]]; then
    die "--sync: branch $branch has no merge commit since phase-1 (a sync with nothing merged is a mistake)"  # A256
  fi
  tools/devlock.sh acquire "$branch_lock" "pipeline-$$" 0 >/dev/null 2>&1 \
    || die "branch $branch is in use by another run ($(cat "$coord/locks/$branch_lock/owner" 2>/dev/null || echo '?'), pid $(cat "$coord/locks/$branch_lock/pid" 2>/dev/null || echo '?'))"
  branch_locked=1
  limit_marker="$tasks/limit-resume/$id@$branch"
fi

# The run directory and its number: taken from .tasks/counter under flock (a dry run only peeks).
if [[ $dry -eq 1 ]]; then n="$(peek_number "$tasks")"; run="$(mktemp -d)"
else
  n="$(take_number "$tasks")" || die "the counter lock is busy"
  run="$tasks/$(printf '%03d' "$n")-$slug"
fi
mkdir -p "$run"
[[ $dry -eq 1 ]] || echo $$ > "$run/pid"  # gc leaves a run dir whose pid is alive alone
export PW_PORT="$(job_port "$n")"  # a dev-server port per job (app/playwright.config.ts)
# A55: no package file: stop before the worker, with a run number and a log line
if [[ -n "${no_package:-}" ]]; then
  runno="$n"; why="no package file for $no_package"
  if [[ $dry -eq 1 ]]; then rm -rf "$run"; else log "pipeline #$n $id: NOT MERGED ($why)"; fi
  echo "RESULT #$n $id: NOT MERGED ($why)"; exit 1
fi

# A127: the row's After is not merged: not started (no worker, worktree or branch), no failure; night.sh and henri come back to it
if [[ -n "${after_wait:-}" && $dry -eq 1 ]]; then echo "after: WAITS for $after_wait (a real run stops here: exit 2)"
elif [[ -n "${after_wait:-}" ]]; then
  runno="$n"; rm -rf "$run"; log "pipeline #$n $id: WAITS for $after_wait"
  echo "RESULT #$n $id: WAITS for $after_wait"; exit 2
fi

# A258: a rerun after a usage limit whose worker had already finished (its marker names a commit on the branch) starts no new worker:
# it goes on as --no-worker does (phase-1 merged in first, the round count from 0). A marker of another id or branch is another file.
lr_commit="$(limit_resume_commit "$tasks/limit-resume/$id@$branch" "$branch")" || lr_commit=""
if [[ $nowork -eq 0 && -n "$lr_commit" ]]; then
  nowork=1; lr_note="worker finished in an earlier run (${lr_commit:0:9}); no new worker (A258)"
  if [[ $dry -eq 1 ]]; then echo "worker: $lr_note"; else log "pipeline #$n $id: $lr_note"; fi
fi

# The bundle: spec, the files it names (capped), the report format and the definition of done.
bundle="$run/spec.md"
{
  echo "# Pipeline run $n: $id for $agent on branch $branch"
  echo; echo "## Task"; cat "$spec_file"
  echo; echo "## Files the task names (first 400 lines each; read more yourself if you need it)"
  total=0
  { grep -oE '\b[A-Za-z0-9_][A-Za-z0-9_./-]*\.(ts|svelte|yaml|yml|md|mjs|js|sh|py|cc|json|css|html)\b' "$spec_file" || true; } | sort -u |
  while read -r f; do
    [[ "$f" == docs/shifts/* || "$f" == *package-lock.json ]] && continue
    p1file "$f" || continue; ! bundle_skip "$f" || continue
    [[ $total -ge 2000 ]] && { echo "(more files omitted: bundle cap reached)"; break; }
    lines=$(git show "phase-1:$f" | wc -l); echo; echo "### $f ($lines lines)"; echo '```'; { git show "phase-1:$f" || true; } | head -n 400; echo '```'
    total=$((total + (lines < 400 ? lines : 400)))
  done
  echo; echo "## Your report (brief section 2)"
  awk '/^### Your report/{p=1} /^## 8\./{p=0} p' "$brief"
  echo; echo "## Definition of done (brief section 8, each branch)"
  awk '/^## 8\. Definition of done/{p=1;next} /^## 8a/{p=0} p' "$brief" | head -n 3
} > "$bundle"
# Acceptance criteria for the auditor: the task text and the per-branch definition of done.
{ echo "## Acceptance criteria"; cat "$spec_file"; echo; awk '/^## 8\. Definition of done/{p=1;next} /^## 8a/{p=0} p' "$brief" | head -n 3; } > "$run/criteria.md"

no_wait="Never start a background loop that waits on a process: pgrep -f matches the loop's own command line, so it never ends (run 58 held its session open 39 minutes); run every check in the foreground with a timeout."
# A146: the worker knows its limit (agent_start's timeout), which counts the waits for host-cpu beside a busy lane; "not done" ends the run by A55
time_note="Your session ends after 4 hours, waits for a lock included: if the work will not fit (a long measurement), commit what you have, say where its data is, and reply not done."
worker_prompt="You are $agent in pipeline run $n for package $id. The task bundle is on stdin (also at $bundle). You run in your own worktree on branch $branch from phase-1; never switch branches or commit elsewhere. Read docs/shifts/rules.md sections 3 and 5 for the standing rules, then work only from the bundle: read further files when the task needs them, by section. Keep your context small. Run typecheck and the unit tests you touch while you work; the pipeline runs the full checks afterwards. Tick your backlog line in docs/backlog.md and put open decisions under \"Needs the user\" in docs/decisions.md on this branch; change no other shared file, except the docs files your package's Docs step names. When tests/golden/ changed (a golden row added or removed), also run \`npm run trust:refresh\` from app/ and commit what it rewrites (the trust counts of tests/golden/README.md), or the pre-flight fails on them. When app/ changed, run \`npm run size\` from app/ before your report; a size failure is yours to fix, or to bring the pin's cut for. Commit small with git commit -s and the Co-Authored-By trailer of your model; end with the report commit from the bundle. $time_note $no_wait Reply in at most five lines: last commit, done or not done, open questions."

# The checks a round runs (auto: the cheap ones first, A83); defined here for the dry run.
changed() { git -C "$wt" diff --name-only "phase-1...HEAD"; }
want_checks() {
  case "$checks" in
    none) echo "";;
    auto)  # A83: the cheap checks first (medians: docs 3 s, typecheck 15 s, size 20 s, redfirst 5 s, vitest 53 s, golden 240 s, e2e 607 s)
      local f list="docs"; f="$(changed)"  # A279: trust after docs when a file trust reads changed (pipeline-lib.sh TRUST_RE)
      ! trust_selected <<<"$f" || list="$list,trust"
      list="$list,typecheck"  # A280: size and e2e by the paths the build and the specs read (pipeline-lib.sh BUILD_RE, E2E_RE)
      ! build_selected <<<"$f" || list="$list,size"
      ! red_first_wanted "$spec_file" || list="$list,redfirst"
      list="$list,vitest"
      ! golden_selected <<<"$f" || list="$list,golden"
      ! e2e_selected <<<"$f" || list="$list,e2e"
      ! shell_selected <<<"$f" || list="$list,shell"
      echo "$list";;
    *) echo "$checks";;
  esac
}
wt="$main/.claude/worktrees/pl-$(printf '%03d' "$n")-$slug"
if [[ $dry -eq 1 ]]; then
  echo "DRY RUN: pipeline run $n, package $id, agent $agent ($model, $effort), branch $branch"
  echo "N62_QALC_DL_DIR=$N62_QALC_DL_DIR N62_DL_DIR=$N62_DL_DIR PW_PORT=$PW_PORT"
  echo "integration worktree: $integ"; echo "worker worktree: $wt"
  echo "setup: cp -al $integ/app/node_modules $wt/app/node_modules   (own copy per worktree, from the phase-1 worktree, under nodemods alone (waits up to 7200 s, logged); when it lacks a package of its lock, npm ci there first, under integ, then nodemods, then host-cpu; a symlink is replaced)"
  echo "machine failure: a check log with 'command not found', a missing node_modules or a missing bare module ends the run as NOT MERGED (machine: ...), no fix round"
  if [[ $engine_managed -eq 0 ]]; then echo "engine: GIAC_OUT=$GIAC_OUT set by the caller; no engine build"
  else
    p1key="$(engine_key "$main" phase-1)"; stamp="$(engine_stamp "$engine_root/gsl")"
    echo "engine: phase-1 key $p1key, shared engine stamp ${stamp:-none}"
    [[ "$stamp" == "$p1key" ]] || echo "engine rebuild (shared engine lacks phase-1; before the worker starts): engine/giac/build-wasm.sh under tools/devlock.sh acquire host-cpu -> $engine_root/key-$p1key, then $engine_root/gsl"
    bkey="$p1key"; git show-ref --verify --quiet "refs/heads/$branch" && bkey="$(engine_key "$main" "$branch")"
    if [[ "$bkey" != "$p1key" ]]; then
      echo "engine build: key $bkey (branch $branch changes the engine inputs): engine/giac/build-wasm.sh under tools/devlock.sh acquire host-cpu -> $engine_root/key-$bkey"
      echo "GIAC_OUT=$engine_root/key-$bkey (worker, fix rounds and checks)"
    else
      echo "GIAC_OUT=$engine_root/key-$bkey (phase-1's engine, copied from gsl or built when missing; a build follows the worker when its key changes)"
    fi
    echo "red-first's phase-1 engine: $engine_root/key-$p1key"
    echo "red-first's stock engine (a package that says its tests fail on the stock build): $engine_root/stock-<key of build-wasm.sh stock-key>, built once with GIAC_PATCHES=none under host-cpu when missing"
  fi
  echo "checks: $checks; merge: $merge; audit model: $audit_model; no-worker: $nowork"
  echo "checks: docs,typecheck,vitest always; + trust when a file under tests/golden/, README.md, engine/giac/patches/ or tools/trust/ changed (TRUST_RE, A279); + size when app/ or a file the build reads changed, e2e when app/ or a file the e2e specs read changed (E2E_RE, BUILD_RE: spec/, tests/core/, tests/tasks/, ...; A280); + redfirst when the package says its tests fail on phase-1 or the stock build; + golden and its stages when engine or parser changed; + shell when scripts/ or tools/*.sh changed"
  echo "checks order (auto): docs, typecheck, size, redfirst, vitest, golden, stages, e2e, shell (A83: the cheap ones first); every queue round runs the whole list, and after an e2e red first the spec files that failed, before golden, ending the round while they fail (A309); trust follows docs when a file trust reads changed (A279)"
  books_dry "$id" "$branch" "$pkg_drop" "$integ"
  echo "dead links (A140): after every merge of phase-1 into the branch (a resumed worker start, the queue entry, review-only) every link in tracked Markdown to a missing docs/shifts/packages/*.md, any id, is unlinked in a commit of its own: chore($id): drop links to deleted package files (A140)"
  echo "pre-flight (auto; after the worker and after each fix round, before the queue, in $wt without integ): lint (a new engine/giac/patches/NNNN-*.patch has its README row; a report commit), the Docs step (each docs file the task's Docs step names is changed on the branch, A275f1; no way out, A287), docs (--budgets warn: a full shared file warns, A287), trust (npm run trust:check, only when a file under tests/golden/, README.md, engine/giac/patches/ or tools/trust/ changed, TRUST_RE, A279; a stale count says to run npm run trust:refresh from app/), typecheck, size when app/ or a file the build reads changed (BUILD_RE; under host-cpu); a failure is a fix round (one of the two; free when only docs, the Docs step, trust or size failed, A124) and never enters the queue"
  if git show-ref --verify --quiet "refs/heads/$branch"; then changed() { git diff --name-only "phase-1...$branch"; }; echo "checks for $branch as it is now: $(want_checks)"; fi
  echo "stray check (A88): before the worker and each fix or resolve round the top level of $(dirname "$main") and $main/.claude/worktrees is listed; afterwards one log line per new entry: pipeline #<n> $id: WARN new file outside the worktree: <path> (a worktree git knows is not new; warns only)"
  echo "locks: $branch_lock for the whole run (a second run on $branch is refused); integ and host-cpu wait up to 7200 s each; lock order integ before host-cpu; in the queue host-cpu is only tried under integ: busy, integ is released while the run waits for it (A301), then waited for keeping host-cpu (at most ${N62_PAIR_WAIT:-60} s, A311) and the entry repeated; work cap ${N62_WORK_CAP:-21600} s of work, the lock waits not counted (A301)"
  if [[ "$(model_cap "$coord")" == sonnet ]]; then echo "model cap (A262): sonnet for the worker and its rounds${cap_note:+ ($cap_note)}; the audit opus only for a gorge package or a diff matching $maths_re, else sonnet"; else
  [[ "$audit_model" == auto || "$audit_model" == opus ]] || { [[ "$agent" == gorge ]] && echo "audit model raised to opus: gorge package (--audit-model $audit_model is a floor)"; }
  echo "audit model: $audit_model$([[ "$audit_model" == auto ]] && { [[ "$model" == opus ]] && echo " (opus: --model opus; else opus when the diff touches app/src/input/, app/src/engine/, app/src/units/, engine/ or spec/keyboard.yaml, else sonnet)" || echo " (opus when the diff touches app/src/input/, app/src/engine/, app/src/units/, engine/ or spec/keyboard.yaml, else sonnet)"; })"; fi
  echo "--- bundle ($bundle, $(wc -l < "$bundle") lines) ---"; cat "$bundle"
  echo "--- commands ---"
  echo "git worktree add $wt -b $branch phase-1   (or: git worktree add $wt $branch, when the branch exists)"
  if [[ $nowork -eq 1 ]]; then
    echo "(--no-worker: no worker; the queue's git -C $wt merge phase-1 comes first, a conflict is a fix round for $agent)"
  else
    echo "cat $bundle | claude -p --agent $agent --model $model --effort $effort ${claude_common[*]} ${worker_tools[*]} -n pl-$n-$agent \"<worker prompt>\""
  fi
  echo "queue (after the worker and after each fix round): tools/devlock.sh acquire integ pipeline-$n 7200 (wait logged); git -C $wt merge phase-1 (a conflict is a resolve round); the engine; the cheap checks; the audit beside the long ones; on APPROVED the merge and the engine promotion, then release; a failed check or a FIX releases integ before its fix round"
  echo "audit beside the checks (A84): once docs, typecheck, size, redfirst and vitest passed, audited=HEAD, the behaviour diff (under host-cpu, before golden or e2e start), then sofia in the background while golden, its stages, e2e and shell run; the round waits for both (a failed check releases integ first); a failed cheap check starts no audit; the fix round's input is the failing output, then the audit's findings"
  echo "checks in $wt (under host-cpu, in the order above, the first failure stops them): docs-check; typecheck; npm run index && build && size; red-first; npm run index && FIND_INDEX=required npm test; golden and the stages; e2e; the shell tests"
  if [[ "$(model_cap "$coord")" == sonnet ]]; then echo "git -C $wt diff -U5 phase-1...<audited sha> | claude -p --agent sofia --model <capped: opus for a gorge package or a diff matching $maths_re; else sonnet> ${audit_tools[*]} \"AUDIT ...\""; else
  echo "git -C $wt diff -U5 phase-1...<audited sha> | claude -p --agent sofia --model ${audit_model/auto/<auto: opus for --model opus or app/src/input/, app/src/engine/, engine/, spec/keyboard.yaml; else sonnet>} ${audit_tools[*]} \"AUDIT ...\""; fi
  echo "audit input: the criteria, the diff, then \"## Behaviour changes\": when the diff touches engine/, app/src/engine/, app/src/input/ or app/src/units/, GIAC_MJS_A=<phase-1 engine>/giac.mjs GIAC_MJS_B=<the branch's engine>/giac.mjs node app/scripts/behaviour-diff.ts <phase-1 worktree> $wt (once per audit round, timeout 20 min, never retried; timeout -> \"timed out after 20 min\"; over half of a tree's runs throwing -> \"failed to run\"), else \"none\"; a change the package does not name is a FIX"
  echo "audited=\$(git -C $wt rev-parse HEAD) at each audit; the merge takes that sha, or stops with NOT MERGED (the branch is not the audited HEAD) when $branch is not at it"
  echo "git -C $integ merge --no-ff --signoff <audited sha>; git worktree remove $wt; git branch -d $branch   (still in the queue; NOT MERGED when phase-1 is not an ancestor of the audited sha)"
  echo "environment for the worker, the fix rounds and the checks: N62_QALC_DL_DIR, N62_DL_DIR, PW_PORT=$PW_PORT"
  rm -rf "$run"; echo "RESULT #$n $id: DRY RUN (nothing started)"; exit 0
fi

runno="$n"
log "pipeline #$n $id ($agent, $model, effort $effort) on $branch: started; PW_PORT $PW_PORT; bundle $bundle"
[[ -z "$cap_note" ]] || log "pipeline #$n $id: $cap_note"
runlog "start $id $agent $model $branch"
# A301: the work budget (pipeline-lockwaits.sh): past N62_WORK_CAP s (21600) of work, its lock waits not counted, the run ends itself.
# The handler may run inside a redirected call (a check's own_sh > log), so the RESULT line goes to the run's own stdout, kept as result_fd.
exec {result_fd}>&1
work_cap_hit() {
  trap - USR1; work_alarm=""
  local w; w="$(work_done) s of work, $lock_waits_total s of lock waits"
  log "pipeline #$n $id: NOT MERGED (work cap $work_cap s: $w); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (work cap $work_cap s: $w; branch $branch, worktree $wt kept; see $run)" >&"$result_fd"; exit 1
}
work_cap_start "${N62_WORK_CAP:-21600}" work_cap_hit

# A28: no run checks against an engine that phase-1 lacks.
engine_log="$run/engine-build.log"
# A47b: a build from the phase-1 worktree's sources runs under integ (no merge changes them meanwhile; integ before host-cpu).
if [[ $engine_managed -eq 1 ]]; then
  p1key="$(engine_key "$main" phase-1)"
  if [[ "$(engine_stamp "$engine_root/gsl")" != "$p1key" || "$(engine_stamp "$engine_root/key-$p1key")" != "$p1key" ]]; then
    integ_take "pipeline-$n" "pipeline #$n $id:" || die "integ lock busy for 7200 s (phase-1's engine)"
    cpu_waited=0; cpu_said=0  # A303: a build's host-cpu only by a try under integ; busy, integ is released while the start waits for it
    while :; do
      p1key="$(engine_key "$main" phase-1)"  # phase-1 may have moved while this run waited
      engine_built "$p1key" || host_cpu_try "pipeline-$n" && break  # built (or a stamped gsl to copy): no host-cpu needed
      cpu_wait_released "pipeline-$n" "pipeline #$n $id:" "the run's start" || die "$lock_why (phase-1's engine)"
    done
    if [[ "$(engine_stamp "$engine_root/gsl")" != "$p1key" ]]; then
      log "pipeline #$n $id: shared engine is not phase-1's ($p1key); rebuilding first"
      t0=$SECONDS
      engine_build "$integ" "$p1key" "$engine_root" "$engine_log" && engine_promote "$engine_root" "$p1key" || die "engine build: ${engine_why:-promote failed}"
      log "pipeline #$n $id: shared engine rebuilt: key $p1key, giac.wasm sha256 $(engine_sha "$engine_root/gsl") ($((SECONDS - t0)) s)"
    fi
    engine_ensure "$integ" "$p1key" "$engine_root" "$engine_log" || die "engine build (phase-1, key $p1key): $engine_why"
    host_cpu_drop; integ_drop
  fi
fi

# The worker's worktree, fresh from phase-1 or resumed from the branch's last commit.
resumed=0
if git show-ref --verify --quiet "refs/heads/$branch"; then
  existing="$(git worktree list --porcelain | awk -v b="refs/heads/$branch" '/^worktree /{w=$2} $0=="branch "b{print w}')"
  if [[ -n "$existing" ]]; then wt="$existing"; else git worktree add "$wt" "$branch" >/dev/null; fi
  runlog "resume $branch in $wt"; resumed=1
else
  git worktree add "$wt" -b "$branch" phase-1 >/dev/null
fi
setup_node_modules "$wt"

# A28: GIAC_OUT for the worker, the fix rounds and the checks: the shared engine, or the build of the branch's own key.
select_engine() {
  [[ $engine_managed -eq 1 ]] || return 0
  local k t0=$SECONDS; k="$(engine_key "$wt" HEAD)"
  if [[ "$k" != "$p1key" && "$(engine_stamp "$engine_root/key-$k")" != "$k" ]]; then log "pipeline #$n $id: building the branch's engine, key $k (phase-1: $p1key)"; fi
  engine_ensure "$wt" "$k" "$engine_root" "$engine_log" || die "engine build: $engine_why"
  export GIAC_OUT="$engine_root/key-$k"
  runlog "engine: key $k, GIAC_OUT=$GIAC_OUT ($((SECONDS - t0)) s)"
}
select_engine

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
    e2e)    own_sh 'cd "$1" && shift && FORCE_COLOR=0 timeout 1800 npx playwright test "$@"' "$wt/app" "${files[@]}" >> "$2" 2>&1 < /dev/null;;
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
    size)      own_sh 'cd "$1" && timeout 1800 npm run -s index && timeout 1800 npm run -s build && timeout 300 npm run -s size' "$wt/app" > "$2" 2>&1 < /dev/null;;
  esac
}
machine_end() {  # <check> <log>: a machine failure ends the run, no fix round (A24)
  host_cpu_drop; local mline; mline="$(grep -m1 -E "$MACHINE_RE" "$2" | cut -c1-160)"
  log "pipeline #$n $id: NOT MERGED (machine: $1: $mline); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (machine: $1: $mline; worktree $wt kept; see $2)"; exit 1
}
# A83: the pre-flight, after the worker and after each fix round, before queue_enter (--checks auto only): in the run's worktree,
# without integ, the lint rules (preflight_lint), the Docs step's files (docs_step_lint, A275; docsstep, free as docs is), docs, trust (A279; when the list has it, free as docs is), typecheck and, when the list has it, size (under host-cpu). It stops at the
# first failure, writes preflight-<round>.txt and returns 1: a fix round, counted with the queue's. Every queue round runs the full list.
preflight() {  # <round>
  local round="$1" name out rc=0 list t0=$SECONDS
  [[ "$checks" == auto ]] || return 0
  list="$(want_checks)"; : > "$run/preflight-$round.txt"
  for name in lint docsstep docs trust typecheck size; do
    [[ $name == lint || $name == docsstep || ",$list," == *",$name,"* ]] || continue
    out="$run/preflight-$round-$name.log"
    case "$name" in
      lint) preflight_lint "$wt" > "$out" 2>&1 || rc=1;;  docsstep) docs_step_lint "$wt" "$bundle" > "$out" 2>&1 || rc=1;;
      size) host_cpu_take "pipeline-$n" "pipeline #$n $id:" || die "host-cpu lock busy for 7200 s"
            cheap_check size "$out" || rc=1; host_cpu_drop;;
      *)    cheap_check "$name" "$out" || rc=1;;
    esac
    if [[ $rc -eq 1 ]]; then
      [[ "$name" == lint || "$name" == docsstep ]] || ! machine_failure "$out" || machine_end "$name" "$out"
      { echo "## $name failed (full log: $out)"; excerpt "$out"; echo; } > "$run/preflight-$round.txt"
      runlog "pre-flight $name: FAILED ($((SECONDS - t0)) s)"; return 1
    fi
    runlog "pre-flight $name: ok"
  done
  runlog "pre-flight passed ($((SECONDS - t0)) s)"
}
# A84: golden, its stages, e2e and shell are the long checks: the audit starts before the first of them (audit_start), so it runs beside
# them; a round whose cheap checks (docs, typecheck, size, redfirst, vitest) fail starts no audit.
long_check() { case "$1" in golden|stages|e2e|shell) return 0;; *) return 1;; esac; }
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

# Round 0: the worker (with --no-worker, none: the queue's merge of phase-1 is its first step).
rounds=0; resolves=0; counted=0; free_used=0  # A124: rounds numbers every fix round (file names); counted holds those that use up one of two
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
      die "merge of phase-1 into $branch failed without conflicts: $(tail -n 1 "$run/premerge.log")"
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

worker_ran=0
if [[ $nowork -eq 0 ]]; then
  worker_ran=1
  # A38: a resumed branch gets phase-1 first, so its worker starts on today's code
  [[ $resumed -eq 0 ]] || merge_phase1
  run_agent "pl-$n-$agent" "$run/worker-0.log" "$agent" "$model" "$effort" "$bundle" "$worker_prompt" "${worker_tools[@]}"
  agent_cut worker
  log "pipeline #$n $id: worker done, $(git -C "$wt" log -1 --format=%h) — $(tail -n 1 "$run/worker-0.log" | cut -c1-120)"
  # A55, A64: a worker that asks for its task again, says it is missing, or says not done has not done the package: no checks, no audit
  if task_questioned "$run/worker-0.log"; then
    log "pipeline #$n $id: NOT MERGED (the worker questioned its task or said not done: $(task_question_line "$run/worker-0.log" | cut -c1-120)); branch $branch kept"
    echo "RESULT #$n $id: NOT MERGED (the worker questioned its task or said not done; branch $branch, worktree $wt kept; reply: $(task_question_line "$run/worker-0.log" | cut -c1-120))"; exit 1
  fi
fi
if [[ -z "$(git -C "$wt" log --oneline "phase-1..HEAD")" ]]; then
  log "pipeline #$n $id: NOT MERGED (no commits on $branch)"; echo "RESULT #$n $id: NOT MERGED (no commits; worktree $wt kept)"; exit 1
fi
# A258: the worker ended with commits: a usage limit from here on (a fix or resolve round, the audit) reruns without a new worker
if [[ $worker_ran -eq 1 ]]; then
  mkdir -p "$(dirname "$limit_marker")"; git -C "$wt" rev-parse HEAD > "$limit_marker.tmp.$$" && mv -f "$limit_marker.tmp.$$" "$limit_marker"
  runlog "limit-resume marker $limit_marker: $(cat "$limit_marker")"
fi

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

# The checks and the audit share at most two counted fix rounds, plus at most two free ones (A124: only docs or size failed, the audit asked for
# nothing); a fix round runs outside the queue. A84: a queue round runs the cheap checks,
# then the audit beside the long ones, and waits for both; its fix round gets the failing output, then the audit's findings.
verdict=""; audited=""
while :; do
  select_engine  # a branch with its own engine key builds it before it queues (host-cpu only)
  verdict=""; audit_pid=""; audit_ran=0; crc=0
  if ! preflight "$rounds"; then  # A83: the cheap checks before the queue, without integ
    log "pipeline #$n $id: pre-flight failed (round $rounds): $(fail_line "$run/preflight-$rounds.txt")"
    reason="the pre-flight failed"; feedback="$run/preflight-$rounds.txt"; afix=0
  else
    queue_enter
    run_checks "$rounds" || crc=1
    if [[ $crc -eq 1 ]]; then
      log "pipeline #$n $id: checks failed (round $rounds): $(fail_line "$run/fail-$rounds.txt" "$run/fail-$rounds.names")"
      queue_leave  # nothing merges this round: the audit, if it runs, finishes outside the queue
    elif [[ $checks_stopped -eq 0 ]]; then log "pipeline #$n $id: checks passed (round $rounds)"; fi  # A276: a stopped round logged its stop line
    [[ -z "$audit_pid" ]] || { audit_finish; audit_ran=1; }
    [[ $crc -eq 1 || "$verdict" != APPROVED ]] || break
    afix=0; [[ $audit_ran -eq 0 || "$verdict" == APPROVED ]] || afix=1  # A124: a free round has no audit FIX
    if [[ $crc -eq 0 ]]; then reason="the audit asked for fixes"; feedback="$run/audit-$rounds.log"
    elif [[ $audit_ran -eq 0 || "$verdict" == APPROVED ]]; then reason="the checks failed"; feedback="$run/fail-$rounds.txt"
    else
      reason="the checks failed and the audit asked for fixes"; feedback="$run/feedback-$rounds.txt"
      { cat "$run/fail-$rounds.txt"; echo "## The audit's findings (sofia read ${audited:0:9} while the checks ran)"; cat "$run/audit-$rounds.log"; } > "$feedback"
    fi
  fi
  queue_leave  # a failed check or a FIX: the fix round runs outside the queue
  free=0; round_free "$feedback" "$afix" "$free_used" && free=1  # A124
  if [[ $free -eq 0 && $counted -ge 2 ]]; then
    log "pipeline #$n $id: NOT MERGED after two fix rounds; branch $branch kept at $(git -C "$wt" log -1 --format=%h)"
    echo "RESULT #$n $id: NOT MERGED ($reason twice; branch $branch, worktree $wt kept; see $run)"; exit 1
  fi
  rounds=$((rounds + 1))
  if [[ $free -eq 1 ]]; then free_used=$((free_used + 1)); rnd="fix round $rounds"; log "pipeline #$n $id: round $rounds free (docs or size only; $free_used of 2)"
  else counted=$((counted + 1)); rnd="fix round $counted of 2"; fi
  { echo "# Fix round $rounds for pipeline run $n ($id): $reason"; echo; names_block "$run/fail-$((rounds - 1)).names"; cat "$feedback"; echo; echo "# The task bundle"; cat "$bundle"; } > "$run/fix-$rounds.in"
  fix_prompt="You are $agent on branch $branch in your own worktree, $rnd for package $id: $reason. On stdin: the failing output, then the audit findings (a round may have only one of them), then the task bundle. Fix the cause (not the test), add the regression test where one is missing, run the failing check yourself, change no shared file except the docs files your package's Docs step names. When app/ changed, run \`npm run size\` from app/ before your report; a size failure is yours to fix, or to bring the pin's cut for. Commit with git commit -s and your model's trailer, and amend nothing. $time_note $no_wait Reply in at most five lines: last commit, what you fixed, anything you could not fix."
  run_agent "fix-$n-$rounds" "$run/fix-$rounds.log" "$agent" "$model" "$effort" "$run/fix-$rounds.in" "$fix_prompt" "${worker_tools[@]}"
  agent_cut "worker of fix round $rounds"
  log "pipeline #$n $id: fix round $rounds done, $(git -C "$wt" log -1 --format=%h)"
  if task_questioned "$run/fix-$rounds.log"; then  # A55: as after the first worker
    log "pipeline #$n $id: NOT MERGED (the worker questioned its task or said not done: $(task_question_line "$run/fix-$rounds.log" | cut -c1-120)); branch $branch kept"
    echo "RESULT #$n $id: NOT MERGED (the worker questioned its task or said not done; branch $branch, worktree $wt kept; reply: $(task_question_line "$run/fix-$rounds.log" | cut -c1-120))"; exit 1
  fi
done

# Still in the queue: merge into phase-1 in its worktree. Only the audited commit is merged, only when the branch points at it
# (A17), and only when it holds phase-1 as it is now (A47b: then the merge commit's tree is the audited tree).
work_cap_stop  # A301: the merge, the books and the engine's promotion are never cut by the work cap
if ! why="$(audited_head_check "$wt" "$branch" "$audited")"; then
  queue_leave; log "pipeline #$n $id: NOT MERGED (the branch is not the audited HEAD): $why; branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (the branch is not the audited HEAD; $why; worktree $wt kept)"; exit 1
fi
if [[ $merge -eq 0 ]]; then
  queue_leave; echo "RESULT #$n $id: APPROVED, not merged (--no-merge); merge: git -C $integ merge --no-ff --signoff $audited"; exit 0
fi
integ_clean "$integ" || dirty_stop  # the audit read the branch, not the phase-1 worktree: an edit made meanwhile is still stopped
git merge-base --is-ancestor phase-1 "$audited" || queue_stop "phase-1 moved while the run held integ, so the audited commit lacks it"
merge_key_before=""; [[ $engine_managed -eq 0 ]] || merge_key_before="$(engine_key "$main" phase-1)"
if git -C "$integ" merge --no-ff --signoff -m "Merge $branch: $id (pipeline run $n)" "$audited" > "$run/merge.log" 2>&1; then
  mc="$(git -C "$integ" rev-parse --short HEAD)"
  git worktree remove --force "$wt" >/dev/null 2>&1 || true; claude_scratch_remove "$wt"  # A69: the run's Claude scratch folder goes with its worktree
  git -C "$integ" branch -d "$branch" >/dev/null 2>&1 || true
  log "pipeline #$n $id: MERGED $mc (audited ${audited:0:9})"
  result="RESULT #$n $id: MERGED $mc"
  rc=0
  # A287: the books, the next commit on phase-1, still under integ; a failure resets phase-1 to the merge and never changes the RESULT
  if books_after_merge "$integ" "$(git -C "$integ" rev-parse HEAD)" "$id" "$branch" "$pkg_drop"; then runlog "books: $books_note"
    [[ "$books_note" == none* || "$books_note" == nothing* ]] || log "pipeline #$n $id: books kept ($books_note)"
  else log "pipeline #$n $id: WARN books not kept: $books_note"; fi
else
  why="$(merge_failure_reason "$integ" "$run/merge.log")"
  git -C "$integ" merge --abort >/dev/null 2>&1 || true
  [[ "$why" == conflict ]] && why="merge conflict"
  log "pipeline #$n $id: NOT MERGED ($why); branch $branch kept"
  result="RESULT #$n $id: NOT MERGED ($why; branch $branch, worktree $wt kept)"
  rc=1
fi
# A28: a merge that changed the engine's key moves the shared engine to that build (old one kept as gsl.prev), still in the queue
# (A47b), so the next run's start finds it.
if [[ $rc -eq 0 && $engine_managed -eq 1 ]]; then
  mkey="$(engine_key "$main" phase-1)"; engine_why=""
  if [[ "$mkey" != "$merge_key_before" ]]; then
    if [[ "$(engine_stamp "$engine_root/key-$mkey")" != "$mkey" ]] && ! host_cpu_try "pipeline-$n"; then  # A303: never a host-cpu wait under integ
      log "pipeline #$n $id: engine promotion for key $mkey left to the next start (host-cpu busy: $(cat "$coord/locks/host-cpu/owner" 2>/dev/null || echo '?'))"
    elif [[ "$(engine_key "$integ" HEAD)" == "$mkey" ]] && engine_build "$integ" "$mkey" "$engine_root" "$engine_log" && engine_promote "$engine_root" "$mkey"; then
      log "pipeline #$n $id: shared engine is now key $mkey, giac.wasm sha256 $(sha256sum "$engine_root/gsl/giac.wasm" | cut -d' ' -f1) (old kept as gsl.prev)"
    else
      log "pipeline #$n $id: engine promotion FAILED for key $mkey (${engine_why:-promote failed}); the next start rebuilds it"
    fi
    host_cpu_drop
  fi
fi
queue_leave
# Garbage collection every 3rd finished task.
if (( n % 3 == 0 )); then "$integ/scripts/gc.sh" --apply >> "$run/run.log" 2>&1 || log "pipeline #$n: gc failed (see $run/run.log)"; fi
echo "$result"; exit $rc

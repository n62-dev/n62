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
#       --checks LIST       auto (default), none, or a comma list of docs,trust,typecheck,size,redfirst,vitest,golden,e2e,pwa,shell (auto
#                           runs them in that order, A83, and the pre-flight before each queue entry; a list runs no pre-flight)
#       --no-merge          stop after the audit; print the merge command (and the branch's weight) instead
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
#                           logs `NIGHTLY <n> <tool>: <runs> runs, <known> known, <new> new (seed <s>)` or `NIGHTLY <n> <tool>: FAILED (<reason>)` (A305: the last line `WORD FAILED…` or `Error…` of its output, else its first line),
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
# minus its lock waits passes N62_WORK_CAP s (21600: the worker's 4 h and 2 h for the checks, the audit and a fix round); A320: not
# between a round's audit APPROVED and the end of that round's checks, up to the cap plus N62_WORK_CAP_GRACE s (7200). Its tokens line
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
source "$self_dir/pipeline-pwa.sh"  # A306: PWA_RE, pwa_selected, pwa_port
source "$self_dir/pipeline-e2efirst.sh"  # A309: the specs of an e2e red run first in the next round
source "$self_dir/pipeline-giacsrc.sh"  # A315: the patched Giac source for a patch package
source "$self_dir/pipeline-weight.sh"  # A250: the branch weight guard at the merge sites
source "$self_dir/pipeline-rounds.sh"  # A290: the agents, checks, queue entry and audit of a run's rounds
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

source "$self_dir/pipeline-jobs.sh"  # A290: pass, device, flakes, nightly, report, selftest; each exits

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
    auto)  # A83: the cheap checks first (medians: docs 3 s, typecheck 15 s, size 20 s, redfirst 5 s, vitest 53 s, golden 240 s, e2e 607 s, pwa 34 s: build, preview and 20 tests, A306)
      local f list="docs"; f="$(changed)"  # A279: trust after docs when a file trust reads changed (pipeline-lib.sh TRUST_RE)
      ! trust_selected <<<"$f" || list="$list,trust"
      list="$list,typecheck"  # A280: size and e2e by the paths the build and the specs read (pipeline-lib.sh BUILD_RE, E2E_RE)
      ! build_selected <<<"$f" || list="$list,size"
      ! red_first_wanted "$spec_file" || list="$list,redfirst"
      list="$list,vitest"
      ! golden_selected <<<"$f" || list="$list,golden"
      ! e2e_selected <<<"$f" || list="$list,e2e"
      ! pwa_selected <<<"$f" || list="$list,pwa"  # A306: the service worker's files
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
  echo "checks: docs,typecheck,vitest always; + trust when a file under tests/golden/, README.md, engine/giac/patches/ or tools/trust/ changed (TRUST_RE, A279); + size when app/ or a file the build reads changed, e2e when app/ or a file the e2e specs read changed (E2E_RE, BUILD_RE: spec/, tests/core/, tests/tasks/, ...; A280); + pwa (npm run test:pwa) when the service worker's files changed (PWA_RE, A306); + redfirst when the package says its tests fail on phase-1 or the stock build; + golden and its stages when engine or parser changed; + shell when scripts/ or tools/*.sh changed"
  echo "checks order (auto): docs, typecheck, size, redfirst, vitest, golden, stages, e2e, pwa, shell (A83: the cheap ones first); every queue round runs the whole list, and after an e2e red first the spec files that failed, before golden, ending the round while they fail (A309); trust follows docs when a file trust reads changed (A279)"
  books_dry "$id" "$branch" "$pkg_drop" "$integ"
  echo "dead links (A140): after every merge of phase-1 into the branch (a resumed worker start, the queue entry, review-only) every link in tracked Markdown to a missing docs/shifts/packages/*.md, any id, is unlinked in a commit of its own: chore($id): drop links to deleted package files (A140)"
  echo "pre-flight (auto; after the worker and after each fix round, before the queue, in $wt without integ): lint (a new engine/giac/patches/NNNN-*.patch has its README row; a report commit), the Docs step (each docs file the task's Docs step names is changed on the branch, A275f1; no way out, A287), docs (--budgets warn: a full shared file warns, A287), trust (npm run trust:check, only when a file under tests/golden/, README.md, engine/giac/patches/ or tools/trust/ changed, TRUST_RE, A279; a stale count says to run npm run trust:refresh from app/), typecheck, the text-rules baseline test alone when a file under app/src/ or app/scripts/ changed (A320), size when app/ or a file the build reads changed (BUILD_RE; under host-cpu); a failure is a fix round (one of the two; free when only docs, the Docs step, trust or size failed, A124) and never enters the queue"
  if git show-ref --verify --quiet "refs/heads/$branch"; then changed() { git diff --name-only "phase-1...$branch"; }; echo "checks for $branch as it is now: $(want_checks)"; fi
  echo "stray check (A88): before the worker and each fix or resolve round the top level of $(dirname "$main") and $main/.claude/worktrees is listed; afterwards one log line per new entry: pipeline #<n> $id: WARN new file outside the worktree: <path> (a worktree git knows is not new; warns only)"
  echo "locks: $branch_lock for the whole run (a second run on $branch is refused); integ and host-cpu wait up to 7200 s each; lock order integ before host-cpu; in the queue host-cpu is only tried under integ: busy, integ is released while the run waits for it (A301), then waited for keeping host-cpu (at most ${N62_PAIR_WAIT:-60} s, A311) and the entry repeated; work cap ${N62_WORK_CAP:-21600} s of work, the lock waits not counted (A301); after audit APPROVED the round's checks finish first, hard ceiling $(work_cap_grace) s over it (A320)"
  if [[ "$(model_cap "$coord")" == sonnet ]]; then echo "model cap (A262): sonnet for the worker and its rounds${cap_note:+ ($cap_note)}; the audit opus only for a gorge package or a diff matching $maths_re, else sonnet"; else
  [[ "$audit_model" == auto || "$audit_model" == opus ]] || { [[ "$agent" == gorge ]] && echo "audit model raised to opus: gorge package (--audit-model $audit_model is a floor)"; }
  echo "audit model: $audit_model$([[ "$audit_model" == auto ]] && { [[ "$model" == opus ]] && echo " (opus: --model opus; else opus when the diff touches app/src/input/, app/src/engine/, app/src/units/, engine/ or spec/keyboard.yaml, else sonnet)" || echo " (opus when the diff touches app/src/input/, app/src/engine/, app/src/units/, engine/ or spec/keyboard.yaml, else sonnet)"; })"; fi
  if giac_src_wanted "$agent" "$spec_file"; then  # A315: a real run makes the tree before the worker, from the worktree's patches
    gsv="$self_dir/../engine/giac/src-view.sh"
    if [[ -x "$gsv" ]]; then giac_src_note "$("$gsv" --path "$tasks/giac-src")" >> "$bundle"; echo "giac source (A315): $gsv $tasks/giac-src before the worker (no lock: an unpack)"; fi
  fi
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
  echo "checks in $wt (under host-cpu, in the order above, the first failure stops them): docs-check; typecheck; npm run index && build && size; red-first; npm run index && FIND_INDEX=required npm test; golden and the stages; e2e; pwa (npm run test:pwa, PW_PWA_PORT beside PW_PORT); the shell tests"
  if [[ "$(model_cap "$coord")" == sonnet ]]; then echo "git -C $wt diff -U5 phase-1...<audited sha> | claude -p --agent sofia --model <capped: opus for a gorge package or a diff matching $maths_re; else sonnet> ${audit_tools[*]} \"AUDIT ...\""; else
  echo "git -C $wt diff -U5 phase-1...<audited sha> | claude -p --agent sofia --model ${audit_model/auto/<auto: opus for --model opus or app/src/input/, app/src/engine/, engine/, spec/keyboard.yaml; else sonnet>} ${audit_tools[*]} \"AUDIT ...\""; fi
  echo "audit input: the criteria, the diff, then \"## Behaviour changes\": when the diff touches engine/, app/src/engine/, app/src/input/ or app/src/units/, GIAC_MJS_A=<phase-1 engine>/giac.mjs GIAC_MJS_B=<the branch's engine>/giac.mjs node app/scripts/behaviour-diff.ts <phase-1 worktree> $wt (once per audit round, timeout 20 min, never retried; timeout -> \"timed out after 20 min\"; over half of a tree's runs throwing -> \"failed to run\"), else \"none\"; a change the package does not name is a FIX"
  echo "audited=\$(git -C $wt rev-parse HEAD) at each audit; the merge takes that sha, or stops with NOT MERGED (the branch is not the audited HEAD) when $branch is not at it"
  echo "git -C $integ merge --no-ff --signoff <audited sha>; git worktree remove $wt; git branch -d $branch   (still in the queue; NOT MERGED when phase-1 is not an ancestor of the audited sha, or tools/repo-weight.sh refuses its weight, A250)"
  echo "environment for the worker, the fix rounds and the checks: N62_QALC_DL_DIR, N62_DL_DIR, PW_PORT=$PW_PORT"
  rm -rf "$run"; echo "RESULT #$n $id: DRY RUN (nothing started)"; exit 0
fi

runno="$n"
log "pipeline #$n $id ($agent, $model, effort $effort) on $branch: started; PW_PORT $PW_PORT; bundle $bundle"
[[ -z "$cap_note" ]] || log "pipeline #$n $id: $cap_note"
runlog "start $id $agent $model $branch"
# A301: the work budget (pipeline-lockwaits.sh): past N62_WORK_CAP s (21600) of work, its lock waits not counted, the run ends itself
# (A320: an approved round's checks finish first).
# The handler may run inside a redirected call (a check's own_sh > log), so the RESULT line goes to the run's own stdout, kept as result_fd.
exec {result_fd}>&1
work_cap_hit() {
  trap_returned=1  # A320: an own_sh or own_wait that this signal interrupted waits on
  ! work_cap_extend || return 0
  trap '' USR1
  local c="$work_cap s" w; w="$(work_done) s of work, $lock_waits_total s of lock waits"
  [[ $work_cap_passed -eq 0 || $work_cap -eq $work_cap_passed ]] || c="$c, the hard ceiling over $work_cap_passed s"
  log "pipeline #$n $id: NOT MERGED (work cap $c: $w); branch $branch kept"
  echo "RESULT #$n $id: NOT MERGED (work cap $c: $w; branch $branch, worktree $wt kept; see $run)" >&"$result_fd"; exit 1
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
  kept_wip_commit  # A321: before anything reads HEAD or merges phase-1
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
# Round 0: the worker (with --no-worker, none: the queue's merge of phase-1 is its first step). The functions of the rounds are in
# pipeline-rounds.sh (A290).
rounds=0; resolves=0; counted=0; free_used=0  # A124: rounds numbers every fix round (file names); counted holds those that use up one of two
worker_ran=0
if [[ $nowork -eq 0 ]]; then
  worker_ran=1
  # A38: a resumed branch gets phase-1 first, so its worker starts on today's code
  [[ $resumed -eq 0 ]] || merge_phase1
  giac_src_lines >> "$bundle"  # A315: after the merge, so a kept branch has src-view.sh and phase-1's patches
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
    round_checks=1; run_checks "$rounds" || crc=1; round_checks=0  # A320: here an APPROVED audit keeps the work cap off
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
  work_cap_due work_cap_hit  # A320: the cap that an approved round passed stops its fix round
  rounds=$((rounds + 1))
  if [[ $free -eq 1 ]]; then free_used=$((free_used + 1)); rnd="fix round $rounds"; log "pipeline #$n $id: round $rounds free (docs or size only; $free_used of 2)"
  else counted=$((counted + 1)); rnd="fix round $counted of 2"; fi
  { echo "# Fix round $rounds for pipeline run $n ($id): $reason"; echo; names_block "$run/fail-$((rounds - 1)).names"; cat "$feedback"; echo; echo "# The task bundle"; cat "$bundle"; [[ $nowork -eq 0 ]] || giac_src_lines; } > "$run/fix-$rounds.in"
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
weight_ok=1; weight_check "$audited" "$id" || weight_ok=0; runlog "$weight_why"  # A250
if [[ $merge -eq 0 ]]; then
  queue_leave; echo "RESULT #$n $id: APPROVED, not merged (--no-merge); merge: git -C $integ merge --no-ff --signoff $audited ($weight_line)"; exit 0
fi
integ_clean "$integ" || dirty_stop  # the audit read the branch, not the phase-1 worktree: an edit made meanwhile is still stopped
git merge-base --is-ancestor phase-1 "$audited" || queue_stop "phase-1 moved while the run held integ, so the audited commit lacks it"
[[ $weight_ok -eq 1 ]] || queue_stop "$weight_why"  # no new commit shrinks history: the owner squashes, or writes the Weight line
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

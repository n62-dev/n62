#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-lib.sh: small helpers of scripts/pipeline.sh, sourced by it, by scripts/gc.sh, scripts/night.sh and the shell tests (A17). The red-first stage (red_first and its stock engine build) is in scripts/pipeline-redfirst.sh (A274).

# audited_head_check <worktree> <branch> <audited sha>: succeeds when refs/heads/<branch> is the audited commit;
# otherwise prints why on stdout and fails. A worker that detached HEAD and committed there leaves the branch behind
# the commit the audit read (run 59 merged aa1fad5 while its audit had approved ee654cd).
audited_head_check() {
  local wt="$1" br="$2" sha="$3" tip
  tip="$(git -C "$wt" rev-parse -q --verify "refs/heads/$br^{commit}" 2>/dev/null || true)"
  [[ -n "$sha" ]] || { echo "no audited commit recorded"; return 1; }
  [[ -n "$tip" ]] || { echo "branch $br does not exist"; return 1; }
  [[ "$tip" == "$sha" ]] || { echo "branch $br is at ${tip:0:9}, the audit read ${sha:0:9}"; return 1; }
  return 0
}

# sync_diff <worktree> <sha> (A256): the audit input of a --sync run, on stdout: (1) the merge commits on the branch's own line since
# phase-1 with their --remerge-diff (only the hunks resolved by hand; first-parent, so the commits a merge brought in are not walked), or
# the one line "no conflicts: the merge resolved nothing by hand"; (2) the run's own non-merge commits on that line in full (a merge-back's
# reverts, a sync's fix rounds); (3) one stat of phase-1...<sha>, headed "audited where it was made".
sync_diff() {
  local wt="$1" sha="$2" merges
  merges="$(git -C "$wt" log --first-parent --merges -p --diff-merges=remerge -U5 --format='### merge commit %h %s' "phase-1..$sha")"
  echo "## Merge commits: conflict resolutions (git log --first-parent --merges --remerge-diff -U5 phase-1..$sha)"
  if grep -q '^diff ' <<<"$merges"; then printf '%s\n' "$merges"; else echo "no conflicts: the merge resolved nothing by hand"; fi
  echo; echo "## The run's own commits, in full (git log -p --no-merges --first-parent -U5 phase-1..$sha)"
  git -C "$wt" log --first-parent --no-merges -p -U5 --format='### commit %h %s' "phase-1..$sha"
  echo; echo "## The rest of phase-1...$sha, audited where it was made (git diff --stat phase-1...$sha)"
  git -C "$wt" diff --stat "phase-1...$sha"
}

# from_opus_pass <reply file>: the reply from its last OPUS PASS line on (a line before it breaks the brief's form;
# passes 20, 21, 24 and 27 began with one; pass 91's reply held three blocks, A85). A reply without that line is printed whole.
from_opus_pass() {
  if grep -q '^OPUS PASS' "$1"; then awk 'NR == FNR { if (/^OPUS PASS/) last = FNR; next } FNR >= last' "$1" "$1"; else cat "$1"; fi
}

# A121: what a claude exit at a usage limit says (the words of Claude Code 2.1.319 included); always read only when claude exited
# non-zero. Used by pipeline.sh (agents, pass, report) and night.sh (henri), with grep -iE.
LIMIT_RE='usage limit|rate limit|429|overloaded|You.ve (hit|reached) your|You.re out of (usage|extra)'
# model_cap <coord dir> (A262, owner 2026-11-19, on Pro): prints "sonnet" when N62_MODEL_CAP, or else the first line of <coord>/model-cap,
# says sonnet; then the worker, its fix and resolve rounds, the pass and the report run on sonnet with no subagents, and the audit uses
# opus only for a maths diff (resolve_audit_model). Prints nothing otherwise; N62_MODEL_CAP=none overrides the file (the selftest).
model_cap() {
  local c="${N62_MODEL_CAP:-}"
  [[ -n "$c" ]] || c="$(head -n1 "$1/model-cap" 2>/dev/null || true)"
  [[ "${c//[[:space:]]/}" != sonnet ]] || echo sonnet
}

# A bare missing module ('vitest', '@capacitor/clipboard') is the machine's; a relative one ('./x.ts') is the worker's own import (A34).
MACHINE_RE="command not found|node_modules (is )?missing|Cannot find module '[^./']"
# machine_failure <check log>: succeeds when the log shows the machine, not the code, failed (A24, A34).
machine_failure() {
  grep -qE "$MACHINE_RE" "$1" 2>/dev/null
}

# node_modules_stale <app dir>: succeeds when node_modules lacks a non-optional package of package-lock.json (A34): the rule is
# that every such package is in node_modules/.package-lock.json.
node_modules_stale() {
  node -e '
    const fs = require("fs"), d = process.argv[1];
    let want, have;
    try { want = JSON.parse(fs.readFileSync(d + "/package-lock.json", "utf8")).packages; have = JSON.parse(fs.readFileSync(d + "/node_modules/.package-lock.json", "utf8")).packages; } catch { process.exit(0); }
    for (const [k, v] of Object.entries(want)) {
      if (!k.startsWith("node_modules/") || v.optional || v.link) continue;
      if (!(k in have)) process.exit(0);
      let got; try { got = JSON.parse(fs.readFileSync(d + "/" + k + "/package.json", "utf8")).version; } catch { process.exit(0); }
      if (v.version && got !== v.version) process.exit(0);
    }
    process.exit(1);' "$1"
}

# integ_clean <phase-1 worktree>: succeeds when nothing is staged or changed in it (untracked files do not count) (A24).
integ_clean() {
  [[ -z "$(git -C "$1" status --porcelain --untracked-files=no)" ]]
}

# merge_failure_reason <phase-1 worktree> <merge log>: "conflict" only when git lists unmerged files, else the log's last line (A24).
merge_failure_reason() {
  if [[ -n "$(git -C "$1" diff --name-only --diff-filter=U)" ]]; then echo conflict
  else echo "merge failed: $(tail -n 1 "$2" | cut -c1-200)"; fi
}

# ---- A124: free fix rounds ----
# docs_size_only <failure file>: succeeds when the file's "## <check> failed" headings are all docs, docsstep (A275), trust (A279) or size, and there is
# one (a lint, typecheck, vitest, e2e, golden, red-first or shell failure in it makes the round an ordinary one).
docs_size_only() {
  local h; h="$(grep -E '^## [a-z0-9]+ failed' "$1" 2>/dev/null | awk '{ print $2 }' | sort -u || true)"
  [[ -n "$h" ]] && ! grep -qvxE 'docs|docsstep|trust|size' <<<"$h"
}
# round_free <failure file> <audit asked for fixes: 0|1> <free rounds used>: succeeds when this fix round is free: the only failures are
# docs or size, the audit asked for nothing, and fewer than two free rounds were used (a run has at most two; then it counts as any).
round_free() {
  [[ "$2" -eq 0 && "$3" -lt 2 ]] && docs_size_only "$1"
}

# ---- A69: Claude's scratch folders ----
# Claude Code keeps a scratch folder per working directory in <tmp>/claude-<uid>/<the path, / and . written as ->; a gorge run leaves about
# 560 MB in it when its worktree is removed. claude_tmp_dir: the user's own root (N62_CLAUDE_TMP for tests).
claude_tmp_dir() { echo "${N62_CLAUDE_TMP:-/tmp/claude-$(id -u)}"; }
# claude_scratch_name <worktree path>: the folder's name.
claude_scratch_name() { local p="$1"; echo "${p//[\/.]/-}"; }
# claude_scratch_remove <worktree path>: removes the one folder named for that path; an empty or root path removes nothing.
claude_scratch_remove() {
  local name root; name="$(claude_scratch_name "${1:-}")"; root="$(claude_tmp_dir)"
  [[ "$name" =~ [^-] ]] || return 0
  [[ -d "$root/$name" ]] && rm -rf "${root:?}/$name"
  return 0
}

# stray_list <main checkout>: A88: the top level of the main checkout's parent and of its .claude/worktrees/, sorted, one path a
# line, without the worktrees git knows (a run's own are not strays). Never fails.
stray_list() {
  local main="$1" wtd w known="" parent
  wtd="$main/.claude/worktrees"; parent="$(dirname "$main")"
  {
    find "$parent" -mindepth 1 -maxdepth 1 2>/dev/null
    if [[ -d "$wtd" ]]; then
      wtd="$(cd "$wtd" && pwd -P)"
      while IFS= read -r w; do [[ "$(dirname "$w")" != "$wtd" ]] || known+="$w"$'\n'; done < <(git -C "$main" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p')
      find "$main/.claude/worktrees" -mindepth 1 -maxdepth 1 2>/dev/null | while IFS= read -r w; do
        grep -qxF "$wtd/$(basename "$w")" <<<"$known" || echo "$w"
      done
    fi
  } | LC_ALL=C sort
  return 0
}

# ---- engine builds (A28) ----
# engine_key <git dir> <rev>: a hash of the engine's inputs at <rev> (build-wasm.sh, patches/ without its README, wasm/), from the
# blob ids in the tree, so it needs no checkout and takes milliseconds.
engine_key() {
  git -C "$1" ls-tree -r "$2" -- engine/giac/build-wasm.sh engine/giac/patches engine/giac/wasm 2>/dev/null | { grep -v 'patches/README.md' || true; } | sha256sum | cut -c1-16
}
# engine_stamp <engine dir>: the key an engine directory was built from (empty when unstamped).
engine_stamp() { cat "$1/.engine-key" 2>/dev/null || true; }
engine_sha() { sha256sum "$1/giac.wasm" 2>/dev/null | cut -c1-16; }
# engine_build <worktree holding the sources> <key> <out root> <log>: builds once per key into <root>/key-<key> under the
# host-cpu lock; a finished build with the right stamp is reused, and the stamp is read again once the lock is held, so two
# runs that want one key build it once (A47a). A54: runs in the main shell (never in $( ): the traps and the registry of own_sh are
# lost there); the build is a child session the pipeline owns, the lock is host_cpu_take/host_cpu_drop (a held host-cpu is kept).
# On failure it sets engine_why (the build log's tail, or the lock text) and returns 1; it prints nothing.
engine_why=""
engine_build() {
  local src="$1" key="$2" root="$3" log="$4" dest tmp rc=0 took=0
  dest="$root/key-$key"; engine_why=""
  if [[ -f "$dest/giac.wasm" && "$(engine_stamp "$dest")" == "$key" ]]; then return 0; fi
  [[ $host_cpu_held -eq 1 ]] || took=1
  host_cpu_take "engine-$key" "engine $key:" || { engine_why="host-cpu lock busy"; return 1; }
  if [[ -f "$dest/giac.wasm" && "$(engine_stamp "$dest")" == "$key" ]]; then  # built by another run while this one waited
    [[ $took -eq 0 ]] || host_cpu_drop
    return 0
  fi
  tmp="$root/.tmp-$key.$$"; rm -rf "$tmp"; mkdir -p "$tmp"
  own_sh 'GIAC_BUILD_OUT="$1" GIAC_BUILD_DIR="$2" exec timeout -k 60 3600 "$3"' "$tmp" "$root/.build-$key" "$src/engine/giac/build-wasm.sh" > "$log" 2>&1 < /dev/null || rc=1
  if [[ $rc -eq 0 && -f "$tmp/gsl/giac.wasm" ]]; then
    echo "$key" > "$tmp/gsl/.engine-key"
    rm -rf "$dest"; mv "$tmp/gsl" "$dest"
  else rc=1; fi
  rm -rf "$tmp" "$root/.build-$key"
  [[ $took -eq 0 ]] || host_cpu_drop
  [[ $rc -eq 0 ]] || { engine_why="build-wasm.sh failed: $(tail -n 2 "$log" | tr '\n' ' ' | cut -c1-160)"; return 1; }
}
# engine_ensure <worktree holding the sources> <key> <out root> <log>: <root>/key-<key> exists with its stamp (A47a: the pipeline's
# GIAC_OUT is always such an immutable directory, never gsl). A gsl stamped with the key is copied (a gsl swapped during the copy is
# noticed by its stamp and the copy dropped); otherwise engine_build builds it (failure text in engine_why; main shell only).
engine_ensure() {
  local src="$1" key="$2" root="$3" log="$4" dest tmp
  dest="$root/key-$key"
  if [[ -f "$dest/giac.wasm" && "$(engine_stamp "$dest")" == "$key" ]]; then return 0; fi
  if [[ -f "$root/gsl/giac.wasm" && "$(engine_stamp "$root/gsl")" == "$key" ]]; then
    tmp="$root/.copy-$key.$$"; rm -rf "$tmp"
    if cp -a "$root/gsl" "$tmp" 2>/dev/null && [[ "$(engine_stamp "$tmp")" == "$key" && "$(engine_stamp "$root/gsl")" == "$key" ]]; then
      if [[ -f "$dest/giac.wasm" && "$(engine_stamp "$dest")" == "$key" ]] || mv -T "$tmp" "$dest" 2>/dev/null; then rm -rf "$tmp"; return 0; fi
    fi
    rm -rf "$tmp"
  fi
  engine_build "$src" "$key" "$root" "$log"
}
# engine_promote <out root> <key>: <root>/gsl (a copy for people and tools outside the pipeline) becomes the build of <key>; the
# old one stays as gsl.prev. Under a flock on <root>/.promote.lock, so two runs never promote at once; a gsl already at <key> is kept.
engine_promote() {
  local root="$1" key="$2"
  (
    flock -w 600 9 || exit 1
    [[ "$(engine_stamp "$root/gsl")" != "$key" || ! -f "$root/gsl/giac.wasm" ]] || exit 0
    rm -rf "$root/gsl.new" && cp -a "$root/key-$key" "$root/gsl.new" || exit 1
    rm -rf "$root/gsl.prev"
    if [[ ! -e "$root/gsl" ]]; then mv -T "$root/gsl.new" "$root/gsl"; exit; fi
    # one atomic exchange (coreutils >= 9.5): $root/gsl never goes missing for a concurrent user of the shared engine
    if mv --exchange "$root/gsl.new" "$root/gsl" 2>/dev/null; then mv -T "$root/gsl.new" "$root/gsl.prev"
    else mv -T "$root/gsl" "$root/gsl.prev" && mv -T "$root/gsl.new" "$root/gsl"; fi
  ) 9>"$root/.promote.lock"
}

# ---- A47a: jobs apart ----
# take_number <tasks dir> [<wanted pass number>]: the next job number from <tasks>/counter, read and written in one flock hold
# (<tasks>/counter.lock), so two jobs started at once never share a number. With a wanted pass number it also takes a pass
# number from <tasks>/pass-counter in the same hold: the wanted one when it is free (above the last taken and no .tasks/pass-<n>),
# else the next free one. Prints "<job>" or "<job> <pass>".
take_number() {
  local tasks="$1" want="${2:-}" fd c n p last
  mkdir -p "$tasks"
  exec {fd}>>"$tasks/counter.lock"
  if ! flock -w 120 "$fd"; then exec {fd}>&-; return 1; fi
  c="$(cat "$tasks/counter" 2>/dev/null || true)"; [[ "$c" =~ ^[0-9]+$ ]] || c=0
  n=$((c + 1)); echo "$n" > "$tasks/counter"
  if [[ -n "$want" ]]; then
    last="$(cat "$tasks/pass-counter" 2>/dev/null || true)"; [[ "$last" =~ ^[0-9]+$ ]] || last=0
    p="$want"; (( p > last )) || p=$((last + 1))
    while [[ -e "$tasks/pass-$p" ]]; do p=$((p + 1)); done
    mkdir -p "$tasks/pass-$p"; echo "$p" > "$tasks/pass-counter"
    echo "$n $p"
  else echo "$n"; fi
  exec {fd}>&-
}
# peek_number <tasks dir>: the number the next job would take (dry runs take none).
peek_number() {
  local c; c="$(cat "$1/counter" 2>/dev/null || true)"; [[ "$c" =~ ^[0-9]+$ ]] || c=0; echo $((c + 1))
}
# job_port <job number>: every kind's dev-server port (runs, passes, censuses, device steps, reports): 5200 + n % 100.
job_port() { echo $((5200 + $1 % 100)); }
# lock_wait <resource> <owner> <log prefix> <wait s> [quiet]: a devlock lock, waiting up to <wait s>; logs (with the caller's log
# function, when it has one) "waiting for <resource> (<holder>)" once, and the wait's length when it ends. With quiet it logs nothing
# (the caller logs one line, A86), as with lock_quiet=1 (a retry of a wait already logged, A311). Either way it sets lock_was_busy (1 when the first try found the lock held) and lock_waited (s).
# A301: every busy wait is added to lock_waits_total, and the work cap's alarm (pipeline-lockwaits.sh; no-ops here) stops while it waits.
lock_was_busy=0; lock_waited=0; lock_waits_total=0; lock_quiet=0; work_cap_pause() { :; }; work_cap_resume() { :; }; own_leftover_drop() { :; }
lock_wait() {
  local res="$1" owner="$2" pre="$3" wait="$4" t0=$SECONDS holder locks
  lock_was_busy=0; lock_waited=0
  tools/devlock.sh acquire "$res" "$owner" 0 >/dev/null 2>&1 && return 0
  own_leftover_drop "$res" "$pre" && tools/devlock.sh acquire "$res" "$owner" 0 >/dev/null 2>&1 && return 0  # A311: never a wait for our own pid
  lock_was_busy=1; work_cap_pause
  local say=_lib_log; [[ "${5:-}" != quiet && $lock_quiet -eq 0 ]] || say=:
  locks="${coord:-${N62_COORD:-$(cd "$(git rev-parse --git-common-dir)/.." && pwd)/.coord}}/locks"
  holder="$(cat "$locks/$res/owner" 2>/dev/null || echo '?')"
  $say "$pre waiting for $res ($holder)"
  # The wait runs in a session of its own and is waited for as a background job (A54f1): bash runs a trapped TERM, HUP or INT only
  # after a foreground command returns, so a foreground wait of up to 7200 s held the signal back until night.sh's KILL; `wait <pid>`
  # returns at once, the trap runs owned_kill (which ends the waiter before any lock is dropped) and the job exits.
  local pid rc=0
  setsid tools/devlock.sh acquire "$res" "$owner" "$wait" >/dev/null 2>&1 </dev/null &
  pid=$!
  owned_sessions+=("$pid")
  # A58: a wait that passes N62_LOCK_NOTE seconds (600) logs one line with the holder and how long it has held the lock
  local noted=0 since hs
  while kill -0 "$pid" 2>/dev/null; do
    if [[ $noted -eq 0 ]] && (( SECONDS - t0 >= ${N62_LOCK_NOTE:-600} )); then
      noted=1; holder="$(cat "$locks/$res/owner" 2>/dev/null || echo '?')"
      since="$(date -d "$(cat "$locks/$res/since" 2>/dev/null)" +%s 2>/dev/null || true)"
      hs="?"; [[ -z "$since" ]] || hs=$(( $(date +%s) - since ))
      $say "$pre $res held by $holder for $hs s; waited $((SECONDS - t0)) s so far"
    fi
    sleep 2 & wait $! || true
  done
  wait "$pid" || rc=$?
  session_kill "$pid" || true
  owned_forget "$pid"
  lock_waited=$((SECONDS - t0)); lock_waits_total=$((lock_waits_total + lock_waited)); work_cap_resume
  if [[ $rc -eq 0 ]]; then
    $say "$pre $res taken after a wait of $lock_waited s"; return 0
  fi
  $say "$pre $res still busy after a wait of $lock_waited s"; return 1
}
# host_cpu_acquire <owner> <log prefix>: the host-cpu lock, waiting up to 7200 s (N62_CPU_WAIT).
host_cpu_acquire() { lock_wait host-cpu "$1" "$2" "${N62_CPU_WAIT:-7200}"; }
# integ_acquire <owner> <log prefix>: the integ lock (the merge queue, A47b), waiting up to 7200 s (N62_INTEG_WAIT).
# Lock order: integ, then nodemods, then host-cpu; whoever holds a later one never waits for an earlier one.
integ_acquire() { lock_wait integ "$1" "$2" "${N62_INTEG_WAIT:-7200}"; }
# nodemods_acquire <owner> <log prefix>: the nodemods lock (the phase-1 worktree's app/node_modules: a copy out of it, an npm ci in
# it; A47bf1), waiting up to 7200 s (N62_NODEMODS_WAIT). Lock order: integ, then nodemods, then host-cpu.
nodemods_acquire() { lock_wait nodemods "$1" "$2" "${N62_NODEMODS_WAIT:-7200}"; }
# nodemods_take <owner> <log prefix> / nodemods_drop: the job's nodemods lock, held only around a copy or an npm ci (A47bf1).
nodemods_held=0; nodemods_owner=""
nodemods_take() {
  [[ $nodemods_held -eq 0 ]] || return 0
  nodemods_acquire "$1" "$2" || return 1
  nodemods_held=1; nodemods_owner="$1"
}
nodemods_drop() {
  [[ $nodemods_held -eq 1 ]] || return 0
  tools/devlock.sh release nodemods "$nodemods_owner" >/dev/null 2>&1 || true; nodemods_held=0
}
# host_cpu_take <owner> <log prefix> / host_cpu_drop: the job's host-cpu lock, tracked like nodemods so the EXIT trap drops it (A54).
# Lock order: integ, then nodemods, then host-cpu.
host_cpu_held=0; host_cpu_owner=""
host_cpu_take() {
  [[ $host_cpu_held -eq 0 ]] || return 0
  host_cpu_acquire "$1" "$2" || return 1
  host_cpu_held=1; host_cpu_owner="$1"
}
host_cpu_drop() {
  [[ $host_cpu_held -eq 1 ]] || return 0
  tools/devlock.sh release host-cpu "$host_cpu_owner" >/dev/null 2>&1 || true; host_cpu_held=0
}

# ---- A54: the pipeline owns its children ----
# GNU timeout moves itself into a process group of its own, so a signal to the pipeline (night.sh's timeout, a kill) never reached the
# checks, the agents or the device build, and the EXIT traps freed integ, nodemods and host-cpu under them. Every heavy child now runs
# in a session of its own (setsid) that the pipeline registers; the TERM, HUP and INT traps and every EXIT trap call owned_kill first,
# which kills the whole session (timeout's group included) and waits until it is empty, and only then do the traps drop the locks.
# own_sh and owned_kill work in the main shell only: in $( ) or a pipe the registry and the traps are lost.
owned_sessions=()
# pid_running <pid>: succeeds while the process runs (a zombie, not yet reaped by wait, does not; kill -0 would say it does).
pid_running() { local st; st="$(ps -o stat= -p "$1" 2>/dev/null || true)"; [[ -n "$st" && "$st" != Z* ]]; }
# own_tick_on / own_tick <pid> (A276): own_sh, with own_tick_on=1, calls own_tick <the session's pid> once a second while the child runs;
# pipeline.sh defines it (the audit's verdict: a FIX ends the running long check). Unset or 0: own_sh just waits.
own_tick_on=0
# session_alive <sid>: succeeds while a process of the session is not a zombie.
session_alive() { ps -o stat= --sid "$1" 2>/dev/null | grep -qv '^Z'; }
# session_kill <sid>: TERM to the whole session, KILL after N62_KILL_GRACE seconds (20), then waits (at most 10 s more) until it is empty.
session_kill() {
  local sid="$1" i grace="${N62_KILL_GRACE:-20}"
  session_alive "$sid" || return 0
  pkill -TERM -s "$sid" 2>/dev/null || true
  for ((i = 0; i < grace * 5; i++)); do session_alive "$sid" || return 0; sleep 0.2; done
  pkill -KILL -s "$sid" 2>/dev/null || true
  for ((i = 0; i < 50; i++)); do session_alive "$sid" || return 0; sleep 0.2; done
  return 1
}
# A316 (F583): a child that starts its own session (Playwright's webServer starts vite detached) is not in the stage's session, so a
# session kill misses it and it outlives the stage, holding the job's port. Every own_sh and own_bg session therefore carries
# N62_OWN_TAG=own.<pipeline pid>.<n> in its environment, which its descendants inherit whatever session they make; after the stage
# (and on every kill path) whatever still carries the tag is stopped: TERM, KILL after N62_TAG_GRACE seconds (10).
declare -A owned_tag=()
own_seq=0
# tagged_pids <tag>: the pids whose environment holds N62_OWN_TAG=<tag>, one a line.
tagged_pids() {
  grep -laz -x -F "N62_OWN_TAG=$1" /proc/[0-9]*/environ 2>/dev/null | sed -n 's|^/proc/\([0-9]*\)/environ$|\1|p' || true
}
# tag_kill <tag>: stops what still carries the tag and says so in the run log (when there is one).
tag_kill() {
  local tag="$1" pids p i alive grace="${N62_TAG_GRACE:-10}"
  pids="$(tagged_pids "$tag")"; [[ -n "$pids" ]] || return 0
  for p in $pids; do kill -TERM "$p" 2>/dev/null || true; done
  for ((i = 0; i < grace * 5; i++)); do
    alive=0; for p in $pids; do ! pid_running "$p" || alive=1; done
    [[ $alive -eq 1 ]] || break; sleep 0.2
  done
  for p in $pids; do ! pid_running "$p" || kill -KILL "$p" 2>/dev/null || true; done
  if declare -F runlog >/dev/null; then runlog "stage $tag left running, stopped: $(tr '\n' ' ' <<<"$pids")"; fi
  return 0
}
# dev_port_clear <port>: a listener on a job's dev-server port before a stage (a leftover of a run that was killed before this fix, or of a
# job number 100 apart). A vite whose working directory is under <main>/.claude/worktrees/ (N62_WT_ROOT) is stopped, TERM then KILL after
# N62_PORT_GRACE seconds (10), and the line `stale dev server on <port> (pid <p>, not ours): stopped` is printed; anything else is
# refused with a line naming it and left alone (return 1), as is a vite of another live run (its tag names a pid that lives).
dev_port_clear() {
  local port="$1" root p cmd cwd tp i grace="${N62_PORT_GRACE:-10}" rc=0 vite_re='(^|[ /])vite(\.m?js)?( |$)'
  root="${N62_WT_ROOT:-${main:-$(cd "$(git rev-parse --git-common-dir)/.." && pwd)}/.claude/worktrees}"
  for p in $(ss -ltnpH "sport = :$port" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true); do
    cmd="$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)"; cwd="$(readlink "/proc/$p/cwd" 2>/dev/null || true)"
    if [[ ! "$cmd" =~ $vite_re || -z "$cwd" || "$cwd/" != "$root"/* ]]; then
      echo "port $port is held by pid $p ($(cut -c1-120 <<<"$cmd")), not a vite under $root/: refusing to stop it"; rc=1; continue
    fi
    tp="$(tr '\0' '\n' < "/proc/$p/environ" 2>/dev/null | sed -n 's/^N62_OWN_TAG=own\.\([0-9][0-9]*\)\..*/\1/p' | head -n 1)"
    if [[ -n "$tp" && "$tp" != "$$" ]] && kill -0 "$tp" 2>/dev/null; then
      echo "port $port is held by the vite pid $p ($(cut -c1-120 <<<"$cmd")), which belongs to the live run $tp: refusing to stop it"; rc=1; continue
    fi
    kill -TERM "$p" 2>/dev/null || true
    for ((i = 0; i < grace * 5; i++)); do pid_running "$p" || break; sleep 0.2; done
    ! pid_running "$p" || kill -KILL "$p" 2>/dev/null || true
    echo "stale dev server on $port (pid $p, not ours): stopped"
  done
  return $rc
}
# stage_ports_clear <log> <ports...>: dev_port_clear for each port before a stage; its lines go to the stage's log (and the run log) and a
# refusal fails the stage. The log is written fresh: the stage appends to it.
stage_ports_clear() {
  local log="$1" port msg rc=0; shift; : > "$log"
  for port in "$@"; do
    msg="$(dev_port_clear "$port")" || rc=1
    [[ -z "$msg" ]] || { echo "$msg" >> "$log"; if declare -F runlog >/dev/null; then runlog "$msg"; fi; }
  done
  return $rc
}
# owned_kill: ends every registered session and reaps its leader; the caller's locks are dropped after it.
owned_kill() {
  local s
  for s in "${owned_sessions[@]}"; do
    if session_kill "$s"; then wait "$s" 2>/dev/null || true; fi
    [[ -z "${owned_tag[$s]:-}" ]] || { tag_kill "${owned_tag[$s]}"; unset "owned_tag[$s]"; }
  done
  owned_sessions=()
}
# owned_forget <sid>: takes one session out of the registry.
owned_forget() {
  local s keep=()
  for s in "${owned_sessions[@]}"; do [[ "$s" == "$1" ]] || keep+=("$s"); done
  owned_sessions=("${keep[@]}")
}
# own_traps: a signal ends the child sessions first, then the job (its EXIT trap drops the locks).
own_traps() {
  trap 'owned_kill; exit 143' TERM
  trap 'owned_kill; exit 129' HUP
  trap 'owned_kill; exit 130' INT
}
# own_sh <script> [args...]: runs `bash -c <script> _ args...` in a session of its own and waits for it; stdin, stdout and stderr are the
# caller's (redirect the call). Returns its exit code. What the script left running afterwards is killed.
own_sh() {
  local pid rc=0 s keep=() tag
  own_seq=$((own_seq + 1)); tag="own.$$.$own_seq"
  N62_OWN_TAG="$tag" setsid bash -c "$1" _ "${@:2}" <&0 &
  pid=$!
  owned_sessions+=("$pid"); owned_tag[$pid]="$tag"
  if [[ "${own_tick_on:-0}" -eq 1 ]]; then  # A276: a long check: once a second own_tick may end the session (it returns 0 when it did)
    while pid_running "$pid"; do own_tick "$pid" && break; sleep 1 & wait $! || true; done
  fi
  wait "$pid" || rc=$?
  session_kill "$pid" || true
  tag_kill "$tag"; unset "owned_tag[$pid]"  # A316: a child that made its own session (vite under Playwright)
  for s in "${owned_sessions[@]}"; do [[ "$s" == "$pid" ]] || keep+=("$s"); done
  owned_sessions=("${keep[@]}")
  return $rc
}
# own_bg <script> [args...] (A84): own_sh without the wait: the session starts in the background, registered (owned_kill ends it), its
# pid in own_bg_pid. own_wait <pid> waits for it, ends what it left running and returns its exit code. Main shell only, as own_sh.
own_bg_pid=""
own_bg() {
  local tag
  own_seq=$((own_seq + 1)); tag="own.$$.$own_seq"
  N62_OWN_TAG="$tag" setsid bash -c "$1" _ "${@:2}" <&0 &
  own_bg_pid=$!
  owned_sessions+=("$own_bg_pid"); owned_tag[$own_bg_pid]="$tag"
}
own_wait() {
  local rc=0
  wait "$1" || rc=$?
  session_kill "$1" || true
  [[ -z "${owned_tag[$1]:-}" ]] || { tag_kill "${owned_tag[$1]}"; unset "owned_tag[$1]"; }
  owned_forget "$1"
  return $rc
}

# nm_selflink_drop <worktree>: A265: a symlink <worktree>/app/node_modules/node_modules is unlinked and logged (run log, when there is
# one), before every copy of that tree: it came from outside the pipeline, pointed back at node_modules itself, and every hard-link copy
# carried it; Node then loaded a second @playwright/test from the phase-1 worktree and every e2e spec failed. A real directory of that
# name, in a package or at the top, is left alone. Never fails.
nm_selflink_drop() {
  local l="$1/app/node_modules/node_modules" to
  [[ -L "$l" ]] || return 0
  to="$(readlink "$l" 2>/dev/null || true)"
  if rm -f "$l" && declare -F runlog >/dev/null; then runlog "unlinked the self-link $l -> $to before copying node_modules"; fi
  return 0
}

# device_tree <phase-1 worktree> <sha> <dir> (A56): the device runner's own tree, so nothing it reads moves under it: the files
# tracked at <sha> (git archive) and a hard-link copy of the worktree's app/node_modules; nodemods must be held (the copy reads
# the phase-1 worktree's node_modules, as a worker start does). Prints "<size of the files> in <s> s"; 1 on a failure.
device_tree() {
  local src="$1" sha="$2" d="$3" t0=$SECONDS
  [[ $nodemods_held -eq 1 ]] || { echo "device_tree without the nodemods lock" >&2; return 1; }
  [[ -d "$src/app/node_modules" ]] || { echo "no node_modules in $src/app" >&2; return 1; }
  rm -rf "$d" && mkdir -p "$d" || return 1
  git -C "$src" archive "$sha" | tar -x -C "$d" || return 1
  nm_selflink_drop "$src"
  mkdir -p "$d/app" && cp -al "$src/app/node_modules" "$d/app/node_modules" || return 1
  echo "$(du -sh --exclude=node_modules "$d" | cut -f1) in $((SECONDS - t0)) s"
}
# quiet_wait (A51): before a timing rerun, wait until the 1-minute load average is under half of nproc (a check every 15 s, at most
# 600 s), then return 0 whatever the load: a rerun under the same load that failed it proves nothing. It prints one line per
# event (the caller sends them to the run log). Test hooks: N62_LOADAVG_FILE (read instead of /proc/loadavg), N62_NPROC,
# N62_QUIET_EVERY, N62_QUIET_MAX.
quiet_wait() {
  local f="${N62_LOADAVG_FILE:-/proc/loadavg}" every="${N62_QUIET_EVERY:-15}" max="${N62_QUIET_MAX:-600}"
  local cpus="${N62_NPROC:-$(nproc)}" t0=$SECONDS load="" first=1
  while :; do
    load="$(cut -d' ' -f1 "$f" 2>/dev/null || true)"
    [[ "$load" =~ ^[0-9]+([.][0-9]+)?$ ]] || { echo "quiet wait: no load average in $f: rerunning at once"; return 0; }
    if awk -v l="$load" -v n="$cpus" 'BEGIN { exit !(l < n / 2) }'; then
      if [[ $first -eq 1 ]]; then echo "quiet wait: load $load (under $((cpus / 2)) of $cpus cpus): rerunning"
      else echo "quiet wait: quiet after $((SECONDS - t0)) s (load $load)"; fi
      return 0
    fi
    if (( SECONDS - t0 >= max )); then echo "quiet wait: load $load still not under $((cpus / 2)) after $((SECONDS - t0)) s: rerunning anyway"; return 0; fi
    [[ $first -eq 0 ]] || echo "quiet wait: load $load (not under $((cpus / 2)) of $cpus cpus): waiting, a check every $every s for at most $max s"
    first=0; sleep "$every"
  done
}
# rerun_kind (A129) <check> <log>: prints why the failing check runs once more before a fix round, "timing" (every failing item is a
# wall-clock test, timing_only) or "flake" (e2e only: 1 to 5 failing tests whose specs the branch did not change, no shared test
# helper the failing specs import changed (A284), nothing interrupted, rerunnable in pipeline-logs.ts; `changed` is the branch's diff); 1 for neither.
rerun_kind() {
  if timing_only "$1" "$2"; then echo timing
  elif [[ "$1" == e2e ]] && changed | node "$wt/app/scripts/pipeline-logs.ts" rerunnable e2e "$2" "$wt"; then echo flake
  else return 1; fi
}
# flake_log (A129) <kind> <log>: after a rerun of kind "flake" that passed, one log line per test that failed first; the failing
# output stays in the log. Always returns 0.
flake_log() {
  [[ "$1" == flake ]] || return 0
  local l; while IFS= read -r l; do _lib_log "pipeline #$n $id: FLAKE $l"; done < <(node "$wt/app/scripts/pipeline-logs.ts" flakelines e2e "$2" | head -n 5)
  return 0
}
_lib_log() { if declare -F log >/dev/null; then log "$*"; fi; }
# A273: the family tests' nightly runs (pipeline.sh nightly <n>): <name>:<script in app/> [its options]; each runs as `node <script> --nightly [options]`, prints
# a last line `<TOOL> NIGHTLY: ...` with its runs (`N runs` or `N checked`), failures (`N failures` or `N failed`), the new ones (`N not in the
# known files` or `; N new` at the end) and `seed S`; G805: viewsweep (G799's checks; its runs are its comparisons) at count 300 (178.5 s on
# 2026-11-25, seed 20782; its default 600 ran past 600 s with 30 engine hangs and crashes, near the 1200 s limit); G800: unitsweep (round trips,
# σ against the GUM, one drawing; its runs are its checks) at its default 2000 cases (about 30 s on 2026-11-27); R953: entrysweep (random key
# sequences through the real keypad and line; its runs are its sequences) as many as fit in its own 600 s (app/test/entrysweep/README.md).
# The list is the order they run in. A291: entrysweep first (a night without it does not count for the beta bar, docs/entry-sweep.md), so a
# host-cpu wait that ends the step at a later tool does not cost the night.
NIGHTLY_TOOLS=(entrysweep:scripts/entrysweep.ts sweep:scripts/sweep.ts casback:scripts/casback.ts "viewsweep:scripts/viewsweep.ts --count 300" unitsweep:scripts/unitsweep.ts)
# nightly_counts <output file>: "<runs> <known> <new> <seed>" from the tool's last NIGHTLY line (known = failures - new), else fails.
nightly_counts() {
  local l runs failed new seed
  l="$(grep -E '^[A-Z]+ NIGHTLY: ' "$1" | tail -n1)" && [[ -n "$l" ]] || return 1
  runs="$(grep -oE '[0-9]+ (runs|checked)' <<<"$l" | head -n1 | cut -d' ' -f1 || true)"
  failed="$(grep -oE '[0-9]+ (failures|failed)' <<<"$l" | head -n1 | cut -d' ' -f1 || true)"
  new="$(grep -oE '[0-9]+ not in the known files|; [0-9]+ new$' <<<"$l" | head -n1 | grep -oE '[0-9]+' || true)"
  seed="$(grep -oE 'seed [0-9]+' <<<"$l" | head -n1 | cut -d' ' -f2 || true)"
  [[ -n "$runs" && -n "$failed" && -n "$new" && -n "$seed" ]] || return 1
  echo "$runs $((failed - new)) $new $seed"
}
# The shell tests (A47a): run by `pipeline.sh selftest` and by the check `shell`. N62_SELFTEST_TESTS (absolute paths) overrides.
SELFTESTS=(scripts/pipeline.test.sh scripts/pipeline-books.test.sh scripts/night.test.sh scripts/gc.test.sh tools/devlock.test.sh tools/manifest-backup.test.sh tools/release-gate.test.sh tools/release-guard.test.sh tools/uiwalk-device.test.sh)
# selftest_run <repo dir> <log>: runs each test (clean of the pipeline's own environment); prints "PASSED", or
# "FAILED (<test>: <first failing line>)" and fails.
selftest_run() {
  local dir="$1" log="$2" t rc line
  local -a tests
  if [[ -n "${N62_SELFTEST_TESTS:-}" ]]; then read -ra tests <<<"$N62_SELFTEST_TESTS"
  else tests=("${SELFTESTS[@]/#/$dir/}"); fi
  : > "$log"
  for t in "${tests[@]}"; do
    echo "== $t" >> "$log"; rc=0
    own_sh 'cd "$1" && shift && exec env -u N62_LOCK_PID -u N62_COORD -u GIAC_OUT -u PW_PORT -u N62_SELFTEST_TESTS timeout -k 30 1800 "$@"' "$dir" "$t" > "$log.one" 2>&1 < /dev/null || rc=$?
    cat "$log.one" >> "$log"
    if [[ $rc -ne 0 ]]; then
      line="$(grep -m1 -E '^FAIL' "$log.one" || tail -n 1 "$log.one")"; [[ $rc -ne 124 ]] || line="timed out after 1800 s"
      rm -f "$log.one"; echo "FAILED (${t##*/}: $(cut -c1-200 <<<"${line:-exit $rc}"))"; return 1
    fi
  done
  rm -f "$log.one"; echo PASSED
}
# limit_resume_commit <marker> <branch> (A258): prints the commit the marker names when it is a commit on <branch>; fails otherwise
# (no marker, an empty or garbled one, a commit the branch does not hold, no branch).
limit_resume_commit() {
  local c; [[ -f "$1" ]] || return 1
  c="$(head -n1 "$1" 2>/dev/null)"; [[ "$c" =~ ^[0-9a-f]{7,64}$ ]] || return 1
  git merge-base --is-ancestor "$c" "refs/heads/$2" 2>/dev/null || return 1
  echo "$c"
}
# ---- A55: guards that never fired ----
# package_shaped <id>: succeeds for a package's id (A46, G112, R15c1) and fails for a FIX id (G112f1, R82f2, A47bf1) or free text.
package_shaped() { [[ "$1" =~ ^[A-Z][0-9]+[a-z0-9]*$ && ! "$1" =~ f[0-9]+$ ]]; }
# package_link_strip <file> <its repo path> <package file's repo path> (A75): every Markdown link in <file> whose target (relative to the
# file's folder, an #anchor dropped) is the package file becomes its plain text: `[R156](packages/R156.md) x` → `R156 x`. Succeeds when
# it changed the file; prints the number of links it changed (A140).
# package_links_dead_strip <worktree> <file> <its repo path> (A140): the same for every link whose target is a docs/shifts/packages/*.md
# that does not exist in <worktree> (any id); links in fenced blocks and code spans stay, as docs-check reads none there.
package_link_strip() { _package_link_strip "$1" "$2" "$3" ""; }
package_links_dead_strip() { _package_link_strip "$2" "$3" "" "$1"; }
_package_link_strip() {
  perl -e '
    use strict; use warnings;
    my ($file, $path, $target, $root) = @ARGV;
    my $dead = $target eq "";
    sub norm { my @o; for (split m{/}, $_[0]) { next if $_ eq "" || $_ eq "."; if ($_ eq "..") { pop @o } else { push @o, $_ } } join "/", @o }
    (my $dir = $path) =~ s{[^/]*$}{};
    open my $in, "<", $file or exit 1; local $/; my $text = <$in>; close $in;
    my $n = 0;
    my $strip = sub {
      my $s = shift;
      $s =~ s{\[([^\]\n]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)}{
        my ($all, $t, $u) = ($&, $1, $2); (my $p = $u) =~ s/#.*$//; $p =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
        my $q = ($p ne "" && $u !~ m{^(https?:|mailto:|#)}) ? norm("$dir$p") : "";
        (($dead ? ($q =~ m{^docs/shifts/packages/[^/]+\.md$} && !-e "$root/$q") : ($q ne "" && $q eq norm($target))) ? do { $n++; $t } : $all)
      }ge;
      $s };
    if ($dead) { my @parts = split /(```[\s\S]*?```|`[^`\n]*`)/, $text, -1; for (my $i = 0; $i < @parts; $i += 2) { $parts[$i] = $strip->($parts[$i]) } $text = join "", @parts }
    else { $text = $strip->($text) }
    exit 1 unless $n;
    open my $out, ">", $file or exit 2; print $out $text; close $out; print "$n\n"; exit 0;' "$1" "$2" "$3" "$4"
}
# task_questioned <worker reply file>: succeeds when the reply says the worker has not done its package: an "Open question" line asks
# for the task again (resend, regenerate the bundle) or says the task itself is missing (run 312 asked for the bundle to be regenerated
# with the A46 block, and was merged), or the reply's done field says "not done" (A64). A remark about the task ("the spec block is
# wrong about the cap; I followed the code", "the package file is missing a test name") is not such a line, nor is a "Needs the user"
# question, a line after "Open questions: none" or a "Not done:" list (A64, vg-5).
TASK_SUBJECT='(my|the) (task( text| block)?|bundle|package( file)?|spec block)'
# a state that ends its clause: "is missing", "is missing (…)", "is missing from the bundle"; never "is missing a test name"
TASK_GONE='(missing|empty|absent|not (found|included|in the bundle))[[:space:]]*($|[.;,:!?()]|from |in (the|my) )'
TASK_QUESTION_RE="((re-?generate|re-?send|re-?build)[^.]*(the bundle|the task|the package file|the spec|[ -]block))|($TASK_SUBJECT (is|are|was|seems( to be)?|looks|appears( to be)?) $TASK_GONE)|($TASK_SUBJECT (lacks|has no) (the |an? )?([A-Z][0-9]+[a-z0-9]* )?(section|block|heading|package|task))|(no (package|task) (file|block|text)([.;,)]|$| in))|(cannot find (the |a )?(package|task)( file| block| text)?[[:space:]]*($|[.;,)]| in))"
# the done field "not done" ("Last commit abc, NOT done.", "Done or not done: not done"); never a "Not done:" heading or list, nor "Not done in full:" (words before the colon, A64f1)
TASK_NOT_DONE_RE='(^[[:space:]*_-]*|[,;:.][[:space:]*_]*)not done[[:space:]*_]*([^:*a-z[:space:]_]|$)'
# a list item that starts "Not done, …" and has a colon later ("Not done, same as phase-1: …", "- **Not done, step 2:** …") is a list, as "Not done:" is (A131)
TASK_NOT_DONE_LIST_RE='^[[:space:]*_-]*not done,[^:]*:'
# open_question_lines <reply file>: every line with "open question(s)" and the lines after it (a heading followed by bullets), up to the
# next blank line or a new field ("Note: …", "Last commit: …"); nothing for "Open questions: none" (A64), one per line.
open_question_lines() {
  awk 'tolower($0) ~ /open questions?/ { on = 1; if (tolower($0) ~ /open questions?[*_]*[[:space:]]*[:=-]?[[:space:]]*[*_]*[[:space:]]*(none|no(ne)?[.;,)]|nothing|n\/a)/) { on = 0; next } print; next }
       /^[[:space:]]*$/ { on = 0; next }
       on && /^[[:space:]*_]*[A-Z][A-Za-z ]{0,30}[*_]*:/ { on = 0; next }
       on { print }' "$1" 2>/dev/null
}
# task_question_line <reply file>: the first line that makes task_questioned succeed (for the RESULT line); fails when there is none.
task_question_line() {
  local l
  l="$(open_question_lines "$1" | grep -viE 'needs the user' | grep -m1 -iE "$TASK_QUESTION_RE")" \
    || l="$(grep -iE "$TASK_NOT_DONE_RE" "$1" 2>/dev/null | grep -m1 -viE "$TASK_NOT_DONE_LIST_RE")" || return 1
  printf '%s\n' "$l"
}
task_questioned() { task_question_line "$1" >/dev/null; }
# shell_selected: succeeds when a changed file (one per line, on stdin) is a pipeline script or a tool script (A47a).
shell_selected() { grep -qE '^(scripts/|tools/[^/]*\.sh$)'; }

# ---- A83: the cheap checks fail first ----
# preflight_lint <worktree>: the two mechanical audit FIXes, against phase-1: a new engine/giac/patches/NNNN-*.patch needs its row (the
# name in backticks) in engine/giac/patches/README.md; the branch needs a report commit (brief section 2: a body with a Done and a Tests
# line, a leading list mark allowed: `- **Done:** ...`). Prints one "lint: ..." line per finding; exit 1 when there is one.
preflight_lint() {
  local wt="$1" p bad=0 c
  while IFS= read -r p; do
    [[ -n "$p" ]] || continue
    grep -qF "\`$(basename "$p")\`" "$wt/engine/giac/patches/README.md" 2>/dev/null || { echo "lint: $p has no row in engine/giac/patches/README.md"; bad=1; }
  done < <(git -C "$wt" diff --name-only --diff-filter=A phase-1...HEAD -- 'engine/giac/patches/[0-9][0-9][0-9][0-9]-*.patch')
  local found=0
  for c in $(git -C "$wt" rev-list --no-merges phase-1..HEAD); do
    git -C "$wt" log -1 --format=%b "$c" | awk '/^[-#* ]*Done([^A-Za-z]|$)/{d=1} /^[-#* ]*Tests([^A-Za-z]|$)/{t=1} END{exit !(d && t)}' && { found=1; break; }
  done
  [[ $found -eq 1 ]] || { echo "lint: no report commit (brief section 2: end with a commit whose body is the report, with its Done: and Tests: lines)"; bad=1; }
  return $bad
}
# A275: the third mechanical audit FIX: "the diff does not touch docs/05" (six FIXes in two days). docs_step_lint <worktree> <bundle>: the
# files the task's Docs step names must be in the branch's diff against phase-1 (A287: no "at its budget" way out; a run's docs check warns on a full file).
# The step is the first task-section line that starts with an optional "N. " or "- " and **Docs:**, else the sentence after `Docs:` in the task text.
# `docs/NN` (a :line, 's or a section after it; with or without -<name>.md) is the one docs/NN-*.md, `docs/<path>.md` itself, a bare
# decisions.md docs/decisions.md; docs/backlog.md (a tick waits for the pass when the file is full) and a name that is no file are skipped.
# A314: a path in a clause (between ";" or a sentence end ". ") that holds the words "only if" or "unless" is optional and not asked of the branch;
# a plain "if" or "when" does not make it so, and a clause without those words is as strict as before.
# Prints one "lint: ..." line per missing file; exit 1 when there is one. Its own pre-flight check, `docsstep`: docs_size_only counts it as docs.
docs_step_text() {  # <bundle>: the Docs step's text (the task section only), or nothing
  local t l
  t="$(awk '/^## /{ on = ($0 == "## Task"); next } on' "$1" 2>/dev/null || true)"
  l="$(grep -m1 -E '^(- |[0-9]+\. )?\*\*Docs:\*\*' <<<"$t" || true)"
  [[ -n "$l" ]] || l="$(grep -m1 -oE 'Docs: .*' <<<"$t" | sed -E 's/\. [A-Z].*$//; s/\.$//' || true)"
  printf '%s\n' "$l"
}
docs_step_files() {  # <worktree> <bundle>: the docs files the step names, one path a line, sorted
  local wt="$1" t tok m clause
  t="$(docs_step_text "$2")"; [[ -n "$t" ]] || return 0
  ! grep -qiE '^(- |[0-9]+\. )?(\*\*)?Docs:(\*\*)? *none([^A-Za-z]|$)' <<<"$t" || return 0  # "none (docs/04 already says it)" names nothing to change
  {
    # A314: a clause (the text between ";" or a sentence end ". " and the next) holding the whole words "only if" or "unless" names optional
    # paths: they are left out; a plain "if" or "when" describes content and stays required, and a path named in another clause stays so
    while IFS= read -r clause; do
      ! grep -qE '(^|[^A-Za-z])([Oo]nly if|[Uu]nless)([^A-Za-z]|$)' <<<"$clause" || continue
      grep -oE 'docs/[A-Za-z0-9_./-]+' <<<"$clause" | sed -E 's/[.-]+$//' | while IFS= read -r tok; do
        if [[ "$tok" =~ ^docs/[0-9][0-9]$ ]]; then
          m=( "$wt/$tok"-*.md ); [[ ${#m[@]} -eq 1 && -f "${m[0]}" ]] && echo "${m[0]#"$wt"/}"
        elif [[ "$tok" == *.md && -f "$wt/$tok" ]]; then echo "$tok"; fi
      done
      ! grep -qE '(^|[^A-Za-z0-9_/.-])decisions\.md' <<<"$clause" || echo docs/decisions.md
    done < <(sed -E 's/;/\n/g; s/\. +/\n/g' <<<"$t")
  } | { grep -vxE 'docs/backlog\.md|docs/shifts/packages/.*' || true; } | sort -u
}
docs_step_lint() {  # <worktree> <bundle>
  local wt="$1" f bad=0 changed
  changed="$(git -C "$wt" diff --name-only phase-1...HEAD 2>/dev/null || true)"
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    grep -qxF "$f" <<<"$changed" && continue
    echo "lint: the Docs step names $f and the branch does not change it"; bad=1
  done < <(docs_step_files "$wt" "$2")
  return $bad
}
# first_failing_line <fail file>: the first line of the excerpt after the "## <check> failed" heading (grep's "N:" or "N-" taken off,
# the "--- tail ---" mark and blank lines skipped), cut to 120 characters, for the log line.
first_failing_line() {
  awk '!h { if (/^## /) h = 1; next } /^--- tail ---$/ || /^--$/ || /^[[:space:]]*$/ { next } { sub(/^[0-9]+[:-]/, ""); sub(/^[[:space:]]+/, ""); print; exit }' "$1" 2>/dev/null | cut -c1-120
}

# A130: what the log says about a failed check. fail_names <check> <check log> <names file> writes pipeline-logs.ts names (line 1 the log line's
# text, line 2 every failing test) there, or nothing for a check with no parsed items (docs, size, typecheck, redfirst; $wt is the run's worktree).
fail_names() { node "$wt/app/scripts/pipeline-logs.ts" names "$1" "$2" > "$3" 2>/dev/null || : > "$3"; }
# fail_line <fail file> [<names file>]: the heading, then ": " and the names file's first line, else the excerpt's first failing line (A83); a
# second line, indented four spaces as an Opus pass reply is, lists every failing test (log() writes both lines in one write).
fail_line() {
  local l; l="$(head -n 1 "${2:-/dev/null}" 2>/dev/null || true)"; [[ -n "$l" ]] || l="$(first_failing_line "$1")"
  echo "$(head -n 1 "$1")${l:+: $l}"
  l="$(sed -n 2p "${2:-/dev/null}" 2>/dev/null || true)"; [[ -z "$l" ]] || printf '    %s\n' "$l"
}
# names_block <names file>: the fix round's input starts with this: every failing test, and a blank line (nothing without a list).
names_block() { local l; l="$(sed -n 2p "$1" 2>/dev/null || true)"; [[ -z "$l" ]] || printf 'Failing tests (every one, once each): %s\n\n' "$l"; }

# A37: the tests that failed in some of <total> runs and passed in others. Reads item files (one "file<TAB>title" per failing item,
# one file per run) and prints "<failed runs>/<total><TAB><item>" for every item that failed in fewer than all runs.
flaky_items() {  # <total> <item file>...
  local total="$1"; shift
  local f; for f in "$@"; do sort -u "$f" 2>/dev/null; done | sort | uniq -c | awk -v t="$total" '$1 < t { c = $1; sub(/^ *[0-9]+ /, ""); print c "/" t "\t" $0 }'
}
# A37: succeeds while <dir>'s HEAD is still <sha> (the census runs on one unchanged commit).
head_is() {  # <dir> <sha>
  [[ "$(git -C "$1" rev-parse HEAD 2>/dev/null)" == "$2" ]]
}

# A25: the paths whose change plans the golden check: the engine, Find, the golden cases, and every script
# the golden gate or its engine stages run (golden.ts and golden/, golden-*.ts, invariants, calls-budget, behaviour-diff, the sweeps and their
# known/parts files), and the app modules outside those directories that the gate or a stage imports (A136: what a mark, a chip and a Copy are
# built from; A277: apps/function/compile.ts, which casback and viewsweep compile plots with); scripts/pipeline.test.sh walks the import closure
# of all of them (tools/golden-closure.mjs: golden.ts, the six stages and behaviour-diff.ts) and fails when one is missing here (A285: golden_closure_missing, which the golden check of pipeline.sh runs on every branch and fails the round on).
# A277: app/src/input/ and app/src/units/ are not listed whole: a file there plans golden only when it is in that closure (golden_selected
# runs the tool once per plan) or is a data file (.yaml, .json: GOLDEN_DATA_RE); a tool that fails plans golden for both folders.
# A277f1: what the gate starts as a child process or reads by a path (tools/giac-regress/, run by engine.ts; spec/keyboard.yaml and
# spec/unit-pad.yaml, read by the rpn and units stages; behaviour-diff's Worker) is listed too: golden-closure.mjs --children finds them.
GOLDEN_RE='^(engine/|app/src/engine/|app/src/(apps/(appRow|decimal|function/compile)|clipboard/(exact|paste|plaintext|rowSigma|strings|text|whyLine)|find/insertSymbol|entry/(ansForm|approx|macros|rpn|rpnCompose)|goldenRun|lazyOnce|i18n/(en|enEngine|enInfo|enNum|enParser|enUnc|enUnits|formulaWords|index|sumWords)|render/(home|groupText|sigmaForm|tidy|uncMute)|state/(displayMode|drawFront|fmtModes|guards|resultItem|results|sigmaDigits|sigmaLine))\.ts|tests/golden/|find/|tools/find-index/|tools/giac-regress/|spec/(keyboard|unit-pad)\.yaml|tools/probes/(giac-check\.mjs|giaccheck/|sweep/|casback/|findcensus/)|tests/engine/|app/scripts/(unit-case\.ts|pipeline-logs\.ts|golden\.ts|golden/.*\.ts|golden-[a-z-]+\.ts|invariants\.ts|calls-budget\.ts|behaviour-diff(-worker)?\.ts|sweep(-[a-z]+)?\.ts|seqsweep\.ts|casback\.ts|viewsweep(-[a-z]+)?\.ts|findcensus\.ts|unitsweep(-[a-z]+)?\.ts))'
GOLDEN_DIRS_RE='^app/src/(input|units)/'
GOLDEN_DATA_RE='\.(yaml|json)$'
golden_lib_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# golden_selected: succeeds when a changed file (one per line, on stdin) plans the golden check. GOLDEN_CLOSURE_LIST (the closure, one path
# a line) is used when set, else the tool runs here, on the tree the scripts are in: a new import needs an edit of a file already in that
# closure, which plans golden by itself, so phase-1's tree gives the answer for any branch.
golden_selected() {
  local files dirs closure f
  files="$(cat)"
  ! grep -qE "$GOLDEN_RE" <<<"$files" || return 0
  dirs="$(grep -E "$GOLDEN_DIRS_RE" <<<"$files" || true)"
  [[ -n "$dirs" ]] || return 1
  ! grep -qE "$GOLDEN_DATA_RE" <<<"$dirs" || return 0
  closure="${GOLDEN_CLOSURE_LIST:-}"
  if [[ -z "$closure" ]]; then
    closure="$(node "$golden_lib_dir/../tools/golden-closure.mjs")" || { echo "golden_selected: tools/golden-closure.mjs failed: golden planned for app/src/input/ and app/src/units/ whole" >&2; return 0; }
  fi
  while IFS= read -r f; do grep -qxF "$f" <<<"$closure" && return 0; done <<<"$dirs"
  return 1
}

# golden_closure_missing (A285): the files of the golden closure (tools/golden-closure.mjs, or GOLDEN_CLOSURE_LIST) that golden_selected does not
# select, one per line; nothing when GOLDEN_RE covers them all. The golden check of pipeline.sh fails a round on any (A136), pipeline.test.sh calls it
# too. A tool failure is printed on stderr and fails (exit 1); the golden check logs it and runs the gate.
golden_closure_missing() {
  local closure f
  closure="${GOLDEN_CLOSURE_LIST:-}"
  [[ -n "$closure" ]] || closure="$(node "$golden_lib_dir/../tools/golden-closure.mjs")" || { echo "golden_closure_missing: tools/golden-closure.mjs failed" >&2; return 1; }
  while IFS= read -r f; do
    printf '%s\n' "$f" | GOLDEN_CLOSURE_LIST="$closure" golden_selected || printf '%s\n' "$f"
  done <<<"$closure"
  return 0
}

# A280: the paths outside the engine and golden list whose change plans e2e or size, though no file under app/ changed. E2E_RE: app/, the
# layout files and the lists the e2e specs read (spec/, tests/core/, tests/tasks/, tests/fixtures/, the probes they run, tools/trust/, which the app
# imports at run time); BUILD_RE: what the app's build reads (size): app/, spec/, tests/golden/, tests/tasks/, tools/trust/, tools/third-party/,
# THIRD_PARTY.md, LICENSES/ and the Giac patch list (the About page). scripts/pipeline.test.sh greps the specs and the app for every such path and
# fails when one is missing here; docs/backlog.md is the one read left out (core.spec checks the `known:` ids against it, every package ticks it).
# A280f1: both hold find/ and tools/find-index/, the sources of the Find index (app/src/find/_gen/find-index.json: gitignored, so in no diff),
# which the app imports (find/finder.ts) and the build holds as an asset; the test's scan maps a generated file to its sources (gen_sources).
# R953: the entry sweep's spec reads its known rows (tests/golden/entrysweep-known.yaml) and the sweep's PRNG (tools/probes/sweep/gen.ts).
E2E_RE='^(app/|spec/|find/|tests/(core|tasks|fixtures)/|tests/golden/entrysweep-known\.yaml$|tools/(trust/|find-index/|probes/(library/|find-cost\.mjs$|unit-presses\.mjs$|sweep/gen\.ts$)))'
BUILD_RE='^(app/|spec/|find/|tests/(golden|tasks)/|tools/(trust|third-party|find-index)/|THIRD_PARTY\.md$|LICENSES/|engine/giac/patches/)'
# e2e_selected, build_selected: succeed when a changed file (one per line, on stdin) plans the e2e or the size check.
e2e_selected() { grep -qE "$E2E_RE"; }
build_selected() { grep -qE "$BUILD_RE"; }
# A279: what `npm run trust:check` reads (tools/trust/facts.mts, cli.mts): the golden files and oracle-counts.json (tests/golden/, the
# table and counts of tests/golden/README.md among them), the Giac patch list and the files and the tool itself
# (tools/trust/). A changed file of these plans the trust check, after docs and before typecheck; a golden row without
# `npm run trust:refresh` from app/ cost G804 a whole round on stale counts. README.md is no longer read (A304); its pattern stays:
# a needless check is harmless.
TRUST_RE='^(tests/golden/|README\.md$|engine/giac/patches/|tools/trust/)'
trust_selected() { grep -qE "$TRUST_RE"; }

# behaviour_selected: succeeds when a changed file (one per line, on stdin) is engine, input or units code (A18).
behaviour_selected() { grep -qE '^(engine/|app/src/engine/|app/src/input/|app/src/units/)'; }
# behaviour_section <integ> <wt> <outfile> [<phase-1 engine dir> <branch engine dir>]: A18, the "## Behaviour changes" section of the
# audit's input: G55's behaviour-diff.ts between the phase-1 worktree and the worker's, once per call, at most 20 minutes, never
# retried. A53: phase-1's tree runs <phase-1 engine dir>/giac.mjs and the branch's tree <branch engine dir>/giac.mjs (GIAC_MJS_A,
# GIAC_MJS_B), so a Giac patch's own effect shows; without them both run $GIAC_OUT's. A tool that exits non-zero (more than half
# the runs of a tree throw) gives "failed to run" with its last lines, never "none". N62_BEHAVIOUR_TOOL overrides the script.
behaviour_section() {
  local integ="$1" wt="$2" out="$3" ea="${4:-}" eb="${5:-}" tool="${N62_BEHAVIOUR_TOOL:-$1/app/scripts/behaviour-diff.ts}" body rc=0
  local -a engines=()
  [[ -z "$ea" ]] || engines+=("GIAC_MJS_A=$ea/giac.mjs")
  [[ -z "$eb" ]] || engines+=("GIAC_MJS_B=$eb/giac.mjs")
  own_sh 'cd "$1" && shift && exec env "$@"' "$wt/app" "${engines[@]}" timeout -k 30 "${N62_BEHAVIOUR_SECONDS:-1200}" node "$tool" "$integ" "$wt" > "$out.tmp" 2>&1 < /dev/null || rc=$?
  body="$(cat "$out.tmp")"; rm -f "$out.tmp"
  {
    echo "## Behaviour changes (behaviour-diff.ts: phase-1 against $(basename "$wt"))"
    if [[ $rc -eq 124 || $rc -eq 137 ]]; then echo "timed out after 20 min (judge the diff without it)"
    elif [[ $rc -ne 0 ]]; then echo "failed to run (exit $rc; judge the diff without it):"; tail -n 10 <<<"$body"
    else printf '%s\n' "$body"; fi
  } > "$out"
}

# The gate's engine stages, run after golden (A25; app/scripts/gate.ts).
ENGINE_STAGES=(sweep seqsweep casback viewsweep findcensus unitsweep)
# stage_findings <log>: prints the lines naming a NEW, NOW PASSING, CHANGED or GONE entry of a stage and succeeds when there are any.
# (R953: entrysweep's lines too, from its nightly run and its gate script)
stage_findings() { grep -E '^ {2}(sweep|seq|casback|viewsweep|findcensus|unitsweep|entrysweep) (NEW|NOW PASSING|CHANGED|GONE)' "$1"; }

# ---- A47c: night lanes ----
# NIGHT_LANES (A286): the night's lanes, one letter each, in one place: night.sh's checks, lane_tag, henri_input and after_ids read it
# (as a bracket class, [$NIGHT_LANES]); a lane is one night.sh --lane <letter> with its own table "### Lane <letter> queue".
NIGHT_LANES=ABC
# lanes_text [<word>] (A286): the lanes as words, "A, B or C" (with <word> "and": "A, B and C").
lanes_text() { local w="${1:-or}" s="" i n=${#NIGHT_LANES}; for ((i = 0; i < n; i++)); do s+="${s:+$([[ $i -eq $((n - 1)) ]] && echo " $w " || echo ", ")}${NIGHT_LANES:i:1}"; done; echo "$s"; }
# lane_tag: "[A] ", "[B] " or "[C] " when N62_LANE (exported by `night.sh --lane`) names a lane, else nothing; every log line of a lane
# starts with it after the time.
lane_tag() { if [[ "${N62_LANE:-}" =~ ^[$NIGHT_LANES]$ ]]; then printf '[%s] ' "$N62_LANE"; fi; }
# henri_input <log> <lane> [<n>]: henri's stdin in a lane: his lane's lines (its tagged lines with their indented continuation lines,
# untagged lines and headers) from its newest `Opus pass <k> reply:` line on, at least the last <n> (80) and at most the last 400
# (A260: a pass per six packages, which 80 lines do not hold), and every MERGED, NOT MERGED or SKIPPED line of the other lanes since
# the newest night header, in log order. With <lane> empty (a night without lanes) the untagged lines are his.
henri_input() {
  awk -v me="$2" -v keep="${3:-80}" -v most=400 -v tagged="^- [0-9][0-9]:[0-9][0-9] \\\\[[$NIGHT_LANES]\\\\] " \
    -v passre="^- [0-9][0-9]:[0-9][0-9] (\\\\[[$NIGHT_LANES]\\\\] )?Opus pass [0-9]+ reply:" '
    { line[NR] = $0
      if ($0 ~ /^## .* night/) { night = NR; cur = ""; lane[NR] = "" }
      else if ($0 ~ /^#/) { cur = ""; lane[NR] = "" }
      else if ($0 ~ tagged) { cur = substr($0, 10, 1); lane[NR] = cur }
      else if ($0 ~ /^- /) { cur = ""; lane[NR] = "" }
      else lane[NR] = cur
      if (lane[NR] == me && $0 ~ passre) pass = NR }
    END {
      if (pass) { c = 0; for (i = pass; i <= NR; i++) if (lane[i] == "" || lane[i] == me) c++; if (c > keep) keep = c < most ? c : most }
      k = 0; for (i = NR; i >= 1 && k < keep; i--) if (lane[i] == "" || lane[i] == me) { own[i] = 1; k++ }
      for (i = 1; i <= NR; i++)
        if (own[i] || (i > night && lane[i] != "" && lane[i] != me && line[i] ~ /^- / && line[i] ~ /MERGED|SKIPPED/)) print line[i]
    }' "$1"
}
# night_section <log>: the report writer's stdin: from the newest night header on (every lane's lines), never less than the last 400 lines.
night_section() {
  awk '/^## .* night/ { h = NR } { l[NR] = $0 } END { s = NR - 399; if (h && h < s) s = h; if (s < 1) s = 1; for (i = s; i <= NR; i++) print l[i] }' "$1"
}

# ---- A127: a row waits for its After ----
# after_ids <brief file> <package id>: the ids (one a line) in the After column of the package's row in a lane table of brief 0c
# (the tables under "### Lane <X> queue" for each lane of NIGHT_LANES, or "### The queue"); a row is the one whose What column starts with the id, bare or as
# a link `[ID](...)`. Plain words in the column ("the v0.1.0 tag") and "–" give none; an id with no row gives none.
after_ids() {
  awk -F'|' -v id="$2" -v tables="^### (Lane [$NIGHT_LANES] queue|The queue)" '
    /^###? / { lane = ($0 ~ tables); next }
    lane && NF >= 6 {
      w = $3; gsub(/^[ \t]+|[ \t]+$/, "", w)
      if (w ~ ("^\\[?" id "([]) ]|$)")) { a = $(NF - 1); while (match(a, /[AGRS][0-9]+[a-z0-9]*/)) { print substr(a, RSTART, RLENGTH); a = substr(a, RSTART + RLENGTH) } }
    }' "$1"
}
# id_merged [-x] <id> <git ref>: succeeds when the id counts as merged on the ref: a merge subject `: <id> (pipeline run` or `: <id>f<k> (pipeline run`,
# or a package-shaped id (no f<k> suffix) with no package file on the ref (merged before the subjects, or its file deleted by the books after its merge, A287). -x (A288): only a merge of the exact id (no suffix, no file rule), whose short hash it prints.
id_merged() {
  local p='' f='(f[0-9]+)?' s; [[ "$1" != -x ]] || { p='^[0-9a-f]+ Merge .*'; f=''; shift; }
  s="$(git log "$2" --format='%h %s' 2>/dev/null)"  # captured first: grep -q would SIGPIPE git log under pipefail (a long history)
  if s="$(grep -m1 -E "$p: $1$f \(pipeline run" <<<"$s")"; then [[ -z "$p" ]] || echo "${s%% *}"; return 0; fi
  [[ -z "$p" ]] && package_shaped "$1" && [[ "$(git cat-file -t "$2:docs/shifts/packages/$1.md" 2>/dev/null)" != blob ]]
}
# after_waits <brief file> <package id> <git ref>: prints the After ids of the package's row that are not merged (", " apart) and succeeds
# when there are any.
after_waits() {
  local a w=""
  while IFS= read -r a; do
    [[ -z "$a" ]] || id_merged "$a" "$3" || w+="${w:+, }$a"
  done < <(after_ids "$1" "$2")
  [[ -z "$w" ]] || { echo "$w"; return 0; }
  return 1
}

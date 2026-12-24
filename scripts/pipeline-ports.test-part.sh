#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A316 (F583): what a stage leaves running, and a stale dev server on the job's port (scripts/pipeline-ports.sh). Sourced by
# scripts/pipeline.test.sh after pipeline-rounds.test.sh, never run alone: it uses that file's fail, tmp, here and tport_free.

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

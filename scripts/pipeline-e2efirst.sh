#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-e2efirst.sh (A309), sourced by pipeline.sh: a fix round after an e2e red runs the spec files that failed first, after the
# cheap checks and before golden. While they still fail the round ends there; once they pass the checks go on and e2e runs in full at its place.
e2e_red=""  # the round of the latest e2e red (a red pre-step too); empty again once a full e2e passed
e2e_first=()
# e2e_first_files <round>: the failing spec files of that round's e2e log that still exist, one per line. Nothing when the log names none or
# more than 20, or when its count differs from Playwright's own (a rerun that failed too is appended to the log, so the count is read
# from the first run's copy, <log>.failed).
e2e_first_files() {
  local log="$run/check-$1-e2e.log" first files f
  [[ -f "$log" ]] || return 0
  first="$log"; [[ ! -f "$log.failed" ]] || first="$log.failed"
  [[ -z "$(node "$wt/app/scripts/pipeline-logs.ts" mismatch e2e "$first" 2>/dev/null || true)" ]] || return 0
  files="$(node "$wt/app/scripts/pipeline-logs.ts" files e2e "$log" 2>/dev/null | grep -v '^$' || true)"
  [[ -n "$files" && "$(wc -l <<<"$files")" -le 20 ]] || return 0
  while IFS= read -r f; do [[ ! -f "$wt/app/test/$f" ]] || echo "$f"; done <<<"$files"
}
# e2e_first_plan: sets e2e_first and, when it holds files, puts e2efirst into run_checks' list (its local) before the first long check.
e2e_first_plan() {
  e2e_first=()
  [[ -n "$e2e_red" && ",$list," == *,e2e,* ]] || return 0
  mapfile -t e2e_first < <(e2e_first_files "$e2e_red")
  [[ ${#e2e_first[@]} -gt 0 ]] || return 0
  runlog "check e2e: the specs that failed in round $e2e_red run first: ${e2e_first[*]}"
  local c out="" placed=0
  for c in ${list//,/ }; do
    if [[ $placed -eq 0 ]] && long_check "$c"; then out+="${out:+,}e2efirst"; placed=1; fi
    out+="${out:+,}$c"
  done
  list="$out"
}
# e2e_run <log> <pre: 0|1>: the full suite, or the files of e2e_first.
e2e_run() {
  stage_ports_clear "$1" "$PW_PORT" || return 1  # A316: a stale dev server on the job's port is stopped (a vite of a worktree) or refused
  if [[ $2 -eq 1 ]]; then own_sh 'cd "$1" && shift && FORCE_COLOR=0 timeout 1800 npx playwright test "$@"' "$wt/app" "${e2e_first[@]}" >> "$1" 2>&1 < /dev/null
  else own_sh 'cd "$1" && FORCE_COLOR=0 timeout 2700 npm run -s test:e2e' "$wt/app" >> "$1" 2>&1 < /dev/null; fi
}
# e2e_passed <round> <log> <pre: 0|1>: a passed pre-step leaves its log beside the full run's, which takes its name; a passed full run
# ends the pre-steps.
e2e_passed() {
  if [[ $3 -eq 0 ]]; then e2e_red=""; return 0; fi
  mv -f "$2" "${2%.log}.first.log"
  [[ ! -f "$2.failed" ]] || mv -f "$2.failed" "${2%.log}.first.log.failed"
}

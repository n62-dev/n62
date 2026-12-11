#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/night.sh: the night shift's driver (docs/shifts/brief.md section 0c). It keeps the laptop
# awake and loops: a fresh, tiny henri session (Read-only, Sonnet) reads section 0c and the log's
# tail and replies with the next command; this script runs it (scripts/pipeline.sh only), then asks
# again. No session lives longer than one decision, so no context grows and nothing compacts.
#
#   scripts/night.sh [--lane A|B|C] [--until HH:MM] [--max-steps N] [--limit-wait SECONDS] [--dry-run [--dry-step MIN]]
#                                                       (defaults: no lane, no --until, 40 steps, 900 s)
#   scripts/night.sh --stop A|B|C|all                   (the owner's stop: logs `STOPPED night.sh (lane A): by the owner`)
#
# Lanes (A47c, A286: three, NIGHT_LANES in pipeline-lib.sh): --lane A|B|C exports N62_LANE, so every log line of the lane (night.sh's
# and the pipeline's) starts with [A], [B] or [C] after its time; henri runs the table "### Lane X queue" and reads his lane's lines from
# its newest Opus pass reply on (80 to 400 lines) plus the other lanes' MERGED, NOT MERGED and SKIPPED lines since the newest night
# header (henri_input). Without --lane: one queue, "The queue", and the untagged lines read the same way. An Opus pass after every
# PASS_EVERY (6) finished packages of the lane (A260).
# The guard: one night.sh per lane, a pid file each (.coord/night-A.pid, night-B.pid, night-C.pid; night-all.pid without --lane),
# checked with kill -0 and the command line; a lane refuses to start while it or a night without lanes runs, a night without lanes
# while any runs (exit 3, logged); a stale pid file is replaced and logged. The first lane to start writes the night header; a lane
# started while any other lane runs writes none.
# --stop writes the STOPPED line and a stop file (.coord/night-<lane>.stop), read before each step: the lane ends after its running
# step and never kills a running pipeline.
# A301: each step runs under `timeout -k 60 N62_STEP_CAP` (36000 s, 10 h), a hang guard only: a package run ends itself past its work
# budget (pipeline.sh, N62_WORK_CAP, 6 h of work; its lock waits do not count), with a RESULT line. A step killed by the guard has none.
# The end (A17): from --until (the next HH:MM after the start, so 07:30 started at 23:00 is tomorrow's) or at step
# N - 2, whichever comes first, the night closes with two steps: henri is asked only for the last Opus pass (or
# NO PASS when no package finished since the last one), then night.sh runs `scripts/pipeline.sh report` and stops.
# In lanes, --until is per lane; the closing of lanes B and C runs their last pass and no report; lane A's report waits for the
# night.sh of each other lane that runs to end (each at most 5 h, N62_NIGHT_LANE_WAIT), so the writer reads every lane's lines.
# After every pass night.sh runs `scripts/pipeline.sh device <p>` with p from the pass's RESULT line (A47a may move it), then, in lane
# A or a night without lanes only (A286: three lanes would triple the sweeps), `scripts/pipeline.sh nightly <p>` (A273: the family
# tests' --nightly runs; the next pass reads their NIGHTLY lines); lanes B and C log that they leave it to lane A.
# A usage limit (a pipeline step at rc 75, or henri's claude call, also in the closing steps) waits and asks or runs the same step again,
# and costs no step (A121).
# Disk (A69): before each step (the closing ones too) it needs NIGHT_MIN_FREE_GB (default 5) free on the file system of the phase-1
# worktree; under it the lane logs `STOPPED night.sh (lane X): disk <n> GB free` and ends (exit 1), starting no step.
# --dry-run starts no henri and runs nothing: it prints each step's kind on a simulated clock (N62_NIGHT_NOW=HH:MM,
# default now, advanced --dry-step minutes per step, default 30), the two closing steps, and writes no log.
#
# Stops on SHIFT DONE, after the closing report, or when henri answers twice with something that is not a pipeline command. A usage
# limit never ends it (A262): it waits --limit-wait (900 s) and tries again, through a five-hour or a weekly limit; N62_NIGHT_LIMIT_MAX=N
# stops it after N waits in a row instead (henri's answer or a finished step resets the count). One command at a limit 4 times in a row
# although henri answered before each (a false or one-model limit) is logged SKIPPED and not run again (N62_NIGHT_STEP_LIMITS). Output: .coord/log.md (the state) and .tasks/night-<date>.log.
set -euo pipefail
orig_args=("$@")
max_steps=40; limit_wait=900; until_hm=""; dry=0; dry_step=30; lane=""; stop=""
usage() { echo "usage: scripts/night.sh [--lane A|B|C] [--until HH:MM] [--max-steps N] [--limit-wait S] [--dry-run [--dry-step MIN]] | --stop A|B|C|all" >&2; exit 2; }
while [[ $# -gt 0 ]]; do case "$1" in
  --max-steps) max_steps="$2"; shift 2;; --limit-wait) limit_wait="$2"; shift 2;; --until) until_hm="$2"; shift 2;;
  --lane) lane="${2:-}"; shift 2;; --stop) stop="${2:-}"; shift 2;;
  --dry-run) dry=1; shift;; --dry-step) dry_step="$2"; shift 2;; *) usage;; esac; done
self="$(readlink -f "$0")"
# shellcheck source=scripts/pipeline-lib.sh
source "$(dirname "$self")/pipeline-lib.sh"
source "$(dirname "$self")/pipeline-tokens.sh"
[[ -z "$lane" || "$lane" =~ ^[$NIGHT_LANES]$ ]] || { echo "night.sh: --lane takes $(lanes_text)" >&2; exit 2; }
[[ -z "$stop" || ( "$stop" =~ ^([$NIGHT_LANES]|all)$ && -z "$lane" && $dry -eq 0 ) ]] || { echo "night.sh: --stop takes $(sed 's/./&, /g; s/, $//' <<<"$NIGHT_LANES") or all, and no other option but --until/--max-steps" >&2; exit 2; }
[[ "$max_steps" =~ ^[0-9]+$ && "$max_steps" -ge 2 ]] || { echo "night.sh: --max-steps needs at least 2 (the closing steps)" >&2; exit 2; }
[[ -z "$until_hm" || "$until_hm" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || { echo "night.sh: --until takes HH:MM" >&2; exit 2; }
main="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"; cd "$main"
coord="${N62_COORD:-$main/.coord}"; tasks="$main/.tasks"
poll="${N62_NIGHT_POLL:-60}"

# A47c: the lane, its pid file, its stop file; A286: others, the other lanes (a list), and their words ("A and B", "[A] or [B]")
key="${lane:-all}"; others=(); lane_text="${lane:+ (lane $lane)}"
if [[ -n "$lane" ]]; then export N62_LANE="$lane"; for ((i = 0; i < ${#NIGHT_LANES}; i++)); do [[ "${NIGHT_LANES:i:1}" == "$lane" ]] || others+=("${NIGHT_LANES:i:1}"); done
else unset N62_LANE; fi
others_text="$(NIGHT_LANES="$(printf '%s' "${others[@]}")" lanes_text and)"
others_marks="$(NIGHT_LANES="$(printf '%s' "${others[@]}")" lanes_text or | sed -E 's/\b([A-Z])\b/[\1]/g')"
lane_is() { if (( ${#others[@]} == 1 )); then echo "lane $others_text"; else echo "lanes $others_text"; fi; }
tag="$(lane_tag)"; pidf="$coord/night-$key.pid"; stopf="$coord/night-$key.stop"
what() { if [[ "$1" == all ]]; then echo "a night without lanes"; else echo "lane $1"; fi; }
night_alive() {  # <A|B|C|all>: prints the pid of a running night.sh of that lane (kill -0 and its command line), else fails
  local p; p="$(cat "$coord/night-$1.pid" 2>/dev/null || true)"
  [[ "$p" =~ ^[0-9]+$ && "$p" != "$$" ]] && kill -0 "$p" 2>/dev/null && tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | grep -q 'night\.sh' && echo "$p"
}
logline() {  # <tag> <text>: one line in .coord/log.md
  mkdir -p "$coord"; [[ ! -s "$coord/log.md" || -z "$(tail -c1 "$coord/log.md")" ]] || echo >> "$coord/log.md"
  printf -- '- %s %s%s\n' "$(date +%H:%M)" "$1" "$2" >> "$coord/log.md"
}
if [[ -n "$stop" ]]; then  # the owner's stop: never kills a running pipeline; percy reads the STOPPED line as the lane's end
  if [[ "$stop" == all ]]; then line="STOPPED night.sh: by the owner"; logline "" "$line"
  else line="STOPPED night.sh (lane $stop): by the owner"; logline "[$stop] " "$line"; fi
  if p="$(night_alive "$stop")"; then : > "$coord/night-$stop.stop"; echo "night.sh: $line; $(what "$stop") (pid $p) ends after its running step"
  else echo "night.sh: $line; $(what "$stop") is not running (the line keeps it from being restarted)"; fi
  exit 0
fi
if [[ $dry -eq 0 ]] && ! why="$(need_jq)"; then  # A259: henri's replies and every step's are JSON; without jq a lane would read raw JSON as henri's line
  echo "night.sh: refused: $why" >&2; mkdir -p "$coord"; logline "$tag" "night.sh: refused: $why"; exit 2
fi
if [[ $dry -eq 0 && -z "${N62_NIGHT_INHIBITED:-}" ]] && command -v systemd-inhibit >/dev/null; then
  N62_NIGHT_INHIBITED=1 exec systemd-inhibit --what=sleep:idle:handle-lid-switch --why="N62 night shift" "$self" "${orig_args[@]}"
fi

# The clock: real, or simulated in a dry run.
if [[ $dry -eq 1 ]]; then fake="$(date -d "today ${N62_NIGHT_NOW:-$(date +%H:%M)}" +%s)"; fi
now() { if [[ $dry -eq 1 ]]; then echo "$fake"; else date +%s; fi; }
hm() { date -d "@$(now)" +%H:%M; }
deadline=""
if [[ -n "$until_hm" ]]; then
  deadline="$(date -d "@$(now)" +%F)"; deadline="$(date -d "$deadline $until_hm" +%s)"
  (( deadline > $(now) )) || deadline=$((deadline + 86400))  # the next HH:MM after the start
fi
until_text="${deadline:+, until $(date -d "@$deadline" '+%F %H:%M')}"

if [[ $dry -eq 1 ]]; then
  out=/dev/null
  log() { :; }
  say() { printf '%s %s\n' "$(hm)" "$*"; }
  say "DRY RUN: night.sh${lane:+ --lane $lane} (max $max_steps steps$until_text); starts no henri, runs nothing, writes no log"
  hdr="## $(date -d "@$(now)" +%F) night, $(hm)$lane_text"
  for o in "${others[@]}"; do if p="$(night_alive "$o")"; then hdr="none (lane $o runs, pid $p: its night header stands)"; break; fi; done
  say "header: $hdr"
else
  mkdir -p "$tasks" "$coord"
  # A47c: the guard, under a flock so two starts in the same second do not both pass
  exec {gfd}>>"$coord/night.lock"
  flock -w 60 "$gfd" || { echo "night.sh$lane_text: refused: $coord/night.lock is busy" >&2; exit 3; }
  if [[ -z "$lane" ]]; then rivals=(all $(sed 's/./& /g' <<<"$NIGHT_LANES")); else rivals=("$lane" all); fi
  for k in "${rivals[@]}"; do
    if p="$(night_alive "$k")"; then
      msg="night.sh$lane_text: refused: $(what "$k") runs (pid $p, $coord/night-$k.pid)"; logline "$tag" "$msg"; echo "$msg" >&2; exit 3
    fi
  done
  stale="$(cat "$pidf" 2>/dev/null || true)"; echo $$ > "$pidf"
  first=1; for o in "${others[@]}"; do if night_alive "$o" >/dev/null; then first=0; fi; done
  flock -u "$gfd"; exec {gfd}>&-
  henri_rec="$tasks/night-$key-$$.tokens"; rm -f "$henri_rec" "$henri_rec.n"   # A259: henri's calls (records of claude_unwrap, one line per call in .n)
  night_exit() {
    [[ "$(cat "$pidf" 2>/dev/null)" != "$$" ]] || rm -f "$pidf"
    henri_tokens_log || true
  }
  trap night_exit EXIT
  integ="$(git worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/phase-1$/{print w}')"
  [[ -n "$integ" ]] || { integ="$main/.claude/worktrees/phase-1"; git worktree add "$integ" phase-1 >/dev/null; }
  out="$tasks/night-$(date +%F)${lane:+-$lane}.log"
  log() { logline "$tag" "$*"; }
  say() { printf '%s %s\n' "$(date +%H:%M)" "$*" | tee -a "$out"; }
  # every start writes its own header, so a second start on the same date gets its own section (and report); a lane started
  # while any other lane runs writes none: the night is the first lane's
  [[ $first -eq 0 ]] || printf '\n## %s night, %s%s\n' "$(date +%F)" "$(date +%H:%M)" "$lane_text" >> "$coord/log.md"
  [[ -z "$stale" ]] || log "night.sh: stale pid file night-$key.pid (pid $stale, not running) replaced"
  [[ ! -f "$stopf" ]] || { rm -f "$stopf"; log "night.sh: an old stop file night-$key.stop removed at the start"; }
fi
log "night.sh started (${lane:+lane $lane, }max $max_steps steps$until_text)"
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0
limit_max="${N62_NIGHT_LIMIT_MAX:-0}"   # A262: 0 = never stop on usage limits (a wait costs no usage); N: stop after N waits in a row
henri_limit='(henri: usage limit)'
dry_rc=0; steps=0; limits=0; bad=0; closing=0; declare -A norsl=() waited_at=() steplim=(); merges=0; lim_skipped=0
step_cap="${N62_STEP_CAP:-36000}"; [[ "$step_cap" =~ ^[1-9][0-9]*$ ]] || step_cap=36000  # A301: 10 h, the hang guard of one step
step_limits="${N62_NIGHT_STEP_LIMITS:-4}"  # A262: one command's limits in a row, henri answering before each, before it is SKIPPED
PASS_EVERY=6  # A260 (owner, 2026-11-17, on Pro): an Opus pass after every six finished packages; henri_input keeps the lane since its last pass
henri_prompt='You are henri, the night coordinator. Read docs/shifts/brief.md section 0c (the rules, the queue table and the Opus pass) and the tail of .coord/log.md on stdin. Reply with exactly one line and nothing else: the next command to run, one of
  scripts/pipeline.sh <agent> "<ID>" --model <sonnet|opus> --audit-model auto   (the next queue step not done; skip steps the table or the log marks merged or skipped)
  scripts/pipeline.sh <agent> "<FIX prompt, verbatim>" --id <IDf1> --branch <branch> --model <m> --audit-model auto   (a FIX line of the last Opus pass, one per call, in order)
  scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches>" "<open questions or none>"   (after every '"$PASS_EVERY"' finished packages since the last pass, and at the end)
  scripts/pipeline.sh report                                                     (after the last pass, its device step and its FIX packages)
  SHIFT DONE                                                                     (after the report)
A step whose log line says MERGED, NOT MERGED or SKIPPED (the pipeline line, or the RESULT line night.sh writes) is finished; never repeat a finished step. A step whose log line says WAITS is not finished: take the next row whose After is met and come back to it once that After has merged. Follow the last Opus pass QUEUE line. Decide nothing else. In a FIX prompt use no backtick and no dollar sign (the command is refused with them).'
closing_prompt='You are henri, the night coordinator. The night is closing (night.sh --until or its step cap): only the last Opus pass is left, and night.sh runs the report after it. Read docs/shifts/brief.md section 0c (the Opus pass) and the tail of .coord/log.md on stdin. Reply with exactly one line and nothing else, one of
  scripts/pipeline.sh pass <n> "<IDs with merge commits or unmerged branches since the last Opus pass>" "<open questions or none>"   (n: the last pass number plus 1)
  NO PASS   (no package finished since the last Opus pass)
Start no queue step and no FIX package. Use no backtick and no dollar sign.'
if [[ -n "$lane" ]]; then  # A47c: henri's lane
  lane_prompt="In this night you run lane $lane: your table is \`### Lane $lane queue\` in section 0c (not \"The queue\" and not the tables of $(lane_is)). The log on stdin holds your lane's lines (marked [$lane] after the time), lines without a mark, and the finished steps of $(lane_is) since the night started (marked $others_marks), which an After of yours may name. Count the $PASS_EVERY finished packages for an Opus pass, and the IDs of a pass, in your lane only; never run a step of $(lane_is) or one of their FIX lines."
  if [[ "$lane" != A ]]; then lane_prompt+=" Lane $lane never runs the report: after your last pass, its device step and its FIX packages, answer SHIFT DONE (lane A's night.sh writes the report)."
  else lane_prompt+=" Before the report, night.sh waits for $(lane_is) to end."; fi
  henri_prompt+=$'\n'"$lane_prompt"
  closing_prompt="${closing_prompt/and night.sh runs the report after it/and $([[ "$lane" == A ]] && echo "night.sh runs the report after it" || echo "lane A's night.sh writes the report")}"$'\n'"$lane_prompt"
fi

henri_tokens_log() {  # A259: the lane's henri total, one line at the end: tokens in+cache, out, cost, calls (and the calls with no counts)
  [[ -s "${henri_rec:-}.n" ]] || return 0
  local t; t="$(LC_ALL=C awk -F'\t' -v calls="$(wc -l < "$henri_rec.n")" 'function k(x) { return int(x / 1000 + 0.5) }
    $2 == "unknown" { unk++; next } { m++; i += $3; o += $4; c += $5 }
    END { e = calls " calls" (unk ? ", " unk " unknown" : "")
      if (m == 0) printf "tokens: unknown (%s)", e; else printf "tokens %dk in, %dk out, $%.2f (%s)", k(i), k(o), c, e }' "$henri_rec" 2>/dev/null)"
  log "night.sh: henri $t"; rm -f "$henri_rec" "$henri_rec.n"
}
ask_henri() {  # <n> <prompt>: henri's one-line reply
  if [[ $dry -eq 1 ]]; then  # stand-in: N62_NIGHT_REPLIES names a file of replies, one per ask (a line "75: <cmd>" ends with exit 75)
    local f="${N62_NIGHT_REPLIES:-}"
    if [[ -n "$f" && -f "$f" ]]; then sed -n "${1}p" "$f"; else echo "(dry run: henri not asked)"; fi
    return
  fi
  # A121: claude's stdout and stderr are kept (stderr also goes to $out); at a non-zero exit with LIMIT_RE in them henri_limit is
  # printed, any other failure is "(henri failed)". This runs in a command substitution: the caller counts and waits (limit_hit).
  local r tmp rc=0
  tmp="$(mktemp)"; henri_stdin > "$tmp.in" 2>/dev/null || true
  (cd "$integ" && timeout -k 60 600 claude -p --agent henri --model sonnet --effort medium --permission-mode auto --output-format json --no-session-persistence --allowedTools Read,Grep --disallowedTools Bash,Edit,Write,Agent,NotebookEdit -n "henri-$1" "$2") < "$tmp.in" > "$tmp" 2> "$tmp.err" || rc=$?
  claude_unwrap "$tmp" henri "$henri_rec"; echo x >> "$henri_rec.n"   # A259: the plain reply in $tmp, the JSON beside it (removed below); the counts in the lane's records
  cat "$tmp.err" >> "$out"
  if [[ $rc -ne 0 ]]; then
    if grep -qiE "$LIMIT_RE" "$tmp" "$tmp.err"; then r="$henri_limit"; else r="(henri failed)"; fi
  else
    r="$(grep -vE '^\s*$' "$tmp" | tail -n 1 | sed 's/^[` ]*//; s/[` ]*$//' || true)"
  fi
  rm -f "$tmp" "$tmp.json" "$tmp.in" "$tmp.err"
  echo "$r"
}
henri_stdin() {  # A47c, A260: henri_input (pipeline-lib.sh): the lane's lines (no lane: the untagged ones) since its last pass, 80 to 400
  henri_input "$coord/log.md" "$lane"
}
unsafe() {  # <cmd>: true (unsafe) for a bare ; & | < > outside quotes, a backslash outside quotes, a line ending inside quotes, or a backtick or $ anywhere
  [[ "$1" != *[\`\$]* ]] || return 0
  local s="$1" i c st=u   # A89f1: a scanner reads the line as the shell does; st: u unquoted, d inside double quotes, s inside single quotes
  for (( i = 0; i < ${#s}; i++ )); do
    c="${s:i:1}"
    case "$st" in
      u) case "$c" in '"') st=d;; "'") st=s;; \\|\;|\&|\||\<|\>) return 0;; esac;;
      d) case "$c" in \\) i=$((i + 1));; '"') st=u;; esac;;   # a backslash and the next character are one unit; text in double quotes may hold ; & | < > (no expansion there)
      s) case "$c" in "'") st=u;; \;|\&|\||\<|\>) return 0;; esac;;   # a double quote is plain text here
    esac
  done
  [[ "$st" != u ]]
}
run_cmd() {  # <cmd>: run one pipeline line; returns its exit code (75: usage limit, after the wait)
  local cmd="$1" cmdout rc
  result_line=""
  if [[ $dry -eq 1 ]]; then
    say "run: $cmd"; [[ ! "$cmd" =~ ^scripts/pipeline\.sh\ pass\ ([0-9]+) ]] || result_line="RESULT pass ${BASH_REMATCH[1]}: DRY RUN"
    local r=$dry_rc; dry_rc=0; return "$r"
  fi
  set +e; cmdout="$(mktemp)"
  # A301: a hang guard only: a run ends itself past its work budget (pipeline.sh, N62_WORK_CAP: 6 h of work, its lock waits not counted)
  (cd "$integ" && eval "timeout -k 60 $step_cap $cmd") > "$cmdout" 2>&1; rc=$?
  set -e
  cat "$cmdout" >> "$out"
  say "rc=$rc: $(tail -n 1 "$cmdout")"
  result_line="$(grep '^RESULT ' "$cmdout" | tail -n 1 || true)"
  if [[ $rc -ne 75 && -z "$result_line" ]]; then
    # no RESULT line: the step counts as NOT MERGED; the same command twice is SKIPPED (brief 0c rule 8)
    norsl["$cmd"]=$(( ${norsl["$cmd"]:-0} + 1 ))
    if (( ${norsl["$cmd"]} >= 2 )); then log "RESULT -: SKIPPED ($cmd: no RESULT line twice); do not repeat it"
    else log "RESULT -: NOT MERGED ($cmd: no RESULT line, rc=$rc$([[ $rc -ne 124 && $rc -ne 137 ]] || echo "; the step cap of $step_cap s"))"; fi
  fi
  rm -f "$cmdout"
  step_waits "$cmd"  # A127: a row whose After is not merged
  lim_skipped=0
  if [[ $rc -eq 75 ]]; then
    steplim["$cmd"]=$(( ${steplim["$cmd"]:-0} + 1 ))
    if (( ${steplim["$cmd"]} >= step_limits )); then  # A262: henri answered each time, so the window was open: not a usage limit to wait out
      log "RESULT -: SKIPPED ($cmd: LIMIT ${steplim["$cmd"]} times in a row while henri answered); do not repeat it"
      steplim["$cmd"]=0; lim_skipped=1; return 1
    fi
    limit_hit
  else steplim["$cmd"]=0; limits=0; fi  # A121: the count is of limits in a row
  return $rc
}
step_waits() {  # <cmd> (A127): a WAITS result is no finish; the same command's second WAITS with no MERGED line since is SKIPPED, in any order of commands
  local mark
  if [[ "$result_line" == *": WAITS for "* ]]; then
    mark="$(grep -cE "^- [0-9:]+ (\\[[$NIGHT_LANES]\\] )?pipeline #[0-9]+ [^ ]+: MERGED " "$coord/log.md" 2>/dev/null || true)"; mark=$((merges + ${mark:-0}))
    if [[ "${waited_at[$1]:-}" == "$mark" ]]; then log "RESULT -: SKIPPED ($1: WAITS twice with no MERGED since); do not repeat it"
    else waited_at["$1"]=$mark; fi
  elif [[ "$result_line" =~ ^RESULT\ [^:]*:\ MERGED ]]; then merges=$((merges + 1)); fi
}
limit_hit() {  # A121: one more usage limit (a step at rc 75, or henri_limit): the count, the stop past limit_max, the wait
  limits=$((limits + 1))
  if (( limit_max > 0 && limits > limit_max )); then
    log "STOPPED night.sh$lane_text: usage limit $limit_max times"; say "STOPPED night.sh$lane_text: usage limit $limit_max times"; exit 1
  fi
  log "night.sh: usage limit, waiting $limit_wait s"; pause "$limit_wait"
}
disk_check() {  # A69: under NIGHT_MIN_FREE_GB (default 5) free on the worktree's file system the lane ends before asking henri
  [[ $dry -eq 0 ]] || return 0
  local min="${NIGHT_MIN_FREE_GB:-5}" kb; kb="$(df -Pk "$integ" 2>/dev/null | awk 'NR==2{print $4}')"
  [[ "$kb" =~ ^[0-9]+$ ]] || return 0
  if (( kb < min * 1048576 )); then
    log "STOPPED night.sh$lane_text: disk $((kb / 1048576)) GB free"; say "STOPPED night.sh$lane_text: disk $((kb / 1048576)) GB free (under $min GB)"; exit 1
  fi
}
tick() { steps=$((steps + 1)); [[ $dry -eq 0 ]] || fake=$((fake + dry_step * 60)); }
check_stop() {  # A47c: the owner's --stop, read before each step and in every wait
  [[ $dry -eq 0 && -f "$stopf" ]] || return 0
  rm -f "$stopf"; log "night.sh$lane_text: ended by the owner's stop after $steps steps"; say "stopped by the owner (--stop $key)"; exit 0
}
pause() { local end=$((SECONDS + $1)); while (( SECONDS < end )); do check_stop; sleep "$(( end - SECONDS < poll ? end - SECONDS : poll ))"; done; }
pass_device() {  # A41, A47c: the device step after a pass, numbered from the pass's RESULT line (A47a may give another number)
  local pn; pn="$(sed -nE 's/^RESULT pass ([0-9]+):.*/\1/p' <<<"$result_line")"
  if [[ -z "$pn" ]]; then log "night.sh: the pass gave no RESULT pass line (${result_line:-none}); no device step"; return 0; fi
  run_cmd "scripts/pipeline.sh device $pn" || true
  if [[ -z "$lane" || "$lane" == A ]]; then run_cmd "scripts/pipeline.sh nightly $pn" || true  # A273: then the family tests
  else  # A286: under host-cpu; one lane runs them, so three lanes do not triple the sweeps
    log "night.sh: the nightly tools after pass $pn are lane A's; lane $lane leaves them to it"; [[ $dry -eq 0 ]] || say "the nightly tools after pass $pn: lane A's, not run in lane $lane"
  fi
}
wait_others() {  # A286: lane A's report waits for each other lane that runs, one after the other, each at most N62_NIGHT_LANE_WAIT
  local o; for o in "${others[@]}"; do wait_lane "$o"; done
}
wait_lane() {  # <lane>: lane A's report waits for that lane's night.sh to end (its lines in the report), at most 5 h; a lane not running is not waited for
  local l="$1" p t0=$SECONDS cap="${N62_NIGHT_LANE_WAIT:-18000}"
  if [[ $dry -eq 1 ]]; then say "the report waits for lane $l to end first (night-$l.pid; at most $cap s)"; return 0; fi
  p="$(night_alive "$l")" || return 0
  log "night.sh: waiting for lane $l to end before the report (pid $p)"
  while night_alive "$l" >/dev/null && (( SECONDS - t0 < cap )); do check_stop; sleep "$poll"; done
  if night_alive "$l" >/dev/null; then log "night.sh: lane $l still runs after $((SECONDS - t0)) s: the report now"
  else log "night.sh: lane $l ended after $((SECONDS - t0)) s"; fi
}

while :; do
  check_stop; disk_check
  n=$((steps + 1))
  if (( closing == 0 )); then
    why=""
    if [[ -n "$deadline" ]] && (( $(now) >= deadline )); then why="--until $until_hm reached"
    elif (( steps >= max_steps - 2 )); then why="step cap $max_steps minus the two closing steps"; fi
    if [[ -n "$why" ]]; then
      then_what="then the report"; [[ -z "$lane" || "$lane" == A ]] || then_what="no report (lane A's)"
      closing=1; log "night.sh: closing ($why): the last Opus pass, $then_what"; say "closing ($why): the last Opus pass, $then_what"
    fi
  fi

  if (( closing == 1 )); then  # closing step 1: henri's last Opus pass line
    cmd="$(ask_henri "$n" "$closing_prompt")"
    if [[ "$cmd" == "$henri_limit" ]]; then limit_hit; continue; fi  # A121: wait, ask the same step again (no tick)
    limits=0  # A262: henri answered, so the window is open
    [[ $dry -eq 0 ]] || cmd='scripts/pipeline.sh pass <n> "<IDs since the last pass>" "<open questions or none>"   (henri, closing prompt)'
    say "henri #$n (closing 1 of 2): $cmd"; log "henri #$n (closing 1 of 2): $cmd"
    if [[ $dry -eq 1 ]]; then :
    elif [[ "$cmd" == scripts/pipeline.sh\ pass\ * ]] && ! unsafe "$cmd"; then
      rc=0; run_cmd "$cmd" || rc=$?
      (( rc == 75 )) && continue  # waited: ask again for the same closing step
      (( lim_skipped )) || pass_device  # A33: the last device step leaves its APK installed for the owner's morning check
    else log "night.sh: no Opus pass line in closing ($cmd); going to the report"; fi
    closing=2; tick; continue
  fi
  if (( closing == 2 )); then  # closing step 2: the report, a fixed line (lanes B and C: none, lane A's closing writes it)
    if [[ -n "$lane" && "$lane" != A ]]; then
      say "night.sh #$n (closing 2 of 2): no report (lane A's closing writes it)"; log "night.sh #$n (closing 2 of 2): no report (lane A's closing writes it)"
      tick; log "SHIFT DONE (night.sh, lane $lane, closed after $steps steps)"; say "done"; exit 0
    fi
    cmd="scripts/pipeline.sh report"
    say "night.sh #$n (closing 2 of 2): $cmd"; log "night.sh #$n (closing 2 of 2): $cmd"
    [[ "$lane" != A ]] || wait_others
    rc=0; run_cmd "$cmd" || rc=$?
    (( rc == 75 )) && continue
    tick; log "SHIFT DONE (night.sh$lane_text, closed after $steps steps)"; say "done"; exit 0
  fi

  if [[ $dry -eq 1 && -n "$lane" && $steps -eq 0 ]]; then  # A47c: what henri would get, once
    say "henri prompt (lane $lane): $lane_prompt"
    say "henri input (lane $lane's lines since its last Opus pass, 80 to 400, and the finished steps of $(lane_is) since the night header; $coord/log.md):"
    [[ ! -f "$coord/log.md" ]] || henri_input "$coord/log.md" "$lane" | sed 's/^/  | /'
  fi
  cmd="$(ask_henri "$n" "$henri_prompt")"
  if [[ "$cmd" == "$henri_limit" ]]; then limit_hit; continue; fi  # A121: wait, ask the same step again; no tick, bad unchanged
  limits=0  # A262: henri answered, so the window is open
  if [[ $dry -eq 1 && -n "${N62_NIGHT_REPLIES:-}" ]]; then
    [[ "$cmd" != 75:\ * ]] || { dry_rc=75; cmd="${cmd#75: }"; }
    [[ -n "$cmd" ]] || cmd="SHIFT DONE"
  else [[ $dry -eq 0 ]] || cmd='scripts/pipeline.sh <agent> "<next step>" --model <m> --audit-model auto   (henri)'; fi
  say "henri #$n: $cmd"; log "henri #$n: $cmd"
  if [[ $dry -eq 1 && -z "${N62_NIGHT_REPLIES:-}" ]]; then tick; continue; fi
  case "$cmd" in
    "SHIFT DONE") log "SHIFT DONE (night.sh$lane_text)"; say "done"; exit 0;;
    scripts/pipeline.sh\ *)
      if unsafe "$cmd"; then bad=$((bad + 1)); log "night.sh: refused command with shell metacharacters"; (( bad >= 2 )) && { log "STOPPED night.sh$lane_text: henri's reply refused twice"; say "STOPPED night.sh$lane_text: henri's reply refused twice"; exit 1; }; tick; continue; fi
      bad=0
      if [[ "$cmd" == "scripts/pipeline.sh report" && -n "$lane" && "$lane" != A ]]; then log "night.sh: lane $lane runs no report (lane A's closing writes it); not run"; tick; continue; fi
      [[ "$cmd" != "scripts/pipeline.sh report" || "$lane" != A ]] || wait_others
      # henri's package commands audit with auto (brief 0c: the pipeline raises gorge packages and Opus workers); pass and report take no such option
      [[ "$cmd" == scripts/pipeline.sh\ pass\ * || "$cmd" == scripts/pipeline.sh\ device\ * || "$cmd" == "scripts/pipeline.sh report" || "$cmd" == *--audit-model* ]] || cmd="$cmd --audit-model auto"
      rc=0; run_cmd "$cmd" || rc=$?
      # A41: after every Opus pass but a usage limit (75: henri is asked again), the device step with the pass's number
      if [[ "$cmd" == scripts/pipeline.sh\ pass\ * && $rc -ne 75 && $lim_skipped -eq 0 ]]; then pass_device; fi
      # A121: the wait is done in run_cmd and costs no step; henri is asked again (a dry run's simulated 75 still ticks: its replies go by step)
      if (( rc == 75 )); then [[ $dry -eq 0 ]] || tick; continue; fi;;
    *)
      bad=$((bad + 1)); (( bad >= 2 )) && { log "STOPPED night.sh$lane_text: henri gave no pipeline command twice"; say "STOPPED night.sh$lane_text: henri gave no pipeline command twice"; exit 1; };;
  esac
  tick
done

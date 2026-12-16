#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for scripts/night.sh's lanes (A47c): dry runs, and a sandbox repo whose phase-1 worktree holds a stub scripts/pipeline.sh
# and whose PATH holds a stub henri (claude). No agent, no device, no real pipeline run.
#   scripts/night.test.sh [dir with night.sh, pipeline.sh and pipeline-lib.sh]   (default: the scripts next to this test)
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dir="$(cd "${1:-$here}" && pwd)"; night="$dir/night.sh"
fails=0
fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }
tmp="$(mktemp -d)"; fakes=()
cleanup() { local p; for p in "${fakes[@]}"; do kill "$p" 2>/dev/null; done; rm -rf "$tmp"; }
trap cleanup EXIT
gc() { git -C "$1" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "$2"; }
# fake_night <seconds>: a live process whose command line names night.sh (a running night.sh to the guard); prints its pid
fake_night() { bash -c "exec -a 'scripts/night.sh --lane x' sleep $1" >/dev/null 2>&1 & fakes+=($!); echo $!; }

# ---- 1. dry runs: henri's input and prompt per lane ----
c="$tmp/coord"; mkdir -p "$c"
{
  echo; echo "## 2026-10-29 night, 19:00"
  echo "- 19:10 [B] pipeline #300 G1: MERGED old1 (an earlier night)"
  echo; echo "## 2026-10-30 night, 07:00 (lane A)"
  echo "- 07:00 [A] night.sh started (lane A)"
  echo "- 07:01 [B] night.sh started (lane B)"
  for i in $(seq 1 90); do printf -- '- 07:%02d [A] lane-a-line %d\n' $((i % 60)) "$i"; done
  echo "- 08:00 [B] henri #1: scripts/pipeline.sh annabell \"A48\" --model sonnet --audit-model auto"
  echo "- 08:30 [B] pipeline #401 A48: MERGED b48 (audit opus)"
  echo "- 08:31 [B] Opus pass 9 reply:"
  echo "    VERDICT: A48 ok, MERGED in the lane-b-reply"
  echo "- 08:40 [B] RESULT -: SKIPPED (scripts/pipeline.sh gorge \"G135\": no RESULT line twice); do not repeat it"
  echo "- 08:45 [A] Opus pass 8 reply:"
  echo "    VERDICT: lane-a-reply ok"
  echo "- 08:50 untagged gc applied"
} > "$c/log.md"
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --lane A --dry-run --max-steps 4 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "--lane A --dry-run: exit $rc: $out"
grep -qF 'you run lane A: your table is `### Lane A queue`' <<<"$out" || fail "--lane A: the henri prompt does not name lane A's table: $out"
inp="$(grep '^  | ' <<<"$out" | sed 's/^  | //')"
grep -q 'lane-a-line 90$' <<<"$inp" && grep -q 'lane-a-reply ok' <<<"$inp" && grep -q 'untagged gc applied' <<<"$inp" || fail "--lane A: henri's input lacks lane A's lines: $inp"
grep -q 'lane-a-line 5$' <<<"$inp" && fail "--lane A: henri's input holds more than lane A's last 80 lines"
[[ "$(grep -cE '^- [0-9:]+ \[A\]|^    |^- [0-9:]+ untagged|^#|^$' <<<"$inp")" -le 80 ]] || fail "--lane A: more than 80 lines of lane A"
grep -q 'pipeline #401 A48: MERGED b48' <<<"$inp" && grep -q 'RESULT -: SKIPPED' <<<"$inp" || fail "--lane A: henri's input lacks lane B's finished steps: $inp"
grep -qE 'henri #1: scripts/pipeline.sh annabell|lane-b-reply|G1: MERGED old1|night.sh started \(lane B\)' <<<"$inp" && fail "--lane A: henri's input holds lane B lines that are not finished steps since the night header: $inp"
grep -q 'night.sh #4 (closing 2 of 2): scripts/pipeline.sh report' <<<"$out" && grep -q 'waits for lane B' <<<"$out" || fail "--lane A: the closing report does not wait for lane B: $out"
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --lane B --dry-run --max-steps 4 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "--lane B --dry-run: exit $rc: $out"
grep -qF 'you run lane B: your table is `### Lane B queue`' <<<"$out" || fail "--lane B: the henri prompt does not name lane B's table: $out"
inp="$(grep '^  | ' <<<"$out" | sed 's/^  | //')"
grep -q 'henri #1: scripts/pipeline.sh annabell' <<<"$inp" && ! grep -q 'lane-a-line 90' <<<"$inp" || fail "--lane B: henri's input is not lane B's: $inp"
grep -q 'closing 2 of 2' <<<"$out" && ! grep -q 'run: scripts/pipeline.sh report\|(closing 2 of 2): scripts/pipeline.sh report' <<<"$out" || fail "--lane B: the closing runs a report: $out"
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --dry-run --max-steps 4 2>&1)"
grep -qi 'lane' <<<"$out" && fail "no --lane: the dry run talks of lanes: $out"
# A286: a third lane, C: its dry run, the refusal of any other letter
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --lane C --dry-run --max-steps 4 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A286: --lane C --dry-run: exit $rc: $out"
grep -qF 'you run lane C: your table is `### Lane C queue`' <<<"$out" || fail "A286: the henri prompt does not name lane C's table: $out"
grep -qF 'not "The queue" and not the tables of lanes A and B' <<<"$out" || fail "A286: lane C's prompt does not name the other lanes' tables: $out"
grep -q 'Lane C never runs the report' <<<"$out" && grep -q 'closing 2 of 2' <<<"$out" && ! grep -q 'run: scripts/pipeline.sh report\|(closing 2 of 2): scripts/pipeline.sh report' <<<"$out" || fail "A286: lane C's closing runs a report: $out"
out="$("$night" --lane D --dry-run 2>&1)"; rc=$?
[[ $rc -eq 2 ]] && grep -qF -- '--lane takes A, B or C' <<<"$out" || fail "A286: --lane D is not refused with '--lane takes A, B or C' (rc $rc): $out"
out="$("$night" --stop D 2>&1)"; rc=$?
[[ $rc -eq 2 ]] && grep -qF -- '--stop takes A, B, C or all' <<<"$out" || fail "A286: --stop D is not refused with '--stop takes A, B, C or all' (rc $rc): $out"
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --lane A --dry-run --max-steps 4 2>&1)"
grep -q 'waits for lane B' <<<"$out" && grep -q 'waits for lane C' <<<"$out" || fail "A286: lane A's closing report does not wait for lanes B and C: $out"
grep -qF 'not "The queue" and not the tables of lanes B and C' <<<"$out" || fail "A286: lane A's prompt does not name lanes B and C: $out"
# A260: a pass per six packages: henri's input keeps the lane's lines from its newest Opus pass reply on (80 to 400 lines)
hi() { (source "$dir/pipeline-lib.sh"; henri_input "$@"); }
pkg() {  # <lane> <id> <lines>: one finished package of <lines> log lines, its MERGED line last
  local j; for j in $(seq 1 $(($3 - 1))); do printf -- '- 09:00 [%s] pipeline #1 %s: step %d\n' "$1" "$2" "$j"; done
  printf -- '- 09:00 [%s] pipeline #1 %s: MERGED m%s\n' "$1" "$2" "$2"
}
{
  echo "## 2026-11-17 night, 07:00 (lane A)"
  pkg A P0 30; echo "- 08:59 [B] pipeline #2 B1: MERGED mb1"
  echo "- 09:00 [A] Opus pass 41 reply:"; echo "    VERDICT: pass41-body"
  for p in P1 P2 P3 P4 P5 P6; do pkg A "$p" 25; done
  echo "- 10:00 [B] Opus pass 42 reply:"; echo "- 10:01 [B] pipeline #3 B2: MERGED mb2"
} > "$tmp/six.md"
inp="$(hi "$tmp/six.md" A)"
for p in P1 P2 P3 P4 P5 P6; do grep -q "$p: MERGED m$p" <<<"$inp" || fail "A260: six packages since the pass: $p's MERGED line is not in henri's input"; done
grep -q '\[A\] Opus pass 41 reply:' <<<"$inp" && grep -q 'pass41-body' <<<"$inp" || fail "A260: the lane's newest pass reply is not in henri's input"
grep -q 'P1: step 1$' <<<"$inp" || fail "A260: not every lane line since the pass is kept"
grep -q 'B1: MERGED mb1' <<<"$inp" && grep -q 'B2: MERGED mb2' <<<"$inp" || fail "A260: lane B's finished lines are not kept"
grep -q 'Opus pass 42' <<<"$inp" && fail "A260: lane B's pass reply is in lane A's input"
n="$(grep -cvE '^- [0-9:]+ \[B\]' <<<"$inp")"; [[ "$n" -eq 152 ]] || fail "A260: lane A's window is $n lines, expected 152 (from its pass on)"
{ echo "- 09:00 [A] Opus pass 41 reply:"; for i in $(seq 1 500); do printf -- '- 09:00 [A] long %d\n' "$i"; done; } > "$tmp/long.md"
inp="$(hi "$tmp/long.md" A)"
[[ "$(wc -l <<<"$inp")" -eq 400 ]] && grep -q 'long 500$' <<<"$inp" || fail "A260: more than 400 lane lines since the pass: not the last 400 ($(wc -l <<<"$inp"))"
{ for i in $(seq 1 120); do printf -- '- 09:00 [A] nopass %d\n' "$i"; done; } > "$tmp/nopass.md"
inp="$(hi "$tmp/nopass.md" A)"
[[ "$(wc -l <<<"$inp")" -eq 80 ]] && grep -q 'nopass 41$' <<<"$inp" && ! grep -q 'nopass 40$' <<<"$inp" || fail "A260: a lane with no pass does not keep its last 80 lines"
{ echo "- 09:00 [A] Opus pass 41 reply:"; for i in $(seq 1 120); do printf -- '- 09:00 [A] near %d\n' "$i"; done; echo "- 10:00 [A] Opus pass 42 reply:"; } > "$tmp/near.md"
[[ "$(hi "$tmp/near.md" A | wc -l)" -eq 80 ]] || fail "A260: a pass a few lines back does not keep at least 80 lines"
# a night without lanes (henri_stdin calls henri_input with an empty lane): the untagged lines from the newest untagged pass reply on
{
  echo "## 2026-11-17 night, 07:00"
  for i in $(seq 1 30); do printf -- '- 08:00 old %d\n' "$i"; done
  echo "- 09:00 Opus pass 51 reply:"; echo "    VERDICT: pass51-body"
  for p in U1 U2 U3 U4 U5 U6; do pkg A "$p" 25 | sed 's/ \[A\] / /'; done
} > "$tmp/nolane.md"
inp="$(hi "$tmp/nolane.md" "")"
for p in U1 U2 U3 U4 U5 U6; do grep -q "pipeline #1 $p: MERGED m$p" <<<"$inp" || fail "A260: no lanes: $p's MERGED line is not in henri's input"; done
grep -q '^- 09:00 Opus pass 51 reply:$' <<<"$inp" && grep -q 'pass51-body' <<<"$inp" || fail "A260: no lanes: the untagged pass reply is not in henri's input"
grep -q 'old 30$' <<<"$inp" && fail "A260: no lanes: lines before the pass are kept though the window since it passes 80"
[[ "$(wc -l <<<"$inp")" -eq 152 ]] || fail "A260: no lanes: the window is $(wc -l <<<"$inp") lines, expected 152 (from the pass on)"
{ for i in $(seq 1 120); do printf -- '- 09:00 plain %d\n' "$i"; done; } > "$tmp/plain.md"
inp="$(hi "$tmp/plain.md" "")"
[[ "$(wc -l <<<"$inp")" -eq 80 ]] && grep -q 'plain 41$' <<<"$inp" && grep -q 'plain 120$' <<<"$inp" || fail "A260: no lanes, no pass: not the last 80 lines ($(wc -l <<<"$inp"))"
grep -qF 'henri_input "$coord/log.md" "$lane"' <<<"$(sed -n '/^henri_stdin() {/,/^}/p' "$night")" || fail "A260: henri_stdin does not use henri_input for a night without lanes"
grep -qE '^PASS_EVERY=6( |$)' "$night" || fail "A260: night.sh has no PASS_EVERY=6"
grep -qF "(after every '\"\$PASS_EVERY\"' finished packages since the last pass" "$night" || fail "A260: henri's pass line does not use PASS_EVERY"
out="$(N62_COORD="$c" N62_NIGHT_NOW=07:00 "$night" --lane A --dry-run --max-steps 4 2>&1)"
grep -qF 'Count the 6 finished packages for an Opus pass' <<<"$out" || fail "A260: the lane prompt does not count 6 packages: $out"
grep -qi 'three packages\|every 3 finished' "$night" && fail "A260: night.sh still names three packages per pass"
# A286: henri's input in three lanes: lane C's own lines, and lanes A's and B's finished steps since the night header; the others see C's
{
  echo "## 2026-12-01 night, 07:00"
  echo "- 06:01 [A] pipeline #2 OLDA: MERGED x"
  echo; echo "## 2026-12-02 night, 07:00 (lane A)"
  echo "- 07:00 [A] night.sh started (lane A)"
  echo "- 07:01 [C] night.sh started (lane C)"
  echo "- 07:02 [C] henri #1: c-henri-line"
  echo "- 07:30 [C] pipeline #10 G1: MERGED c1"
  echo "- 07:31 [A] pipeline #11 R1: MERGED a1"
  echo "- 07:32 [A] henri #2: a-not-finished"
  echo "- 07:33 [B] pipeline #12 S1: NOT MERGED (b-not-merged)"
  echo "- 07:34 [B] RESULT -: SKIPPED (b-skip)"
  echo "- 07:35 [B] henri #3: b-not-finished"
  echo "- 07:36 [C] Opus pass 5 reply:"; echo "    VERDICT: c-pass-body"
  echo "- 07:37 [C] c-own-line"
} > "$tmp/three.md"
inp="$(hi "$tmp/three.md" C)"
grep -q 'c-henri-line' <<<"$inp" && grep -q 'c-pass-body' <<<"$inp" && grep -q 'c-own-line' <<<"$inp" && grep -q 'G1: MERGED c1' <<<"$inp" || fail "A286: lane C's input lacks its own lines: $inp"
grep -q 'R1: MERGED a1' <<<"$inp" && grep -q 'S1: NOT MERGED (b-not-merged)' <<<"$inp" && grep -q 'SKIPPED (b-skip)' <<<"$inp" || fail "A286: lane C's input lacks lanes A's and B's finished steps: $inp"
grep -qE 'a-not-finished|b-not-finished|OLDA|started \(lane A\)' <<<"$inp" && fail "A286: lane C's input holds other lines of lanes A and B: $inp"
for l in A B; do
  inp="$(hi "$tmp/three.md" "$l")"
  grep -q 'G1: MERGED c1' <<<"$inp" || fail "A286: lane $l's input lacks lane C's finished step: $inp"
  grep -qE 'c-henri-line|c-pass-body|c-own-line|Opus pass 5' <<<"$inp" && fail "A286: lane $l's input holds lane C lines that are not finished steps: $inp"
done
# A286: one list of lanes in pipeline-lib.sh; lane_tag and the queue parser read lane C
grep -qE '^NIGHT_LANES=' "$dir/pipeline-lib.sh" || fail "A286: pipeline-lib.sh has no NIGHT_LANES"
[[ "$(source "$dir/pipeline-lib.sh"; N62_LANE=C lane_tag)" == "[C] " && -z "$(source "$dir/pipeline-lib.sh"; N62_LANE=D lane_tag)" ]] || fail "A286: lane_tag does not give [C] for lane C only"
{ echo '### Lane C queue'; echo; echo '| Step | What | Agent, model | Branch | After |'; echo '|---|---|---|---|---|'
  echo '| 1 | [G901](packages/G901.md) a lane C row | gorge, Opus | `p1/g901` | R900, A12 |'; } > "$tmp/brief-c.md"
[[ "$(source "$dir/pipeline-lib.sh"; after_ids "$tmp/brief-c.md" G901 | paste -sd' ' -)" == "R900 A12" ]] || fail "A286: the queue parser does not read a '### Lane C queue' table"
grep -qF '[AB]' "$dir/night.sh" "$dir/pipeline-lib.sh" && fail "A286: night.sh or pipeline-lib.sh still names the lanes A and B alone: $(grep -nF '[AB]' "$dir/night.sh" "$dir/pipeline-lib.sh")"

# ---- 2. the pipeline starts each log line with the lane ----
pl="$tmp/pl"; mkdir -p "$pl"; git init -q -b main "$pl"; gc "$pl" init
printf '#!/bin/sh\necho ok\n' > "$tmp/ok.sh"; chmod +x "$tmp/ok.sh"
(cd "$pl" && unset N62_COORD && N62_LANE=B N62_SELFTEST_TESTS="$tmp/ok.sh" "$dir/pipeline.sh" selftest >/dev/null 2>&1)
(cd "$pl" && unset N62_COORD N62_LANE && N62_SELFTEST_TESTS="$tmp/ok.sh" "$dir/pipeline.sh" selftest >/dev/null 2>&1)
grep -qE '^- [0-9]{2}:[0-9]{2} \[B\] pipeline selftest: PASSED' "$pl/.coord/log.md" && grep -qE '^- [0-9]{2}:[0-9]{2} pipeline selftest: PASSED' "$pl/.coord/log.md" \
  || fail "pipeline.sh: N62_LANE=B does not start its log line with [B], or no lane adds a tag: $(cat "$pl/.coord/log.md" 2>&1)"
(cd "$pl" && unset N62_COORD && N62_LANE=C N62_SELFTEST_TESTS="$tmp/ok.sh" "$dir/pipeline.sh" selftest >/dev/null 2>&1)
grep -qE '^- [0-9]{2}:[0-9]{2} \[C\] pipeline selftest: PASSED' "$pl/.coord/log.md" || fail "A286: pipeline.sh with N62_LANE=C does not start its log line with [C]: $(cat "$pl/.coord/log.md" 2>&1)"
grep -qF 'echo "- $(date +%H:%M) $(lane_tag)Opus pass $n reply:"' "$dir/pipeline-jobs.sh" || fail "pipeline.sh: the pass reply line has no lane tag"
# the report reads the night from its header (both lanes), never less than the last 400 lines
printf 'old\n## 2026-10-30 night, 07:00 (lane A)\n- 07:00 [A] a\n- 07:01 [B] b\n' > "$tmp/sec.md"
(source "$dir/pipeline-lib.sh"; night_section "$tmp/sec.md") > "$tmp/sec.out" 2>/dev/null
grep -q '\[A\] a' "$tmp/sec.out" && grep -q '\[B\] b' "$tmp/sec.out" && grep -q '^old$' "$tmp/sec.out" || fail "night_section: $(cat "$tmp/sec.out")"
{ for i in $(seq 1 500); do echo "x$i"; done; echo '## 2026-10-30 night, 07:00'; for i in $(seq 1 600); do echo "- 07:00 [B] y$i"; done; } > "$tmp/sec2.md"
(source "$dir/pipeline-lib.sh"; night_section "$tmp/sec2.md") > "$tmp/sec2.out" 2>/dev/null
grep -q '^## 2026-10-30 night' "$tmp/sec2.out" && ! grep -q '^x500$' "$tmp/sec2.out" || fail "night_section: a long night does not start at its header"
grep -qF 'night_section "$coord/log.md" > "$run/input.txt"' "$dir/pipeline-jobs.sh" && grep -qF -- '-n report "$prompt" < "$run/input.txt"' "$dir/pipeline-jobs.sh" || fail "pipeline.sh report: the writer does not read the night section"  # A54: a file, not a pipe: the writer runs in an owned session
# night.sh calls `scripts/pipeline.sh selftest` by a relative path: the tests must be the ones next to that script, not the main checkout's
grep -q 'here="$(cd "$self_dir/.." && pwd)"' "$dir/pipeline-jobs.sh" && [[ "$(grep -n 'self_dir=' "$dir/pipeline.sh" | head -n1 | cut -d: -f1)" -lt "$(grep -n '^cd "$main"' "$dir/pipeline.sh" | head -n1 | cut -d: -f1)" ]] || fail "pipeline.sh selftest: the script dir is resolved after cd main"

# ---- 3. the sandbox: a repo whose phase-1 holds a stub pipeline.sh, a stub henri on PATH ----
sb="$tmp/sb"; mkdir -p "$sb/bin" "$sb/scripts"; git init -q -b main "$sb"
cat > "$sb/scripts/pipeline.sh" <<'STUB'
#!/bin/sh
echo "lane=${N62_LANE:-} $*" >> "$SBN_CALLS"
# A121: SBN_LIMITS names a file of lines; each call but a device step takes the first: L = a usage limit (exit 75)
if [ "$1" != device ] && [ -s "$SBN_LIMITS" ]; then
  first=$(head -n1 "$SBN_LIMITS"); sed -i 1d "$SBN_LIMITS"
  if [ "$first" = L ]; then echo "You've hit your 5-hour limit"; exit 75; fi
fi
case "$1" in
  pass) echo "OPUS PASS"; echo "RESULT pass $((${2} + 2)): done (exit 0)";;
  device) echo "RESULT device $2: DEVICE SKIPPED (stub)";;
  report) echo "RESULT report: abc1234";;
  *) case "$2" in W*) echo "RESULT #1 $2: WAITS for X9"; exit 2;; esac   # A127: an id starting with W waits
     case "$2" in H*) sleep 4;; esac   # A301: an id starting with H takes 4 s (past a small N62_STEP_CAP)
     case "$2" in X*) echo "- 00:00 [B] pipeline #99 OTHER: MERGED abc" >> "$SBN_LOG"; echo "RESULT #1 $2: NOT MERGED (x)"; exit 1;; esac   # A286: another lane merges meanwhile
     if [ "$2" = "$SBN_STOP_ON" ]; then "$SBN_NIGHT" --stop "$SBN_STOP_LANE" >> "$SBN_CALLS" 2>&1; sleep 1; echo "finished $2" >> "$SBN_CALLS"; fi
     echo "RESULT #1 $2: MERGED abc";;
esac
STUB
cat > "$sb/bin/claude" <<'STUB'
#!/bin/sh
n=$(echo "$*" | grep -oE 'henri-[0-9]+' | cut -d- -f2)
k=$(( $(wc -l < "$SBN_ASKED") + 1 ))   # A121: a retried step keeps its number, so the reply is keyed on the count of asks
cat > "$SBN_IN.$n"; echo "$k" >> "$SBN_ASKED"
r=$(sed -n "${k}p" "$SBN_REPLIES")
# A259: henri's call answers as `claude -p --output-format json` does (4500 tokens in with the cache, 1200 out, $0.50 a call)
jout() { jq -n --arg r "$1" --argjson e "$2" '{type:"result",subtype:"success",is_error:$e,result:$r,total_cost_usd:0.5,
  usage:{input_tokens:1000,output_tokens:1200,cache_read_input_tokens:3000,cache_creation_input_tokens:500},
  modelUsage:{"claude-sonnet":{inputTokens:1000,outputTokens:1200,cacheReadInputTokens:3000,cacheCreationInputTokens:500,costUSD:0.5}}}'; }
case "$r" in
  LIMIT) jout "You've hit your 5-hour limit" true; exit 1;;
  LIMITERR) echo "You've hit your 5-hour limit" >&2; exit 1;;
  FAIL) echo "boom"; echo "boom" >&2; exit 1;;
esac
jout "${r:-SHIFT DONE}" false
STUB
# a fake df (A69): SBN_DF_KB set = that many KB available on every file system
cat > "$sb/bin/df" <<'STUB'
#!/bin/sh
if [ -n "$SBN_DF_KB" ]; then printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/fake 100000000 1 %s 1%% /\n' "$SBN_DF_KB"; else exec /usr/bin/df "$@"; fi
STUB
chmod +x "$sb/scripts/pipeline.sh" "$sb/bin/claude" "$sb/bin/df"; git -C "$sb" add -A; gc "$sb" init; git -C "$sb" branch phase-1
git -C "$sb" worktree add -q "$sb/.claude/worktrees/phase-1" phase-1
# sbnight <case> <night.sh args...>: a real (not dry) night.sh in the sandbox; the case's files are $tmp/<case>.*
sbnight() {
  local k="$1"; shift; : > "$tmp/$k.calls"; : > "$tmp/$k.asked"; [[ -f "$tmp/$k.replies" ]] || : > "$tmp/$k.replies"
  (cd "$sb" && unset N62_COORD N62_LANE && PATH="$sb/bin:$PATH" N62_NIGHT_INHIBITED=1 N62_NIGHT_POLL=1 \
    SBN_CALLS="$tmp/$k.calls" SBN_ASKED="$tmp/$k.asked" SBN_IN="$tmp/$k.in" SBN_REPLIES="$tmp/$k.replies" SBN_NIGHT="$night" \
    SBN_DF_KB="${SBN_DF_KB:-}" SBN_LIMITS="$tmp/$k.limits" SBN_STOP_ON="${SBN_STOP_ON:-}" SBN_STOP_LANE="${SBN_STOP_LANE:-}" SBN_LOG="$sb/.coord/log.md" timeout -k 5 60 "$night" "$@")
}
lg="$sb/.coord/log.md"
# the guard: a running lane A refuses a second --lane A and a start without --lane, not --lane B
mkdir -p "$sb/.coord"; pa="$(fake_night 60)"; echo "$pa" > "$sb/.coord/night-A.pid"
out="$(sbnight g1 --lane A 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && grep -q "refused.*lane A runs (pid $pa" <<<"$out" || fail "guard: a second --lane A start is not refused (rc $rc): $out"
out="$(sbnight g2 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && grep -q "refused.*lane A runs" <<<"$out" || fail "guard: a start without --lane while lane A runs is not refused (rc $rc): $out"
[[ -s "$tmp/g1.asked" || -s "$tmp/g2.asked" ]] && fail "guard: a refused start asked henri"
[[ "$(cat "$sb/.coord/night-A.pid")" == "$pa" ]] || fail "guard: a refused start touched the running lane's pid file"
h0="$(grep -c '^## .* night' "$lg" 2>/dev/null)"
out="$(sbnight g3 --lane B 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^1$' "$tmp/g3.asked" || fail "guard: --lane B is refused while lane A runs (rc $rc): $out"
[[ ! -e "$sb/.coord/night-B.pid" ]] || fail "guard: lane B left its pid file after SHIFT DONE"
[[ "$(grep -c '^## .* night' "$lg")" -eq "${h0:-0}" ]] || fail "guard: lane B started while lane A runs wrote a new night header"
grep -qE '^- [0-9:]+ \[B\] SHIFT DONE' "$lg" || fail "guard: lane B's log lines have no [B]: $(tail -n 5 "$lg")"
kill "$pa" 2>/dev/null; wait "$pa" 2>/dev/null
# the reverse: a night without lanes refuses both lanes
pall="$(fake_night 60)"; echo "$pall" > "$sb/.coord/night-all.pid"
out="$(sbnight g4 --lane A 2>&1)"; rc=$?; [[ $rc -ne 0 ]] && grep -q 'refused.*night without lanes runs' <<<"$out" || fail "guard: --lane A while a night without lanes runs (rc $rc): $out"
out="$(sbnight g5 --lane B 2>&1)"; rc=$?; [[ $rc -ne 0 ]] && grep -q 'refused' <<<"$out" || fail "guard: --lane B while a night without lanes runs (rc $rc): $out"
kill "$pall" 2>/dev/null; wait "$pall" 2>/dev/null
# a stale pid file is replaced and logged
true & dead=$!; wait "$dead"; echo "$dead" > "$sb/.coord/night-A.pid"
out="$(sbnight g6 --lane A 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q "stale pid file night-A.pid (pid $dead" "$lg" || fail "guard: a stale pid file is not replaced and logged (rc $rc): $out"
grep -q "^## .* night, .* (lane A)$" "$lg" || fail "guard: lane A started alone wrote no night header"

# A259f1: without jq a real night.sh refuses at once (exit 2, logged, no pid file, henri not asked); a dry run and --stop need none
nj="$tmp/nojq"; mkdir -p "$nj"; for d in /usr/bin /bin; do for f in "$d"/*; do [[ "${f##*/}" == jq || -e "$nj/${f##*/}" ]] || ln -s "$f" "$nj/${f##*/}" 2>/dev/null; done; done
PATH="$nj" command -v jq >/dev/null 2>&1 && fail "A259f1: the test's PATH still has jq"
: > "$tmp/j1.asked"
out="$(cd "$sb" && PATH="$sb/bin:$nj" N62_NIGHT_INHIBITED=1 SBN_CALLS="$tmp/j1.calls" SBN_ASKED="$tmp/j1.asked" SBN_IN="$tmp/j1.in" SBN_REPLIES="$tmp/j1.replies" "$night" --lane A 2>&1)"; rc=$?
[[ $rc -eq 2 ]] && grep -q 'night.sh: refused: jq is not installed' <<<"$out" || fail "A259f1: night.sh without jq is not refused with exit 2 (rc $rc): $out"
grep -q '\[A\] night.sh: refused: jq is not installed' "$lg" || fail "A259f1: the refusal is not logged: $(tail -n 3 "$lg")"
[[ ! -s "$tmp/j1.asked" && ! -e "$sb/.coord/night-A.pid" ]] || fail "A259f1: night.sh without jq asked henri or left a pid file"
out="$(cd "$sb" && PATH="$sb/bin:$nj" N62_NIGHT_NOW=07:00 "$night" --lane A --dry-run --max-steps 3 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A259f1: a dry run without jq fails (rc $rc): $out"

# --stop A: the line percy reads, the running step finishes, then lane A ends
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh ron "R2" --model sonnet' > "$tmp/s1.replies"
out="$(SBN_STOP_ON=R1 SBN_STOP_LANE=A sbnight s1 --lane A 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "--stop A: lane A did not end cleanly (rc $rc): $out"
grep -qE '^- [0-9:]+ \[A\] STOPPED night.sh \(lane A\): by the owner$' "$lg" || fail "--stop A: no 'STOPPED night.sh (lane A): by the owner' line: $(tail -n 5 "$lg")"
grep -q 'finished R1' "$tmp/s1.calls" || fail "--stop A: the running step did not finish: $(cat "$tmp/s1.calls")"
grep -q 'R2' "$tmp/s1.calls" && fail "--stop A: lane A started another step after the stop: $(cat "$tmp/s1.calls")"
[[ "$(wc -l < "$tmp/s1.asked")" -eq 1 ]] || fail "--stop A: henri was asked again after the stop"
[[ ! -e "$sb/.coord/night-A.pid" && ! -e "$sb/.coord/night-A.stop" ]] || fail "--stop A: the pid or stop file is left"
grep -q 'lane=A ron R1' "$tmp/s1.calls" || fail "the pipeline does not get N62_LANE=A: $(cat "$tmp/s1.calls")"

# A286: lane C: a second lane C is refused; the header is the first lane's; --stop C; every log line of the lane starts with [C]
pc="$(fake_night 60)"; echo "$pc" > "$sb/.coord/night-C.pid"
out="$(sbnight k1 --lane C 2>&1)"; rc=$?
[[ $rc -eq 3 ]] && grep -q "refused.*lane C runs (pid $pc" <<<"$out" || fail "A286: a second --lane C start is not refused (rc $rc): $out"
h0="$(grep -c '^## .* night' "$lg")"
out="$(sbnight k2 --lane A 2>&1)"; rc=$?
[[ $rc -eq 0 && "$(grep -c '^## .* night' "$lg")" -eq "$h0" ]] || fail "A286: lane A started while lane C runs wrote a night header (rc $rc): $out"
out="$(sbnight k3 --stop C 2>&1)"; rc=$?
[[ $rc -eq 0 && -e "$sb/.coord/night-C.stop" ]] && grep -qE '^- [0-9:]+ \[C\] STOPPED night.sh \(lane C\): by the owner$' "$lg" || fail "A286: --stop C wrote no night-C.stop or no STOPPED line (rc $rc): $out"
rm -f "$sb/.coord/night-C.stop"; kill "$pc" 2>/dev/null; wait "$pc" 2>/dev/null
pb="$(fake_night 60)"; echo "$pb" > "$sb/.coord/night-B.pid"; h0="$(grep -c '^## .* night' "$lg")"
out="$(sbnight k4 --lane C 2>&1)"; rc=$?
[[ $rc -eq 0 && "$(grep -c '^## .* night' "$lg")" -eq "$h0" ]] || fail "A286: lane C started while lane B runs wrote a night header (rc $rc): $out"
kill "$pb" 2>/dev/null; wait "$pb" 2>/dev/null
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh ron "R2" --model sonnet' > "$tmp/k5.replies"; l0="$(wc -l < "$lg")"
out="$(SBN_STOP_ON=R1 SBN_STOP_LANE=C sbnight k5 --lane C 2>&1)"; rc=$?
nl="$(tail -n +$((l0 + 1)) "$lg")"
[[ $rc -eq 0 ]] && grep -q '^## .* night, .* (lane C)$' <<<"$nl" || fail "A286: lane C started alone wrote no night header (rc $rc): $nl"
grep -qE '^- [0-9:]+ \[C\] STOPPED night.sh \(lane C\): by the owner$' <<<"$nl" && grep -q 'finished R1' "$tmp/k5.calls" && ! grep -q 'R2' "$tmp/k5.calls" || fail "A286: --stop C did not end lane C after its running step: $nl"
grep -q 'lane=C ron R1' "$tmp/k5.calls" || fail "A286: the pipeline does not get N62_LANE=C: $(cat "$tmp/k5.calls")"
grep -vE '^$|^## ' <<<"$nl" | grep -vqE '^- [0-9:]+ \[C\] ' && fail "A286: a log line of lane C has no [C]: $nl"
[[ ! -e "$sb/.coord/night-C.pid" && ! -e "$sb/.coord/night-C.stop" ]] || fail "A286: lane C left its pid or stop file"

# A69: under NIGHT_MIN_FREE_GB (default 5) free, the lane stops before asking henri and starts no step; at the limit it runs
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' > "$tmp/d1.replies"
out="$(SBN_DF_KB=3145728 sbnight d1 --lane A 2>&1)"; rc=$?
[[ $rc -ne 0 ]] || fail "disk guard: 3 GB free did not end the lane with an error (rc $rc): $out"
grep -qE '^- [0-9:]+ \[A\] STOPPED night.sh \(lane A\): disk 3 GB free$' "$lg" || fail "disk guard: no 'STOPPED night.sh (lane A): disk 3 GB free' line: $(tail -n 4 "$lg")"
[[ ! -s "$tmp/d1.asked" && ! -s "$tmp/d1.calls" ]] || fail "disk guard: henri was asked or a step started with 3 GB free: $(cat "$tmp/d1.calls")"
[[ ! -e "$sb/.coord/night-A.pid" ]] || fail "disk guard: the pid file is left"
out="$(SBN_DF_KB=5242880 sbnight d2 --lane A 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^1$' "$tmp/d2.asked" || fail "disk guard: exactly 5 GB free stopped the lane (rc $rc): $out"
out="$(SBN_DF_KB=3145728 NIGHT_MIN_FREE_GB=2 sbnight d3 --lane A 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q '^1$' "$tmp/d3.asked" || fail "disk guard: NIGHT_MIN_FREE_GB=2 with 3 GB free stopped the lane (rc $rc): $out"

# the closing: lane B runs its last pass and its device step (number from the pass's RESULT line), and no report
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/c1.replies"
out="$(sbnight c1 --lane B --max-steps 3 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "lane B closing: rc $rc: $out"
grep -q 'lane=B pass 7 ' "$tmp/c1.calls" && grep -qx 'lane=B device 9' "$tmp/c1.calls" || fail "lane B closing: no pass, or the device step does not take the pass's RESULT number (9): $(cat "$tmp/c1.calls")"
grep -q ' report' "$tmp/c1.calls" && fail "lane B closing ran the report: $(cat "$tmp/c1.calls")"
grep -q ' nightly' "$tmp/c1.calls" && fail "A286: lane B ran the nightly tools after its pass: $(cat "$tmp/c1.calls")"
grep -qE '^- [0-9:]+ \[B\] night.sh: the nightly tools after pass 9 are lane A.s; lane B leaves them to it$' "$lg" || fail "A286: lane B does not log that it leaves the nightly tools to lane A: $(tail -n 6 "$lg")"
# A286: lane C closes as lane B: its last pass, its device step, no nightly tools, no report, SHIFT DONE
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/c5.replies"
out="$(sbnight c5 --lane C --max-steps 3 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'lane=C pass 7 ' "$tmp/c5.calls" && grep -qx 'lane=C device 9' "$tmp/c5.calls" || fail "A286: lane C closing: no pass or no device 9 (rc $rc): $(cat "$tmp/c5.calls")"
grep -qE ' report| nightly' "$tmp/c5.calls" && fail "A286: lane C's closing ran the report or the nightly tools: $(cat "$tmp/c5.calls")"
grep -qE '^- [0-9:]+ \[C\] SHIFT DONE \(night.sh, lane C, closed after 3 steps\)$' "$lg" && grep -q '\[C\] night.sh: the nightly tools after pass 9 are lane A.s; lane C leaves them to it' "$lg" || fail "A286: lane C's closing: no SHIFT DONE or no nightly line: $(tail -n 6 "$lg")"
# lane A's closing waits for lane B to end, then runs the report
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/c2.replies"
pb="$(fake_night 3)"; echo "$pb" > "$sb/.coord/night-B.pid"
out="$(sbnight c2 --lane A --max-steps 3 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -qx 'lane=A report' "$tmp/c2.calls" && grep -qx 'lane=A device 9' "$tmp/c2.calls" || fail "lane A closing: no report or no device 9 (rc $rc): $(cat "$tmp/c2.calls")"
grep -q '\[A\] night.sh: waiting for lane B to end before the report' "$lg" && grep -q '\[A\] night.sh: lane B ended after' "$lg" || fail "lane A closing: no wait for lane B: $(tail -n 8 "$lg")"
grep -qx 'lane=A nightly 9' "$tmp/c2.calls" || fail "A286: lane A does not run the nightly tools after its pass: $(cat "$tmp/c2.calls")"
# A286: only lanes A and C run: lane A's report waits for lane C, not for lane B (not running)
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/c6.replies"
pc="$(fake_night 3)"; echo "$pc" > "$sb/.coord/night-C.pid"; l0="$(wc -l < "$lg")"
out="$(sbnight c6 --lane A --max-steps 3 2>&1)"; rc=$?; nl="$(tail -n +$((l0 + 1)) "$lg")"
[[ $rc -eq 0 ]] && grep -qx 'lane=A report' "$tmp/c6.calls" || fail "A286: lanes A and C: no report (rc $rc): $(cat "$tmp/c6.calls")"
grep -q '\[A\] night.sh: waiting for lane C to end before the report' <<<"$nl" && grep -q '\[A\] night.sh: lane C ended after' <<<"$nl" || fail "A286: lanes A and C: lane A's report does not wait for lane C: $nl"
grep -q 'lane B' <<<"$nl" && fail "A286: lanes A and C: lane A's report waits for lane B, which does not run: $nl"
# A286: lanes B and C both still run: each is waited for at most N62_NIGHT_LANE_WAIT, then the report
printf '%s\n' 'scripts/pipeline.sh ron "R1" --model sonnet' 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/c7.replies"
pb="$(fake_night 60)"; echo "$pb" > "$sb/.coord/night-B.pid"; pc="$(fake_night 60)"; echo "$pc" > "$sb/.coord/night-C.pid"; l0="$(wc -l < "$lg")"
out="$(N62_NIGHT_LANE_WAIT=2 sbnight c7 --lane A --max-steps 3 2>&1)"; rc=$?; nl="$(tail -n +$((l0 + 1)) "$lg")"
[[ $rc -eq 0 ]] && grep -qx 'lane=A report' "$tmp/c7.calls" || fail "A286: lanes B and C running: no report (rc $rc): $(cat "$tmp/c7.calls")"
grep -q '\[A\] night.sh: lane B still runs after [0-9]* s: the report now' <<<"$nl" && grep -q '\[A\] night.sh: lane C still runs after [0-9]* s: the report now' <<<"$nl" || fail "A286: lane A's report does not wait for each of lanes B and C: $nl"
kill "$pb" "$pc" 2>/dev/null; wait "$pb" "$pc" 2>/dev/null
# a henri pass line in the middle of the night: the device step takes the RESULT's number too
printf '%s\n' 'scripts/pipeline.sh pass 3 "R1" "none"' > "$tmp/c3.replies"
sbnight c3 >/dev/null 2>&1
grep -qx 'lane= device 5' "$tmp/c3.calls" || fail "a pass in the night: the device step does not take the RESULT's number (5): $(cat "$tmp/c3.calls")"

# A121: usage limits (--limit-wait 1). The retry keeps its step; a limit of henri or of the pipeline waits and costs no step
# newlog: the log lines this case wrote (the sandbox log is shared)
lcase() { l0="$(wc -l < "$lg")"; }
newlog() { tail -n +$((l0 + 1)) "$lg"; }
nwait() { newlog | grep -c 'night.sh: usage limit, waiting'; }
R1='scripts/pipeline.sh ron "R1" --model sonnet'
# henri at a limit twice, then a command: the command runs, two waits, no STOPPED
printf '%s\n' LIMIT LIMIT "$R1" > "$tmp/l1.replies"; lcase
out="$(sbnight l1 --limit-wait 1 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'ron R1' "$tmp/l1.calls" || fail "limits: henri at a limit twice, then a command: the command did not run (rc $rc): $out"
newlog | grep -q 'STOPPED' && fail "limits: henri at a limit twice ended the lane: $(newlog)"
[[ "$(nwait)" -eq 2 ]] || fail "limits: henri at a limit twice: $(nwait) waits, expected 2: $(newlog)"
# henri at a limit in closing step 1, then a pass line: the pass and its device step run
printf '%s\n' "$R1" LIMIT 'scripts/pipeline.sh pass 7 "R1" "none"' > "$tmp/l2.replies"; lcase
out="$(sbnight l2 --limit-wait 1 --max-steps 3 2>&1)"; rc=$?
grep -q ' pass 7 ' "$tmp/l2.calls" && grep -qx 'lane= device 9' "$tmp/l2.calls" || fail "limits: henri at a limit in closing step 1 lost the last pass (rc $rc): $(cat "$tmp/l2.calls")"
newlog | grep -q 'no Opus pass line' && fail "limits: a limit in closing step 1 read as no pass line: $(newlog)"
[[ "$(nwait)" -eq 1 ]] || fail "limits: closing step 1: $(nwait) waits, expected 1"
# the CLI's limit text on stderr only (no JSON on stdout) is a limit too
printf '%s\n' LIMITERR "$R1" > "$tmp/l7.replies"; lcase
out="$(sbnight l7 --limit-wait 1 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'ron R1' "$tmp/l7.calls" && [[ "$(nwait)" -eq 1 ]] && ! newlog | grep -q 'STOPPED' || fail "limits: a limit text on stderr is not waited for (rc $rc): $(newlog)"
# A259: the lane's henri cost: one line at its end, from the JSON replies (2 asks: R1, then SHIFT DONE); a reply that is not JSON counts as unknown
printf '%s\n' "$R1" > "$tmp/t1.replies"; lcase
out="$(sbnight t1 --lane A 2>&1)"; rc=$?
newlog | grep -qE '^- [0-9:]+ \[A\] night\.sh: henri tokens 9k in, 2k out, \$1\.00 \(2 calls\)$' || fail "A259: no 'henri tokens 9k in, 2k out, \$1.00 (2 calls)' line at the lane's end (rc $rc): $(newlog | tail -n 4)"
grep -q 'ron R1' "$tmp/t1.calls" || fail "A259: henri's JSON reply did not give the command (the reply is .result): $(cat "$tmp/t1.calls")"
printf '%s\n' FAIL "$R1" FAIL FAIL > "$tmp/t2.replies"; lcase
out="$(sbnight t2 2>&1)"; rc=$?
newlog | grep -qE '^- [0-9:]+ night\.sh: henri tokens 5k in, 1k out, \$0\.50 \(4 calls, 3 unknown\)$' || fail "A259: a failed (not JSON) henri call is not counted unknown beside the known one: $(newlog | tail -n 3)"
grep -q -- '--output-format text' "$night" && fail "A259: night.sh still asks for --output-format text"
# henri exits 1 with other text, twice: still the old stop, and no wait
printf '%s\n' FAIL FAIL > "$tmp/l3.replies"; lcase
out="$(sbnight l3 --limit-wait 1 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && newlog | grep -q 'STOPPED night.sh: henri gave no pipeline command twice' || fail "limits: another henri failure twice does not stop the lane (rc $rc): $(newlog)"
[[ "$(nwait)" -eq 0 ]] || fail "limits: another henri failure waited"
# A262: henri at a limit eleven times in a row with N62_NIGHT_LIMIT_MAX=10: the stop
{ for i in $(seq 1 11); do echo LIMIT; done; echo "$R1"; } > "$tmp/l4.replies"; lcase
out="$(N62_NIGHT_LIMIT_MAX=10 sbnight l4 --limit-wait 1 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && newlog | grep -qx -- '- [0-9:]* STOPPED night.sh: usage limit 10 times' || fail "limits: 11 limits in a row do not stop with 'usage limit 10 times' (rc $rc): $(newlog | tail -n 4)"
# A262: by default no stop: henri at a limit twelve times, then a command that runs
{ for i in $(seq 1 12); do echo LIMIT; done; echo "$R1"; } > "$tmp/l8.replies"; lcase
out="$(sbnight l8 --limit-wait 1 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'ron R1' "$tmp/l8.calls" && ! newlog | grep -q 'STOPPED' && [[ "$(nwait)" -eq 12 ]] || fail "A262: twelve limits stopped the lane or the command did not run (rc $rc, $(nwait) waits): $(newlog | tail -n 3)"
# A262: henri's answer resets the count: with N62_NIGHT_LIMIT_MAX=2, twelve pipeline limits (twelve commands, henri answering before
# each) do not stop the lane (the old count of 10 in a row did)
{ for i in $(seq 1 12); do echo "scripts/pipeline.sh ron \"R$i\" --model sonnet"; done; echo "$R1"; } > "$tmp/l9.replies"; printf 'L\n%.0s' $(seq 1 12) > "$tmp/l9.limits"; lcase
out="$(N62_NIGHT_LIMIT_MAX=2 sbnight l9 --limit-wait 1 2>&1)"; rc=$?
! newlog | grep -q 'STOPPED night.sh: usage limit' && [[ "$(nwait)" -eq 12 && "$(grep -c 'ron R1 ' "$tmp/l9.calls")" -eq 2 ]] || fail "A262: limits after henri's answers stopped the lane ($(nwait) waits): $(newlog | tail -n 3)"
# A262: one command at a limit four times in a row while henri answered: SKIPPED after three waits, then the lane goes on
{ for i in 1 2 3 4; do echo "$R1"; done; echo 'scripts/pipeline.sh ron "R2" --model sonnet'; } > "$tmp/l10.replies"; printf 'L\nL\nL\nL\n' > "$tmp/l10.limits"; lcase
out="$(sbnight l10 --limit-wait 1 2>&1)"; rc=$?
newlog | grep -q 'RESULT -: SKIPPED (scripts/pipeline.sh ron "R1" --model sonnet --audit-model auto: LIMIT 4 times in a row while henri answered)' && [[ "$(nwait)" -eq 3 ]] && grep -q 'ron R2' "$tmp/l10.calls" || fail "A262: a command at a limit four times is not SKIPPED after 3 waits ($(nwait) waits): $(newlog | tail -n 4)"
grep -q 'max_steps=40; limit_wait=900;' "$night" || fail "A262: the default limit wait is not 900 s"
# a small --max-steps: three limits before the merged step do not close the lane early
{ for i in 1 2 3 4; do echo "$R1"; done; echo 'scripts/pipeline.sh ron "R2" --model sonnet'; echo 'scripts/pipeline.sh pass 7 "R1" "none"'; } > "$tmp/l6.replies"; printf 'L\nL\nL\n' > "$tmp/l6.limits"; lcase
out="$(sbnight l6 --limit-wait 1 --max-steps 4 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'ron R2' "$tmp/l6.calls" || fail "limits: three limits ate the steps of --max-steps 4 (rc $rc): $(cat "$tmp/l6.calls")"
# A127: a WAITS result is no finish; a second WAITS of one command with no MERGED since is SKIPPED, in any order (A, B, A, B); a MERGED between resets
W1='scripts/pipeline.sh ron "W1" --model sonnet'; W2='scripts/pipeline.sh ron "W2" --model sonnet'
printf '%s\n' "$W1" "$W2" "$W1" "$W2" > "$tmp/w1.replies"; lcase
out="$(sbnight w1 2>&1)"; rc=$?
[[ "$(grep -c ' W[12] ' "$tmp/w1.calls")" -eq 4 ]] || fail "WAITS: A, B, A, B did not run four steps (rc $rc): $(cat "$tmp/w1.calls")"
[[ "$(newlog | grep -c 'RESULT -: SKIPPED.*"W[12]".*WAITS twice')" -eq 2 ]] || fail "WAITS: A, B, A, B does not end both as SKIPPED: $(newlog)"
newlog | grep 'SKIPPED' | head -n1 | grep -q '"W1"' || fail "WAITS: the first SKIPPED is not the third step (W1): $(newlog)"
printf '%s\n' "$W1" "$W2" "$R1" "$W1" "$W2" > "$tmp/w2.replies"; lcase
out="$(sbnight w2 2>&1)"; rc=$?
newlog | grep -q 'SKIPPED' && fail "WAITS: a MERGED between the two WAITS did not reset the count: $(newlog)"
printf '%s\n' "$W1" "$W1" > "$tmp/w3.replies"; lcase
out="$(sbnight w3 2>&1)"; rc=$?
[[ "$(newlog | grep -c 'SKIPPED.*"W1".*WAITS twice')" -eq 1 ]] || fail "WAITS: the same command twice in a row is not SKIPPED once: $(newlog)"
newlog | grep -q 'NOT MERGED' && fail "WAITS: a wait is logged as NOT MERGED: $(newlog)"
# A286: in lane C, a MERGED line of another lane ([B]) between two WAITS of one command resets the count as an untagged one does
printf '%s\n' "$W1" 'scripts/pipeline.sh ron "X1" --model sonnet' "$W1" > "$tmp/w4.replies"; lcase
out="$(sbnight w4 --lane C 2>&1)"; rc=$?
[[ "$(grep -c ' W1 ' "$tmp/w4.calls")" -eq 2 ]] && ! newlog | grep -q 'SKIPPED' || fail "A286: lane C: another lane's MERGED line between two WAITS did not reset the count: $(newlog)"
grep -qF 'A step whose log line says WAITS is not finished: take the next row whose After is met and come back to it' "$night" || fail "WAITS: henri's prompt does not say a WAITS step is not finished"
# A301: each step runs under N62_STEP_CAP (a hang guard, 36000 s by default; pipeline.sh's work cap ends a run with a RESULT line): a step
# past it has no RESULT line and is NOT MERGED naming the cap; under it the same step merges
H1='scripts/pipeline.sh ron "H1" --model sonnet'
printf '%s\n' "$H1" > "$tmp/h1.replies"; lcase
out="$(N62_STEP_CAP=2 sbnight h1 2>&1)"; rc=$?
newlog | grep -qF 'RESULT -: NOT MERGED (scripts/pipeline.sh ron "H1" --model sonnet --audit-model auto: no RESULT line, rc=124; the step cap of 2 s)' || fail "A301: a step past N62_STEP_CAP=2 does not end NOT MERGED naming the cap (rc $rc): $(newlog | tail -n 4)"
printf '%s\n' "$H1" > "$tmp/h2.replies"; lcase
out="$(N62_STEP_CAP=30 sbnight h2 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'ron H1' "$tmp/h2.calls" && ! newlog | grep -q 'no RESULT line' || fail "A301: a step under N62_STEP_CAP=30 was cut (rc $rc): $(newlog | tail -n 4)"
grep -qF 'step_cap="${N62_STEP_CAP:-36000}"' "$night" && ! grep -q '21600' "$night" || fail "A301: night.sh's step cap is not N62_STEP_CAP, 36000 s by default"
# LIMIT_RE: the CLI's words
for t in "You've hit your 5-hour limit" "You've hit your weekly limit" "You're out of usage credits" "You're out of extra usage" "Claude usage limit reached" "API Error: 429"; do
  (source "$dir/pipeline-lib.sh"; grep -qiE "$LIMIT_RE" <<<"$t") || fail "LIMIT_RE does not match: $t"
done
(source "$dir/pipeline-lib.sh"; grep -qiE "$LIMIT_RE" <<<"Error: exit 1") && fail "LIMIT_RE matches 'Error: exit 1'"

# A89: `unsafe` reads a backslash and the character after it as one unit inside double quotes (an escaped quote does not close them)
eval "$(sed -n '/^unsafe() {/,/^}/p' "$night")"
P='scripts/pipeline.sh ron'
acc() { unsafe "$1" && fail "unsafe refuses a safe line: $1"; return 0; }
ref() { unsafe "$1" || fail "unsafe accepts an unsafe line: $1"; return 0; }
acc "$P \"describe \\\"a & b\\\" here\" --id X1"
acc "$P \"describe \\\"R153: N62 in teal, Black & White, Solarized\\\"\" --id X1"
acc "$P \"a & b; c | d < e > f\" --id X1"
acc "$P \"a\\\\\" --id X1"
ref "$P a; rm x"; ref "$P a & b"; ref "$P a | b"; ref "$P a < b"; ref "$P a > b"
ref "$P \"a\" ; rm x"; ref "$P \"a\" && rm x"
ref "$P \"a \$HOME\""; ref "$P \"a \\\$HOME\""; ref "$P \"a \`id\`\""; ref "$P \"a \\\`id\\\`\""; ref "$P \$HOME"
ref "$P \"a\\\"; rm x"
ref "$P \"a\\\\\" ; rm x \"b\""
ref "$P \"a\\\\\" & rm x \"b\""
# A89f1: a quote the shell does not read as one (escaped, or inside single quotes) opens nothing; the scanner reads the line like the shell
for m in ';' '&' '|'; do
  ref "$P \\\"a $m touch f \" \""
  ref "$P '\"' $m touch f $m '\"'"
done
ref "$P \"a"; ref "$P 'a"
acc "$P 'a \" b' --id X1"; acc "$P \"a 'b' c\" --id X1"
ref "$P 'a ; b'"; ref "$P \\\"a"
# the accepted line, run through the same eval, gives its prompt argument with the literal double quotes
args() { printf '%s\n' "$2"; }
line="args ron \"describe \\\"a & b\\\" here\" --id X1"
[[ "$(eval "$line")" == 'describe "a & b" here' ]] || fail "eval of the accepted line: $(eval "$line")"

[[ $fails -eq 0 ]] || { echo "night.test.sh: $fails failure(s)" >&2; exit 1; }
echo "night.test.sh: ok"

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for scripts/pipeline.sh (A10): no agent is started, every call is a --dry-run or fails before a run.
# For every file of docs/shifts/packages/ in the phase-1 worktree (first line "### <agent>, <ID>: ... branch `B`"), the dry run
# exits 0 and names B; a made-up ID exits 2 and names the ID; the tarball dir is printed even when unset.
#   scripts/pipeline.test.sh [path/to/pipeline.sh]      (default: the script next to this test)
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${1:-$here/pipeline.sh}"
integ="$(git worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/phase-1$/{print w}')"
[[ -n "$integ" ]] || { echo "no phase-1 worktree" >&2; exit 1; }
# A55: the sandbox runs below use made-up ids of a package's shape (T1, Q1, ...) with no package file; only this variable lets them through
export N62_ALLOW_UNPACKAGED_IDS=1
export N62_MODEL_CAP=none  # A262: the owner's .coord/model-cap never reaches the tests; a case sets the cap itself
fails=0; count=0
fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }
re='^### (ron|gorge|annabell|sandra), ([A-Z][0-9]+[a-z0-9]*)( \([^)]*\))?:.*branch `([^`]+)`'
while IFS= read -r line; do
  [[ "$line" =~ $re ]] || { fail "heading without agent, ID and branch: $line"; continue; }
  agent="${BASH_REMATCH[1]}"; pid="${BASH_REMATCH[2]}"; br="${BASH_REMATCH[4]}"
  count=$((count + 1))
  out="$("$script" "$agent" "$pid" --dry-run 2>&1)"; rc=$?
  [[ $rc -eq 0 ]] || { fail "$agent $pid: exit $rc: $(tail -n 1 <<<"$out")"; continue; }
  grep -qF "branch $br" <<<"$out" || fail "$agent $pid: dry run does not print branch $br"
done < <(for f in "$integ"/docs/shifts/packages/*.md; do head -n1 "$f"; done | grep -v '^### sofia, ')
ron_pkg="$(basename "$(ls "$integ"/docs/shifts/packages/R*.md | head -n1)" .md)"
[[ $count -gt 0 ]] || fail "no package headings found"

out="$("$script" ron R9999x --dry-run 2>&1)"; rc=$?
[[ $rc -eq 2 ]] || fail "made-up ID: exit $rc, expected 2"
grep -q 'R9999x' <<<"$out" || fail "made-up ID: message does not name it: $out"

out="$(env -u N62_QALC_DL_DIR "$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -qE 'N62_QALC_DL_DIR=[^ ]*engine/qalc/_downloads' <<<"$out" || fail "dry run does not print the tarball dir to export"

# A15 point 2: a gorge package is audited by Opus even when the line says sonnet; the raise is printed.
out="$("$script" gorge "$(basename "$(ls "$integ"/docs/shifts/packages/G*.md | head -n1)" .md)" --dry-run --audit-model sonnet 2>&1)"
grep -q 'audit model raised to opus: gorge' <<<"$out" || fail "gorge with --audit-model sonnet: no 'audit model raised to opus' line"
out="$("$script" ron "$ron_pkg" --dry-run --audit-model sonnet 2>&1)"
grep -q 'audit model raised' <<<"$out" && fail "ron with --audit-model sonnet is raised without a reason"
# A262: model-cap sonnet: an opus gorge package runs on sonnet, audited on opus (a maths diff); the package has no A258 limit-resume marker (with one, its dry run is a no-worker resume)
gpkg="$(cd "$(git rev-parse --git-common-dir)/.."; for f in "$integ"/docs/shifts/packages/G*.md; do g=$(basename "$f" .md); ls .tasks/limit-resume/$g@* &>/dev/null || { echo $g; break; }; done)"
out="$(N62_MODEL_CAP=sonnet "$script" gorge "$gpkg" --model opus --dry-run 2>&1)"
grep -q 'model cap (A262): sonnet' <<<"$out" && grep -q 'the audit opus only for a gorge package' <<<"$out" && grep -qE 'claude -p --agent gorge --model sonnet ' <<<"$out" && ! grep -q 'raised to opus' <<<"$out" || fail "A262: model-cap sonnet does not run an opus gorge package on sonnet: $(grep -E 'model|cap' <<<"$out" | head -n 5)"
grep -q 'model <capped: opus for a gorge package' <<<"$out" || fail "A262: the capped dry run's audit command does not say the cap"
out="$("$script" gorge "$gpkg" --model opus --dry-run 2>&1)"
grep -qE 'claude -p --agent gorge --model opus ' <<<"$out" || fail "A262: without a cap an opus worker is not opus"
capco="$(mktemp -d)"; echo sonnet > "$capco/model-cap"
out="$(N62_COORD="$capco" N62_MODEL_CAP= "$script" gorge "$gpkg" --model opus --dry-run 2>&1)"
grep -qE 'claude -p --agent gorge --model sonnet ' <<<"$out" || fail "A262: a model-cap file saying sonnet does not cap: $(grep -E 'model|cap' <<<"$out" | head -n 3)"
out="$(N62_COORD="$capco" N62_MODEL_CAP=none "$script" gorge "$gpkg" --model opus --dry-run 2>&1)"
grep -qE 'claude -p --agent gorge --model opus ' <<<"$out" || fail "A262: N62_MODEL_CAP=none does not override the file"
rm -rf "$capco"
out="$(N62_MODEL_CAP=sonnet "$script" gorge "$gpkg" --model claude-opus-5-5 --dry-run 2>&1)"
grep -qE 'claude -p --agent gorge --model sonnet ' <<<"$out" || fail "A262: a full opus model name passes the cap"
# point 3: the checks the dry run plans
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -qE '^checks: .*docs' <<<"$out" || fail "dry run: the docs check is not planned"
grep -qE '^checks: .*size' <<<"$out" || fail "dry run: the size check is not planned"
grep -q 'mismatch' "$here/pipeline.sh" || fail "pipeline.sh does not compare the e2e count with Playwright's summary"
# point 4: no reused dev server
grep -qE 'reuseExistingServer: *false' "$here/../app/playwright.config.ts" || fail "playwright.config.ts reuses an existing server"
# point 3: a stale dist fails with a message
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# A256f1: no case writes the real .coord/log.md: a call that logs (a usage refusal) lands in this scratch coord dir; a case that sets or
# unsets N62_COORD does so itself. A sandbox repo under $tmp has its own .coord (its cases read it), so a `cd` into one drops the variable.
export N62_COORD="$tmp/coord-default"; mkdir -p "$N62_COORD"
cd() { builtin cd "$@" || return; if [[ "$PWD" == "$tmp"/* ]]; then unset N62_COORD; else export N62_COORD="$tmp/coord-default"; fi; }
# A259: the stand-ins answer as `claude -p --output-format json` does: the reply in .result, the counts in .usage and .modelUsage.
# `jout "$*" <text>` (the model is the --model in the arguments; 4500 tokens in with the cache, 1200 out, $0.50 a call);
# JOUT_TEXT=1 makes it print the plain text (an old CLI)
export JOUT="$tmp/jout.sh"
cat > "$JOUT" <<'JSTUB'
jout() {
  if [ -n "$JOUT_TEXT" ]; then printf '%s\n' "$2"; return; fi
  m=$(printf '%s' "$1" | sed -n 's/.*--model \([a-z]*\).*/\1/p'); [ -n "$m" ] || m=sonnet
  e=false; [ -z "$3" ] || e=true   # a third argument: an error result (the CLI's limit text comes so, with exit 1)
  jq -n --arg r "$2" --arg m "claude-$m" --argjson e "$e" '{type:"result",subtype:"success",is_error:$e,result:$r,total_cost_usd:0.5,
    usage:{input_tokens:1000,output_tokens:1200,cache_read_input_tokens:3000,cache_creation_input_tokens:500},
    modelUsage:{($m):{inputTokens:1000,outputTokens:1200,cacheReadInputTokens:3000,cacheCreationInputTokens:500,costUSD:0.5}}}'
}
JSTUB
mkdir -p "$tmp/dist"; touch -d '2000-01-01' "$tmp/dist/index.html"
out="$(node "$here/../app/scripts/size-check.ts" "$tmp/dist" 2>&1)"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'older than' <<<"$out" || fail "size-check on a stale dist: exit $rc: $out"
# point 5: docs-check counts tracked Markdown only
r="$tmp/repo"; mkdir -p "$r/docs/shifts/packages" "$r/tools"; cp "$here/../tools/docs-check.mjs" "$r/tools/"
git -C "$r" init -q; for f in docs/shifts/brief.md docs/backlog.md docs/decisions.md docs/04-architecture.md; do echo ok > "$r/$f"; done
git -C "$r" add -A; git -C "$r" -c user.name=t -c user.email=t@t commit -qm init
echo '[x](nowhere.md)' > "$r/note.md"
out="$(cd "$r" && node tools/docs-check.mjs 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'warning.*note.md' <<<"$out" || fail "docs-check: untracked broken link: exit $rc: $out"
git -C "$r" add note.md
(cd "$r" && node tools/docs-check.mjs >/dev/null 2>&1) && fail "docs-check: a tracked broken link passes"

# A17 point 1: only the audited commit is merged; a branch left behind a detached HEAD stops the merge
# shellcheck source=scripts/pipeline-lib.sh
source "$here/pipeline-lib.sh"; source "$here/pipeline-redfirst.sh"  # A274: red_first moved to its own file
g="$tmp/heads"; mkdir -p "$g"; git -C "$g" init -q -b main
gc() { git -C "$1" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "$2"; }
gc "$g" base; git -C "$g" branch p1/x; git -C "$g" worktree add -q "$tmp/heads-wt" p1/x
gc "$tmp/heads-wt" on-branch; tip="$(git -C "$tmp/heads-wt" rev-parse HEAD)"
audited_head_check "$tmp/heads-wt" p1/x "$tip" >/dev/null || fail "audited_head_check: the branch at the audited sha is refused"
git -C "$tmp/heads-wt" checkout -q --detach; gc "$tmp/heads-wt" detached
det="$(git -C "$tmp/heads-wt" rev-parse HEAD)"
out="$(audited_head_check "$tmp/heads-wt" p1/x "$det")" && fail "audited_head_check: a detached HEAD the branch is not at passes"
grep -q "p1/x is at ${tip:0:9}, the audit read ${det:0:9}" <<<"$out" || fail "audited_head_check: no reason for the detached HEAD: $out"
audited_head_check "$tmp/heads-wt" p1/x "" >/dev/null && fail "audited_head_check: an empty audited sha passes"
grep -q 'merge --no-ff --signoff -m "[^"]*" "$audited"' "$here/pipeline.sh" || fail "pipeline.sh does not merge the audited sha"
grep -q 'NOT MERGED (the branch is not the audited HEAD' "$here/pipeline.sh" || fail "pipeline.sh has no NOT MERGED (the branch is not the audited HEAD)"
grep -q 'audited="$(git -C "$wt" rev-parse HEAD)"' "$here/pipeline.sh" || fail "pipeline.sh does not record the audited HEAD"
# point 3: a pass reply is logged from its OPUS PASS line on
printf 'Here is my reply.\n\nOPUS PASS 9\nVERDICT ok\n' > "$tmp/reply.md"
[[ "$(from_opus_pass "$tmp/reply.md" | head -n1)" == "OPUS PASS 9" ]] || fail "from_opus_pass keeps the line before OPUS PASS"
printf 'no form\nat all\n' > "$tmp/reply2.md"
[[ "$(from_opus_pass "$tmp/reply2.md")" == $'no form\nat all' ]] || fail "from_opus_pass drops a reply without OPUS PASS"
grep -q 'from_opus_pass "$run/reply.md" | sed' "$here/pipeline.sh" || fail "pipeline.sh logs the pass reply whole"
# A85 (e): a reply with three OPUS PASS blocks (pass 91's reply.md) is printed once, from its last block
printf 'OPUS PASS 91\nVERDICT: a\n\nOPUS PASS 91\nVERDICT: b\nOPUS PASS 91\nVERDICT: c\nNOTES: n\n' > "$tmp/reply3.md"
[[ "$(from_opus_pass "$tmp/reply3.md")" == $'OPUS PASS 91\nVERDICT: c\nNOTES: n' ]] || fail "A85 (e): from_opus_pass does not print the last block only: $(from_opus_pass "$tmp/reply3.md")"
# G820: casback's nightly line with the time budget's words beside its counts still parses (runs, known = failed - new, new, seed)
printf 'CASBACK NIGHTLY: 1200 questions and 780 laws (seed 20789): 700 checked, 90 skipped as not checkable, 3 failed, total 905.2 s; stopped at the time budget after 811 of 1980; 1 new\n' > "$tmp/cb.out"
[[ "$(nightly_counts "$tmp/cb.out")" == "700 2 1 20789" ]] || fail "G820: nightly_counts does not parse casback's budget line: $(nightly_counts "$tmp/cb.out")"
# point 4: no stray waits in the worker prompt
grep -q 'no_wait="Never start a background loop that waits on a process: pgrep -f' "$here/pipeline.sh" && grep -q '$no_wait Reply in at most five lines: last commit, done' "$here/pipeline.sh" || fail "the worker prompt does not forbid a background wait loop"
# point 2: night.sh closes with the last pass and the report, at --until (across midnight) and at the cap - 2
out="$(N62_NIGHT_NOW=23:00 "$here/night.sh" --dry-run --until 01:00 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "night.sh --dry-run --until: exit $rc: $out"
grep -q '^01:00 closing (--until 01:00 reached)' <<<"$out" || fail "night.sh --until 01:00 from 23:00 does not close at 01:00: $out"
grep -q '^01:00 henri #5 (closing 1 of 2): scripts/pipeline.sh pass ' <<<"$out" || fail "night.sh --until: no last Opus pass as closing step 1: $out"
grep -q '^01:30 night.sh #6 (closing 2 of 2): scripts/pipeline.sh report$' <<<"$out" || fail "night.sh --until: no report as closing step 2: $out"
[[ "$(grep -c 'henri #' <<<"$out")" -eq 5 ]] || fail "night.sh --until: henri asked a queue step after the deadline: $out"
grep -q 'header: ## [0-9-]* night, 23:00$' <<<"$out" || fail "night.sh: the header has no start time: $out"
out="$(N62_NIGHT_NOW=22:00 "$here/night.sh" --dry-run --max-steps 5 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "night.sh --dry-run --max-steps 5: exit $rc: $out"
grep -q 'henri #3: ' <<<"$out" && grep -q 'henri #4 (closing 1 of 2): scripts/pipeline.sh pass ' <<<"$out" && grep -q 'night.sh #5 (closing 2 of 2): scripts/pipeline.sh report$' <<<"$out" || fail "night.sh --max-steps 5: no closing at step 4 and 5: $out"
grep -q '#6' <<<"$out" && fail "night.sh --max-steps 5 runs a sixth step: $out"
grep -q 'audit-model sonnet' "$here/night.sh" && fail "night.sh still names --audit-model sonnet (brief 0c says auto)"
grep -q '"^## $(date +%F) night"' "$here/night.sh" && fail "night.sh writes the header only once per date"

# A41: night.sh runs the device step right after each pass (same number), not after a pass that hit the usage limit
printf '%s\n' 'scripts/pipeline.sh pass 7 "A1" "none"' '75: scripts/pipeline.sh pass 8 "A2" "none"' 'scripts/pipeline.sh pass 8 "A2" "none"' 'scripts/pipeline.sh ron "R1" --model sonnet' > "$tmp/replies"
out="$(N62_NIGHT_REPLIES="$tmp/replies" N62_NIGHT_NOW=22:00 "$here/night.sh" --dry-run --max-steps 20 2>&1)"
seq="$(grep -E '^[0-9:]+ run: ' <<<"$out" | sed -E 's/^[0-9:]+ run: //')"
want=$'scripts/pipeline.sh pass 7 "A1" "none"\nscripts/pipeline.sh device 7\nscripts/pipeline.sh nightly 7\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh device 8\nscripts/pipeline.sh nightly 8\nscripts/pipeline.sh ron "R1" --model sonnet --audit-model auto'
[[ "$seq" == "$want" ]] || fail "A41: the run sequence is not pass, device, nightly, (limit: none), pass, device, nightly: $seq"
out="$(N62_NIGHT_REPLIES="$tmp/replies" N62_NIGHT_NOW=22:00 "$here/night.sh" --dry-run --max-steps 6 2>&1)"
grep -q 'closing 1 of 2' <<<"$out" && grep -q 'closing 2 of 2' <<<"$out" || fail "A41: the closing steps are gone: $out"

# A24: each worktree gets its own node_modules (hard-link copy); a machine failure ends the run; a dirty phase-1 is not a conflict
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -q '^setup: .*cp -al' <<<"$out" || fail "A24: the dry run does not show the setup step (cp -al of node_modules)"
grep -q 'ln -s "$main/app/node_modules"' "$here/pipeline.sh" && fail "A24: pipeline.sh still links the shared node_modules"
printf 'sh: 1: svelte-check: command not found\n' > "$tmp/m1.log"; printf 'Error: Cannot find module vitest\nnode_modules missing\n' > "$tmp/m2.log"; printf 'error TS2322: x\n' > "$tmp/m3.log"
machine_failure "$tmp/m1.log" >/dev/null || fail "A24: 'command not found' is not a machine failure"
machine_failure "$tmp/m2.log" >/dev/null || fail "A24: 'node_modules missing' is not a machine failure"
printf 'Error: Cannot find module ./foo\nERR_MODULE_NOT_FOUND\n' > "$tmp/m4.log"
machine_failure "$tmp/m4.log" >/dev/null && fail "A24: the worker's own 'Cannot find module ./foo' is a machine failure"
machine_failure "$tmp/m3.log" >/dev/null && fail "A24: a type error is a machine failure"
grep -q 'NOT MERGED (machine: ' "$here/pipeline.sh" || fail "A24: pipeline.sh has no NOT MERGED (machine: ...)"
grep -q 'NOT MERGED (phase-1 worktree not clean)' "$here/pipeline.sh" || fail "A24: pipeline.sh has no NOT MERGED (phase-1 worktree not clean)"
cl="$tmp/clean"; git init -q -b main "$cl"; gc "$cl" base; echo a > "$cl/f"; git -C "$cl" add f
integ_clean "$cl" && fail "A24: a staged file counts as clean"
gc "$cl" two; integ_clean "$cl" || fail "A24: a clean worktree is refused"
echo b >> "$cl/f"; git -C "$cl" add f; gc "$cl" three; echo c >> "$cl/f"; integ_clean "$cl" && fail "A24: an uncommitted change counts as clean"
git -C "$cl" checkout -q f
git -C "$cl" branch other; git -C "$cl" checkout -q other; echo x > "$cl/g"; git -C "$cl" add g; gc "$cl" og; git -C "$cl" checkout -q main
echo y > "$cl/g"; git -C "$cl" add g; gc "$cl" mg
git -C "$cl" merge other >/dev/null 2>&1; merge_failure_reason "$cl" "$tmp/m1.log" | grep -q '^conflict' || fail "A24: unmerged files are not a conflict"
git -C "$cl" merge --abort >/dev/null 2>&1
merge_failure_reason "$cl" "$tmp/m3.log" | grep -q '^conflict' && fail "A24: a failure without unmerged files is called a conflict"

# A24, behaviour: a sandbox repo with stub claude/npm runs pipeline.sh itself (no real agent)
sb="$tmp/sb"; mkdir -p "$sb/bin" "$sb/tools" "$sb/docs/shifts" "$sb/app/node_modules/x"; git init -q -b main "$sb"
printf '#!/bin/sh\nexit 0\n' > "$sb/tools/devlock.sh"; chmod +x "$sb/tools/devlock.sh"
: > "$sb/docs/shifts/brief.md"; echo t > "$sb/tracked"; echo t > "$sb/app/keep"; git -C "$sb" add -A; gc "$sb" init; git -C "$sb" branch phase-1
cat > "$sb/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) [ -z "$SB_DIRTY" ] || echo dirty >> "$SB_DIRTY/tracked"; . "$JOUT"; jout "$*" APPROVED;;
  *) echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; . "$JOUT"; jout "$*" done;;
esac
STUB
printf '#!/bin/sh\n[ "$1" = ci ] && { mkdir -p node_modules/x; exit 0; }\necho "sh: 1: svelte-check: command not found"; exit 1\n' > "$sb/bin/npm"; chmod +x "$sb/bin/claude" "$sb/bin/npm"
sbrun() { (cd "$sb" && PATH="$sb/bin:$PATH" GIAC_OUT="$sb/engine" "$@"); }  # unmanaged engine, whatever the caller exports
out="$(sbrun "$script" ron "sandbox task" --id T1 --branch p1/t1 --checks typecheck 2>&1)"
grep -q '^RESULT #1 T1: NOT MERGED (machine: typecheck: ' <<<"$out" || fail "A24: a check printing 'command not found' does not end as NOT MERGED (machine: ...): $out"
ls "$sb"/.tasks/*/fail-*.txt >/dev/null 2>&1 && [[ -n "$(cat "$sb"/.tasks/*/fail-*.txt)" ]] && fail "A24: a machine failure was handed to a fix round (fail file written)"
[[ -e "$sb"/.tasks/*/fix-1.in ]] 2>/dev/null && fail "A24: a machine failure started a fix round"
[[ -d "$sb/app/node_modules" && ! -L "$sb/app/node_modules" ]] || true
git -C "$sb" worktree remove --force "$sb"/.claude/worktrees/pl-001-t1 2>/dev/null; git -C "$sb" branch -D p1/t1 >/dev/null 2>&1
out="$(SB_DIRTY="$sb/.claude/worktrees/phase-1" sbrun "$script" ron "sandbox task" --id T2 --branch p1/t2 --checks none 2>/dev/null)"
grep -q '^RESULT #2 T2: NOT MERGED (phase-1 worktree not clean' <<<"$out" || fail "A24: a dirty phase-1 does not end as NOT MERGED (phase-1 worktree not clean): $out"
git -C "$sb" log phase-1 --format=%s | grep '^Merge' >/dev/null && fail "A24: a dirty phase-1 was merged into"
# A28, behaviour: with GIAC_OUT unset the engine is managed: a real build with a stub build-wasm.sh writes the stamp and promotes
sb2="$tmp/sb2"; mkdir -p "$sb2/bin" "$sb2/tools" "$sb2/docs/shifts" "$sb2/app/node_modules/x" "$sb2/engine/giac/patches"; git init -q -b main "$sb2"
cp "$sb/tools/devlock.sh" "$sb2/tools/"; cp "$sb/bin/claude" "$sb/bin/npm" "$sb2/bin/"; : > "$sb2/docs/shifts/brief.md"; echo t > "$sb2/tracked"; echo t > "$sb2/app/keep"
printf '#!/bin/sh\nmkdir -p "$GIAC_BUILD_OUT/gsl" && echo wasm > "$GIAC_BUILD_OUT/gsl/giac.wasm"\n' > "$sb2/engine/giac/build-wasm.sh"; chmod +x "$sb2/engine/giac/build-wasm.sh"
git -C "$sb2" add -A; gc "$sb2" init; git -C "$sb2" branch phase-1
out="$(cd "$sb2" && env -u GIAC_OUT PATH="$sb2/bin:$PATH" "$script" ron "sandbox task" --id T3 --branch p1/t3 --checks none 2>&1)"
grep -q '^RESULT #1 T3: ' <<<"$out" && ! grep -q 'engine build' <<<"$out" || fail "A28: managed sandbox run hit an engine build failure: $out"
k2="$(engine_key "$sb2" phase-1)"
[[ "$(engine_stamp "$sb2/engine/giac/_out/gsl")" == "$k2" ]] || fail "A28: the real build did not write the stamp into gsl"
[[ -f "$sb2/engine/giac/_out/key-$k2/giac.wasm" ]] || fail "A28: no per-key build directory"
# promotion keeps the old engine as gsl.prev and never leaves gsl missing
echo old > "$sb2/engine/giac/_out/gsl/marker"; cp -a "$sb2/engine/giac/_out/key-$k2" "$sb2/engine/giac/_out/key-zz"; echo zz > "$sb2/engine/giac/_out/key-zz/.engine-key"
engine_promote "$sb2/engine/giac/_out" zz
[[ "$(engine_stamp "$sb2/engine/giac/_out/gsl")" == zz && -f "$sb2/engine/giac/_out/gsl.prev/marker" && ! -e "$sb2/engine/giac/_out/gsl.new" ]] || fail "A28: engine_promote did not swap gsl and keep gsl.prev"
# setup_node_modules: a failed copy leaves no half-filled directory
grep -q 'node_modules.tmp' "$here/pipeline.sh" || fail "A24: setup_node_modules copies in place (not atomic)"

# A28: the engine is keyed by its inputs; a branch that changes them gets its own build, an unchanged key keeps the shared engine
e="$tmp/eng"; mkdir -p "$e/engine/giac/patches" "$e/engine/giac/wasm" "$e/docs/shifts" "$e/tools"; git init -q -b main "$e"
echo b > "$e/engine/giac/build-wasm.sh"; echo p > "$e/engine/giac/patches/0001.patch"; echo r > "$e/engine/giac/patches/README.md"; echo a > "$e/engine/giac/wasm/api.cc"
: > "$e/docs/shifts/brief.md"; git -C "$e" add -A; gc "$e" init; git -C "$e" branch phase-1; git -C "$e" branch p1/same
git -C "$e" checkout -q -b p1/eng; echo q > "$e/engine/giac/patches/0003.patch"; git -C "$e" add -A; gc "$e" patch; git -C "$e" checkout -q main
k0="$(engine_key "$e" phase-1)"; k1="$(engine_key "$e" p1/eng)"
[[ -n "$k0" && "$k0" != "$k1" ]] || fail "A28: a new patch does not change the engine key ($k0 $k1)"
[[ "$k0" == "$(engine_key "$e" p1/same)" ]] || fail "A28: the same inputs give another key"
echo "other readme" > "$e/engine/giac/patches/README.md"; git -C "$e" add -A; gc "$e" readme
[[ "$k0" == "$(engine_key "$e" HEAD)" ]] || fail "A28: the patches README changes the engine key"
git -C "$e" branch -f phase-1 HEAD
mkdir -p "$e/engine/giac/_out/gsl"; echo "$k0" > "$e/engine/giac/_out/gsl/.engine-key"
ed() { (cd "$e" && env -u GIAC_OUT "$script" ron "task" --id E1 --branch "$1" --dry-run 2>&1); }
out="$(ed p1/eng)"
grep -q "^engine build: key $k1 " <<<"$out" && grep -qE "^GIAC_OUT=.*/engine/giac/_out/key-$k1 \(worker, fix rounds and checks\)" <<<"$out" || fail "A28: a branch with a new patch prints no engine build with its key and GIAC_OUT: $out"
out="$(ed p1/same)"
grep -q '^engine build' <<<"$out" && fail "A28: an unchanged key prints an engine build: $out"
grep -qE "^GIAC_OUT=.*/engine/giac/_out/key-$k0 " <<<"$out" || fail "A47a: an unchanged key does not use phase-1's key directory: $out"
grep -q '^engine rebuild' <<<"$out" && fail "A28: a matching stamp prints a rebuild"
echo stale > "$e/engine/giac/_out/gsl/.engine-key"
out="$(ed p1/same)"
a="$(grep -n '^engine rebuild' <<<"$out" | head -n1 | cut -d: -f1)"; b="$(grep -n '^cat .*claude -p' <<<"$out" | head -n1 | cut -d: -f1)"
[[ -n "$a" && -n "$b" && "$a" -lt "$b" ]] || fail "A28: a stale stamp does not print the rebuild before the worker: $out"
grep -q 'engine_build' "$here/pipeline.sh" && grep -q 'gsl.prev' "$here/pipeline-lib.sh" || fail "A28: pipeline.sh/-lib.sh lack the engine build or the gsl.prev promotion"

# A34: node_modules come from the phase-1 worktree; a stale one is rebuilt; a missing bare module is a machine failure
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -q "^setup: .*cp -al $integ/app/node_modules " <<<"$out" || fail "A34: the dry run's setup line does not copy from the phase-1 worktree: $(grep '^setup' <<<"$out")"
printf "error TS2307: Cannot find module '@capacitor/clipboard' or its corresponding type declarations.\n" > "$tmp/m5.log"
printf "Error: Cannot find module 'vitest'\n" > "$tmp/m6.log"
printf "error TS2307: Cannot find module './missing.ts' or its corresponding type declarations.\n" > "$tmp/m7.log"
machine_failure "$tmp/m5.log" || fail "A34: a missing @capacitor/clipboard is not a machine failure"
machine_failure "$tmp/m6.log" || fail "A34: a missing 'vitest' is not a machine failure"
machine_failure "$tmp/m7.log" && fail "A34: a missing relative import is a machine failure"
nm="$tmp/nm"; mkdir -p "$nm/app/node_modules"
printf '{"packages":{"":{},"node_modules/a":{"version":"1"},"node_modules/b":{"version":"1","optional":true}}}' > "$nm/app/package-lock.json"
printf '{"packages":{"node_modules/a":{"version":"1"}}}' > "$nm/app/node_modules/.package-lock.json"
mkdir -p "$nm/app/node_modules/a"; printf '{"version":"1"}' > "$nm/app/node_modules/a/package.json"
node_modules_stale "$nm/app" && fail "A34: a complete node_modules counts as stale"
printf '{"packages":{"node_modules/b":{"version":"1"}}}' > "$nm/app/node_modules/.package-lock.json"
node_modules_stale "$nm/app" || fail "A34: a node_modules lacking a non-optional package is not stale"
rm "$nm/app/node_modules/.package-lock.json"
node_modules_stale "$nm/app" || fail "A34: a node_modules without a hidden lock is not stale"
# A34f1: a bumped version in the lock is stale; the same version, or a missing optional package, is not
nv="$tmp/nv"; mkdir -p "$nv/app/node_modules/foo"
printf '{"packages":{"":{},"node_modules/foo":{"version":"1.0.1"},"node_modules/opt":{"version":"1","optional":true}}}' > "$nv/app/package-lock.json"
printf '{"packages":{"node_modules/foo":{"version":"1.0.0"}}}' > "$nv/app/node_modules/.package-lock.json"
printf '{"name":"foo","version":"1.0.0"}' > "$nv/app/node_modules/foo/package.json"
node_modules_stale "$nv/app" || fail "A34f1: foo 1.0.0 installed, the lock wants 1.0.1: not stale"
printf '{"name":"foo","version":"1.0.1"}' > "$nv/app/node_modules/foo/package.json"
node_modules_stale "$nv/app" && fail "A34f1: same versions, optional package missing: counts as stale"

# A33: the night's device step
out="$(ANDROID_SERIAL=TESTSERIAL "$script" device 7 --dry-run 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A33: device --dry-run: exit $rc: $out"
for want in 'host-cpu' 'tools/device-build.sh --test' 'devlock.sh acquire TESTSERIAL' 'adb -s TESTSERIAL install' 'tools/core-device.sh' 'CORE DEVICE <p>/<a> (known <k>, new <ids or none>) on <sha>' '.tasks/device-7'; do
  grep -qF -- "$want" <<<"$out" || fail "A33: device --dry-run does not print '$want': $out"
done
grep -qE 'HA24BZ2Y|4d42e62f' "$here/pipeline.sh" && fail "A33: pipeline.sh writes a device serial"
grep -q 'DEVICE SKIPPED' "$here/pipeline.sh" || fail "A33: pipeline.sh has no DEVICE SKIPPED"
grep -q 'scripts/pipeline.sh device <n>' "$here/night.sh" && fail "A41: the henri prompt still lists the device line"
grep -q 'pipeline.sh\\ device\\ \*' "$here/night.sh" || fail "A33: night.sh does not run a device line"

# A33f1: a locked screen is skipped, not failed; the build is never run
grep -qF 'screen locked' <<<"$(ANDROID_SERIAL=TESTSERIAL "$script" device 7 --dry-run 2>&1)" || fail "A33f1: the dry run does not list the lock check"
sb3="$tmp/sb3"; mkdir -p "$sb3/bin" "$sb3/tools" "$sb3/docs/shifts"; git init -q -b main "$sb3"
cp "$sb/tools/devlock.sh" "$sb3/tools/"; : > "$sb3/docs/shifts/brief.md"
printf '#!/bin/sh\ntouch "%s/built"\nexit 1\n' "$sb3" > "$sb3/tools/device-build.sh"; chmod +x "$sb3/tools/device-build.sh"
git -C "$sb3" add -A; gc "$sb3" init; git -C "$sb3" branch phase-1
cat > "$sb3/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  level: 80";;
  *"dumpsys window"*) seq 1 200000; echo "  isKeyguardShowing=true"; seq 1 1000;;
esac
exit 0
STUB
chmod +x "$sb3/bin/adb"
out="$(cd "$sb3" && ANDROID_SERIAL=TESTSERIAL PATH="$sb3/bin:$PATH" "$script" device 7 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'DEVICE SKIPPED (screen locked)' <<<"$out" || fail "A33f1: a locked device is not skipped (rc $rc): $out"
[[ ! -e "$sb3/built" ]] || fail "A33f1: the build ran on a locked device"
# a keyguard without a PIN (swipe) is dismissed, not skipped: the step goes on to the build (night 2026-11-01, devices 45-49)
sw="$tmp/sw"; mkdir -p "$sw/bin"
cat > "$sw/bin/adb" <<STUB
#!/bin/sh
case "\$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  level: 80";;
  *"wm dismiss-keyguard"*) touch "$sw/dismissed";;
  *"dumpsys window"*) if [ -e "$sw/dismissed" ]; then echo "  isKeyguardShowing=false"; else echo "  isKeyguardShowing=true"; fi;;
esac
exit 0
STUB
chmod +x "$sw/bin/adb"
out="$(cd "$sb3" && ANDROID_SERIAL=TESTSERIAL PATH="$sw/bin:$PATH" "$script" device 8 2>&1)"; rc=$?
[[ $rc -eq 0 && -e "$sb3/built" ]] && ! grep -q 'screen locked' <<<"$out" || fail "a swipe keyguard is skipped as locked (rc $rc): $out"
# tools/core-device.sh alone: a locked device exits 4 with the message (a copy in a sandbox, stubbed lock and stay-awake)
cd4="$tmp/cd4"; mkdir -p "$cd4/tools" "$cd4/app"
cp "$here/../tools/core-device.sh" "$cd4/tools/"; printf '#!/bin/sh\nexit 0\n' > "$cd4/tools/devlock.sh"; cp "$cd4/tools/devlock.sh" "$cd4/tools/stay-awake.sh"
chmod +x "$cd4/tools/"*
out="$(ANDROID_SERIAL=TESTSERIAL PATH="$sb3/bin:$PATH" "$cd4/tools/core-device.sh" 2>&1)"; rc=$?
[[ $rc -eq 4 ]] && grep -q 'the device is locked' <<<"$out" || fail "A33f1: core-device.sh on a locked device: rc $rc: $out"

# A35: a step that ignores TERM is killed; Gradle never reads the terminal; core-device.sh says keep the screen on
grep -q 'timeout -k 60 1200 tools/device-build.sh' "$here/pipeline.sh" || fail "A35: the device build has no timeout -k 60 1200"
# every timeout of the three scripts (run_agent, pass, report, device, night) escalates to KILL; the adb probes use -k 5, the install -k 30
grep -qE 'timeout [0-9]+ (claude|tools/|"\$integ|adb)' "$here/pipeline.sh" && fail "A35: pipeline.sh has an agent/device timeout without -k"
grep -qE 'timeout [0-9]' "$here/night.sh" && fail "A35: night.sh has a timeout without -k"
for pat in 'timeout -k 60 14400 claude' 'timeout -k 60 7200 claude' 'timeout -k 60 1800 claude'; do  # A147: the worker 4 h, the Opus pass 2 h
  grep -qF "$pat" "$here/pipeline.sh" || fail "A35: no '$pat' in pipeline.sh"
done
grep -qF 'timeout -k 60 $step_cap $cmd' "$here/night.sh" && grep -qF 'N62_STEP_CAP:-36000' "$here/night.sh" || fail "A301: night.sh's step limit is not the 10 h hang guard (timeout -k 60 \$step_cap, N62_STEP_CAP 36000)"  # the 6 h are pipeline.sh's work cap now
# build.sh, behaviour: a sandbox copy with stub npm/npx and a stub gradle that records its stdin and arguments
bs="$tmp/bs"; mkdir -p "$bs/bin" "$bs/cache/gradle-8.14.3/bin" "$bs/app" "$bs/android" "$bs/eng"; cp "$here/../build.sh" "$bs/"
printf '#!/bin/sh\nexit 0\n' > "$bs/bin/npm"; cp "$bs/bin/npm" "$bs/bin/npx"
cat > "$bs/cache/gradle-8.14.3/bin/gradle" <<'STUB'
#!/bin/sh
readlink /proc/self/fd/0 > "$GRADLE_STDIN_OUT"; echo "$*" >> "$GRADLE_STDIN_OUT"
mkdir -p app/build/outputs/apk/release; touch app/build/outputs/apk/release/app-release-unsigned.apk
STUB
chmod +x "$bs/bin/"* "$bs/cache/gradle-8.14.3/bin/gradle"
echo y | (cd "$bs" && PATH="$bs/bin:$PATH" HOME="$bs/home" N62_CACHE="$bs/cache" NO_LOCK=1 GRADLE_STDIN_OUT="$bs/stdin.txt" ./build.sh --unsigned --engine-dir "$bs/eng" >/dev/null 2>&1) || fail "A35: the build.sh sandbox run failed"
[[ "$(head -n1 "$bs/stdin.txt" 2>/dev/null)" == /dev/null ]] || fail "A35: build.sh's Gradle reads stdin from $(head -n1 "$bs/stdin.txt" 2>/dev/null), not /dev/null"
grep -q -- '--no-daemon' "$bs/stdin.txt" || fail "A35: build.sh's Gradle runs without --no-daemon"
# A80: the dev cache moved from ~/.cache/pascaline to ~/.cache/n62; any build copies the old throwaway key there once (byte for byte,
# the old folder kept), so `install -r` over the last build keeps the app's data; a key already in the new folder is left alone
bk="$tmp/bk"; mkdir -p "$bk/bin" "$bk/app" "$bk/android" "$bk/eng"; cp "$here/../build.sh" "$bk/"
cp "$bs/bin/npm" "$bs/bin/npx" "$bk/bin/"
printf '#!/bin/sh\necho keytool >> "$KEYTOOL_LOG"; exit 1\n' > "$bk/bin/keytool"   # a new key is a failure here
printf '#!/bin/sh\nexit 22\n' > "$bk/bin/curl"                                      # no Gradle download in the sandbox
printf '#!/bin/sh\necho "$N62_KEYSTORE" > "$KS_OUT"; mkdir -p app/build/outputs/apk/release; echo apk > app/build/outputs/apk/release/app-release.apk\n' > "$bk/gradle-stub"
chmod +x "$bk/bin/"* "$bk/gradle-stub"
bk_home() {  # <name> <new cache: none|gradle|key>: a HOME with the old key (and the old Gradle zip absent) and the new cache as named
  local h="$bk/$1"; mkdir -p "$h/.cache/pascaline/keys"; head -c 2048 /dev/urandom > "$h/.cache/pascaline/keys/throwaway.jks"
  case "$2" in
    gradle|key) mkdir -p "$h/.cache/n62/gradle-8.14.3/bin"; cp "$bk/gradle-stub" "$h/.cache/n62/gradle-8.14.3/bin/gradle" ;;
  esac
  [[ "$2" != key ]] || { mkdir -p "$h/.cache/n62/keys"; echo newer > "$h/.cache/n62/keys/throwaway.jks"; }
  echo "$h"
}
bk_build() { (cd "$bk" && PATH="$bk/bin:$PATH" HOME="$1" NO_LOCK=1 KEYTOOL_LOG="$bk/keytool.log" KS_OUT="$bk/ks.txt" ./build.sh "${@:2}" --engine-dir "$bk/eng" 2>/dev/null < /dev/null); }
h="$(bk_home none none)"; out="$(bk_build "$h" --unsigned)" && fail "A80: build.sh with no Gradle and no network succeeded: $out"
cmp -s "$h/.cache/pascaline/keys/throwaway.jks" "$h/.cache/n62/keys/throwaway.jks" || fail "A80: an --unsigned build with no ~/.cache/n62 did not copy the old key there"
[[ -f "$h/.cache/pascaline/keys/throwaway.jks" ]] || fail "A80: the old key's folder is gone"
h="$(bk_home gradle gradle)"; rm -f "$bk/keytool.log"; out="$(bk_build "$h")" || fail "A80: the signed build with a Gradle-only ~/.cache/n62 failed: $out"
cmp -s "$h/.cache/pascaline/keys/throwaway.jks" "$h/.cache/n62/keys/throwaway.jks" || fail "A80: a signed build with a Gradle-only ~/.cache/n62 did not copy the old key"
[[ "$(cat "$bk/ks.txt" 2>/dev/null)" == "$h/.cache/n62/keys/throwaway.jks" ]] || fail "A80: Gradle signs with $(cat "$bk/ks.txt" 2>/dev/null), not the key in ~/.cache/n62/keys"
[[ ! -f "$bk/keytool.log" ]] || fail "A80: build.sh made a new key though the old one exists"
[[ "$out" == "$bk/dist/n62.apk" && -f "$bk/dist/n62.apk" ]] || fail "A80: the dev APK is not dist/n62.apk: $out"
h="$(bk_home key key)"; out="$(bk_build "$h")" || fail "A80: the signed build with a key in ~/.cache/n62 failed: $out"
[[ "$(cat "$h/.cache/n62/keys/throwaway.jks")" == newer ]] || fail "A80: build.sh replaced the key already in ~/.cache/n62/keys"
grep -q 'keep its screen on while charging (brief 0c rule 2); never remove its PIN' "$here/../tools/core-device.sh" || fail "A33f2: core-device.sh lock message"

# A25 item 1+2: every script the golden gate runs selects the golden check; a diff of only such a file plans it
for f in app/scripts/golden.ts app/scripts/golden/lib.ts app/scripts/golden/home.ts app/scripts/invariants.ts app/scripts/calls-budget.ts app/scripts/behaviour-diff.ts app/scripts/golden-speed.ts app/scripts/golden-compare.ts app/scripts/sweep.ts app/scripts/seqsweep.ts app/scripts/casback.ts app/scripts/viewsweep.ts app/scripts/findcensus.ts tools/probes/giac-check.mjs tools/probes/giaccheck/lib.ts tools/probes/sweep/x.ts tools/probes/casback/x.ts tests/engine/x.test.ts; do
  printf '%s\n' "$f" | golden_selected || fail "A25: a diff touching only $f does not plan the golden check"
done
printf '%s\n' app/src/ui/foo.ts app/scripts/gate.ts docs/backlog.md | golden_selected && fail "A25: an unrelated diff plans the golden check"
grep -q 'golden_selected' "$here/pipeline.sh" || fail "A25: pipeline.sh does not use golden_selected for the golden check"
# A136: every module the golden gate runs (the value-import closure of app/scripts/golden.ts) is selected; a file outside it is not
clo="$(node "$here/../tools/golden-closure.mjs")"  # (A277: one walk; golden_selected reads it from GOLDEN_CLOSURE_LIST)
miss="$(GOLDEN_CLOSURE_LIST="$clo" golden_closure_missing | paste -sd' ' -)"  # A285: the function the golden check runs on a branch
[[ -z "$miss" ]] || fail "A136: modules the golden gate runs are not in GOLDEN_RE: $miss"
[[ "$(GOLDEN_CLOSURE_LIST=$'app/src/x/new.ts\napp/scripts/golden.ts' golden_closure_missing)" == app/src/x/new.ts ]] || fail "A285: golden_closure_missing does not print only the closure file GOLDEN_RE misses (app/src/x/new.ts)"
[[ -z "$(golden_closure_missing)" ]] || fail "A285: golden_closure_missing on the real closure prints: $(golden_closure_missing | paste -sd' ' -)"
grep -qF 'golden_missing_in' "$here/pipeline.sh" && grep -qF 'A136: modules the golden gate runs are not in GOLDEN_RE: ' "$here/pipeline.sh" || fail "A285: the golden check of pipeline.sh does not run golden_closure_missing and fail with the A136 line"
# A285: a golden round whose branch has a closure file GOLDEN_RE misses fails with the A136 line (a sandbox whose app/scripts imports app/src/x/new.ts)
sg="$tmp/sg"; mkdir -p "$sg/bin" "$sg/tools" "$sg/docs/shifts" "$sg/app/node_modules/x" "$sg/app/scripts" "$sg/app/src/x"; git init -q -b main "$sg"
cp "$sb/tools/devlock.sh" "$sg/tools/"; cp "$sb/bin/claude" "$sb/bin/npm" "$sg/bin/"; : > "$sg/docs/shifts/brief.md"; echo t > "$sg/app/keep"
for e in golden casback sweep seqsweep viewsweep findcensus unitsweep behaviour-diff; do echo "// $e" > "$sg/app/scripts/$e.ts"; done
echo 'import "../src/x/new.ts";' > "$sg/app/scripts/golden.ts"; echo 'export const x = 1;' > "$sg/app/src/x/new.ts"
git -C "$sg" add -A; gc "$sg" init; git -C "$sg" branch phase-1
out="$(cd "$sg" && PATH="$sg/bin:$PATH" GIAC_OUT="$sg/engine" "$script" ron "sandbox task" --id T4 --branch p1/t4 --checks golden 2>&1)"
grep -qE 'A136: modules the golden gate runs are not in GOLDEN_RE: app/src/x/new\.ts$' "$sg"/.tasks/*/fail-*.txt 2>/dev/null || fail "A285: a golden round with app/src/x/new.ts in the closure does not fail with the A136 line: $(cat "$sg"/.tasks/*/fail-*.txt 2>/dev/null | head -n 5) $out"
[[ "$(wc -l <<<"$clo")" -gt 50 ]] || fail "A136: the golden closure walk found fewer than 50 modules"
printf '%s\n' app/src/keyboard/Keypad.svelte | golden_selected && fail "A136: a file outside the golden closure (Keypad.svelte) plans the golden check"
# A277: app/src/input/ and app/src/units/ plan golden by the closure, not by folder; data files and the other folders stay selected
for f in app/src/units/open.ts app/src/input/tapGuard.ts app/src/units/view.ts app/src/units/kept.ts app/src/input/backLayer.ts app/src/units/entry.test.ts; do
  printf '%s\n' "$f" | golden_selected && fail "A277: a diff of only $f (outside the golden closure) plans the golden check"
done
printf '%s\n' app/src/units/open.ts app/src/input/tapGuard.ts docs/backlog.md | golden_selected && fail "A277: two files outside the closure plan the golden check"
for d in input units; do
  for f in $(grep -E "^app/src/$d/" <<<"$clo" | head -n 2); do
    printf '%s\n' "$f" | golden_selected || fail "A277: a closure file ($f) does not plan the golden check"
  done
done
# the stages' own imports are in the closure, not golden.ts's alone: emit-js.ts is reached only through apps/function/compile.ts (casback, viewsweep)
for f in app/src/input/emit-js.ts app/src/apps/function/compile.ts tools/probes/findcensus/run.ts app/scripts/sweep-known.ts app/scripts/viewsweep-parts.ts; do
  grep -qxF "$f" <<<"$clo" || fail "A277: the closure walk misses $f (a stage's import)"
  printf '%s\n' "$f" | golden_selected || fail "A277: a diff touching only $f (a stage's import) does not plan the golden check"
done
# every ENGINE_STAGES entry (pipeline-lib.sh) and the golden gate and the behaviour diff are entries of the tool, so a stage added to the list
# without an entry there fails here and not as a golden round skipped later
for st in "${ENGINE_STAGES[@]}" golden behaviour-diff; do
  grep -qxF "app/scripts/$st.ts" <<<"$clo" || fail "A277: stage $st is not an entry of tools/golden-closure.mjs"
done
# G800: the unit sweep is an engine stage and a nightly tool; its scripts and known file plan golden
[[ " ${ENGINE_STAGES[*]} " == *" unitsweep "* ]] && printf '%s\n' "${NIGHTLY_TOOLS[@]}" | grep -qx 'unitsweep:scripts/unitsweep.ts' || fail "G800: unitsweep is not in ENGINE_STAGES and NIGHTLY_TOOLS"
for f in app/scripts/unitsweep.ts app/scripts/unitsweep-checks.ts app/scripts/unitsweep-gen.ts tests/golden/unitsweep-known.yaml; do
  printf '%s\n' "$f" | golden_selected || fail "G800: a diff touching only $f does not plan the golden check"
done
printf '  unitsweep NEW PFX 12 x [form]: y\nUNITSWEEP FAILED: 1\n' > "$tmp/st3.log"; stage_findings "$tmp/st3.log" >/dev/null || fail "G800: a NEW unitsweep line is not a stage finding"
# R953: entrysweep is a nightly tool, its NEW and NOW PASSING lines are findings, a known one is not
printf '%s\n' "${NIGHTLY_TOOLS[@]}" | grep -qx 'entrysweep:scripts/entrysweep.ts' || fail "R953: entrysweep is not in NIGHTLY_TOOLS"
for f in app/scripts/entrysweep.ts app/test/entrysweep.spec.ts app/test/entrysweep/checks.ts app/test/entrysweep/gen.ts app/test/entrysweep/runner.ts tests/golden/entrysweep-known.yaml; do
  [[ -f "$here/../$f" ]] || fail "R953: $f is missing"
done
printf '  entrysweep NEW home line: sq bksp [b6]: y\n' > "$tmp/st4.log"; stage_findings "$tmp/st4.log" >/dev/null || fail "R953: a NEW entrysweep line is not a stage finding"
printf '  entrysweep NOW PASSING home line: sq bksp [b6]: y\n' > "$tmp/st5.log"; stage_findings "$tmp/st5.log" >/dev/null || fail "R953: a NOW PASSING entrysweep line is not a stage finding"
printf '  entrysweep known (F500) home line: sq bksp [b6]: y\n' > "$tmp/st6.log"; stage_findings "$tmp/st6.log" >/dev/null && fail "R953: a known entrysweep line is a stage finding"
printf '%s\n' app/src/units/open.ts app/src/units/build.ts | golden_selected || fail "A277: a diff with one closure file and one outside does not plan the golden check"
for f in engine/giac/x.patch tests/golden/x.yaml find/x.yaml tools/find-index/x.mjs app/src/units/x.yaml app/src/units/x.json app/src/input/x.yaml app/src/input/x.json; do
  printf '%s\n' "$f" | golden_selected || fail "A277: a diff touching only $f does not plan the golden check"
done
# a GOLDEN_CLOSURE_LIST given is the closure (the pipeline's one walk per plan)
GOLDEN_CLOSURE_LIST=$'app/src/units/open.ts' bash -c 'source "$1"; printf "%s\n" app/src/units/open.ts | golden_selected' _ "$here/pipeline-lib.sh" || fail "A277: GOLDEN_CLOSURE_LIST is not read"
# the tool failing plans golden for the folders (never a silent skip), and says so
ft="$tmp/fakelib"; mkdir -p "$ft/scripts" "$ft/tools"; cp "$here/pipeline-lib.sh" "$ft/scripts/"; echo 'process.exit(3);' > "$ft/tools/golden-closure.mjs"
out="$(bash -c 'source "$1"; printf "%s\n" app/src/units/open.ts | golden_selected' _ "$ft/scripts/pipeline-lib.sh" 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'golden-closure.mjs failed' <<<"$out" || fail "A277: a failing closure tool does not plan golden loudly (rc $rc): $out"
# an alias or a bare path into app/src makes the walk fail loudly; a relative path and a package do not
ct="$tmp/closure"; mkdir -p "$ct/app/src/sub"
echo 'export const y = 1;' > "$ct/app/src/y.ts"; echo 'export const z = 1;' > "$ct/app/src/sub/z.ts"
closure_in() { printf '%s\n' "$1" > "$ct/app/src/a.ts"; GOLDEN_CLOSURE_ROOT="$ct" node "$here/../tools/golden-closure.mjs" app/src/a.ts 2>&1; }
for imp in 'import { y } from "@/y.ts";' 'import { y } from "~/y.ts";' 'import { y } from "src/y.ts";' 'import { y } from "app/src/y.ts";' 'import { z } from "sub/z.ts";' 'const m = await import("@/y.ts");' 'import "@/y.ts";' 'export { y } from "@/y.ts";'; do
  out="$(closure_in "$imp")"; rc=$?
  [[ $rc -ne 0 ]] && grep -q 'alias or bare path into app/src' <<<"$out" || fail "A277: the closure tool accepts '$imp' (rc $rc): $out"
done
for imp in 'import { y } from "./y.ts";' 'import { z } from "./sub/z.ts";' 'import { MathfieldElement } from "mathlive";' 'import { readFileSync } from "node:fs";' 'import { x } from "@capacitor/clipboard";'; do
  out="$(closure_in "$imp")"; rc=$?
  [[ $rc -eq 0 ]] || fail "A277: the closure tool refuses '$imp' (rc $rc): $out"
done
# A277f1: what golden starts as a child process (engine.ts: tools/giac-regress/run.mjs, tests/engine/*) and the data those read plan golden;
# G323 #1044 changed only tools/giac-regress/n62-check.cas and merged without golden
for f in tools/giac-regress/n62-check.cas tools/giac-regress/run.mjs tools/giac-regress/export.mjs tools/giac-regress/lines.mjs; do
  printf '%s\n' "$f" | golden_selected || fail "A277f1: a diff touching only $f (golden runs it as a child process) does not plan the golden check"
done
kids="$(node "$here/../tools/golden-closure.mjs" --children)" || fail "A277f1: golden-closure.mjs --children failed"
for f in tools/giac-regress/run.mjs tools/giac-regress/ tests/engine/regress-fresh.mjs tests/engine/patch-canary.ts tools/probes/giac-check.mjs spec/keyboard.yaml; do
  grep -qxF "$f" <<<"$kids" || fail "A277f1: golden-closure.mjs --children misses $f"
done
miss="$(while IFS= read -r f; do git -C "$here/.." check-ignore -q "$f" && continue; printf '%s\n' "$f" | GOLDEN_CLOSURE_LIST="$clo" golden_selected || printf '%s ' "$f"; done <<<"$kids")"
[[ -z "$miss" ]] || fail "A277f1: what the golden gate starts or reads by a path does not plan golden (GOLDEN_RE): $miss"
# the scan on a made-up tree: a spawned script, its import, its folder read by a computed name, a folder of computed scripts
cs="$tmp/children"; mkdir -p "$cs/app" "$cs/tools/x" "$cs/tests/y"
printf 'import { spawnSync } from "node:child_process";\nspawnSync(process.execPath, [`${root}tools/x/run.mjs`]);\nfor (const f of L) spawnSync(process.execPath, [`${root}tests/y/${f}`]);\n' > "$cs/app/a.ts"
printf 'import { readFileSync } from "node:fs";\nimport { g } from "./lib.mjs";\nreadFileSync(new URL(f, import.meta.url));\n' > "$cs/tools/x/run.mjs"
echo 'export const g = 1;' > "$cs/tools/x/lib.mjs"; echo 'import "../../tools/x/data.mjs";' > "$cs/tests/y/t.mjs"; echo '' > "$cs/tools/x/data.mjs"
out="$(GOLDEN_CLOSURE_ROOT="$cs" node "$here/../tools/golden-closure.mjs" --children app/a.ts 2>&1)"
[[ "$out" == $'tests/y/\ntests/y/t.mjs\ntools/x/\ntools/x/data.mjs\ntools/x/lib.mjs\ntools/x/run.mjs' ]] || fail "A277f1: golden-closure.mjs --children on a made-up tree: $out"
# A25 item 5: a stage line NEW / NOW PASSING / CHANGED / GONE fails the engine stages even at exit 0
printf 'x\n  sweep NOW PASSING a1: remove it\nSWEEP PASSED: 1\n' > "$tmp/st1.log"; printf '  seq known y\nSEQ PASSED: 1\n' > "$tmp/st2.log"
stage_findings "$tmp/st1.log" >/dev/null || fail "A25: a NOW PASSING stage line is not a finding"
stage_findings "$tmp/st2.log" >/dev/null && fail "A25: a known stage line is a finding"
# A25 item 5, behaviour: a sandbox whose sweep prints NOW PASSING (exit 0) fails the checks once golden runs
s5="$tmp/s5"; mkdir -p "$s5/bin" "$s5/tools" "$s5/docs/shifts" "$s5/app/scripts"; git init -q -b main "$s5"
cp "$sb/tools/devlock.sh" "$s5/tools/"; : > "$s5/docs/shifts/brief.md"; echo t > "$s5/app/keep"
for st in "${ENGINE_STAGES[@]}"; do echo 'console.log("fine");' > "$s5/app/scripts/$st.ts"; done
echo 'console.log("  sweep NOW PASSING g1: remove it from sweep-known.yaml"); console.log("SWEEP PASSED: 1 runs");' > "$s5/app/scripts/sweep.ts"
cp "$sb/bin/claude" "$s5/bin/"; printf '#!/bin/sh\n[ "$1" = ci ] && { mkdir -p node_modules/x; exit 0; }\nexit 0\n' > "$s5/bin/npm"; chmod +x "$s5/bin/"*
git -C "$s5" add -A; gc "$s5" init; git -C "$s5" branch phase-1
out="$(cd "$s5" && PATH="$s5/bin:$PATH" GIAC_OUT="$s5/engine" "$script" ron "sandbox task" --id T5 --branch p1/t5 --checks golden 2>&1)"
grep -q '^RESULT #1 T5: NOT MERGED' <<<"$out" || fail "A25: a NOW PASSING sweep line does not fail the pipeline's checks: $out"
grep -qs 'sweep NOW PASSING' "$s5"/.tasks/*/fail-0.txt || fail "A25: the failing stage is not in the fix round's input"

# A37: the flake census: a dry run plans it; flaky_items lists only tests that failed in some runs; head_is notices a moved HEAD
out="$("$script" flakes 3 --dry-run 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A37: flakes --dry-run: exit $rc: $out"
for want in 'host-cpu' 'HEAD must still be' 'FLAKES 3: ABORTED (HEAD moved)' 'FLAKES 3: vitest <k> of 5 runs clean, e2e <k> of 5, flaky: <ids or none>' '.tasks/flakes-'; do
  grep -qF -- "$want" <<<"$out" || fail "A37: flakes --dry-run does not print '$want': $out"
done
printf 'a.test.ts\tone\nb.test.ts\ttwo\n' > "$tmp/i1"; printf 'a.test.ts\tone\n' > "$tmp/i2"; : > "$tmp/i3"
[[ "$(flaky_items 3 "$tmp/i1" "$tmp/i2" "$tmp/i3")" == $'2/3\ta.test.ts\tone\n1/3\tb.test.ts\ttwo' || "$(flaky_items 3 "$tmp/i1" "$tmp/i2" "$tmp/i3")" == $'1/3\tb.test.ts\ttwo\n2/3\ta.test.ts\tone' ]] || fail "A37: flaky_items: $(flaky_items 3 "$tmp/i1" "$tmp/i2" "$tmp/i3")"
[[ -z "$(flaky_items 2 "$tmp/i1" "$tmp/i1")" ]] || fail "A37: a test failing in every run is called flaky"
[[ -z "$(flaky_items 2 "$tmp/i3" "$tmp/i3")" ]] || fail "A37: no failures gives flaky items"
head_is "$tmp/heads-wt" "$det" || fail "A37: head_is refuses the current HEAD"
gc "$tmp/heads-wt" moved; head_is "$tmp/heads-wt" "$det" && fail "A37: head_is accepts a moved HEAD"
grep -q 'head_is "$integ" "$sha"' "$here/pipeline.sh" || fail "A37: pipeline.sh does not check HEAD between runs"

# A37, behaviour: a sandbox runs the real census with fake vitest/e2e commands (vitest fails in runs 2 and 4; e2e is clean)
fk="$tmp/fk"; mkdir -p "$fk/bin" "$fk/tools" "$fk/docs/shifts" "$fk/app/scripts" "$fk/app/node_modules/x"; git init -q -b main "$fk"
cp "$sb/tools/devlock.sh" "$fk/tools/"; cp "$sb/bin/npm" "$fk/bin/"; cp "$here/../app/scripts/pipeline-logs.ts" "$fk/app/scripts/"; : > "$fk/docs/shifts/brief.md"; echo t > "$fk/tracked"
git -C "$fk" add -A; gc "$fk" init; git -C "$fk" branch phase-1
cat > "$fk/fakev.sh" <<STUB
#!/bin/sh
k=\$(( \$(cat "$fk/cnt" 2>/dev/null || echo 0) + 1 )); echo \$k > "$fk/cnt"
[ -z "\$FAKE_MOVE" ] || { [ \$k -ne 2 ] || git -c user.name=t -c user.email=t@t commit -q --allow-empty -m move; }
if [ \$k -eq 2 ] || [ \$k -eq 4 ]; then echo " FAIL  src/a.test.ts > suite > case one"; echo " FAIL  src/a.test.ts > suite > case one"; echo " FAIL  src/b.test.ts [ src/b.test.ts ]"; exit 1; fi
exit 0
STUB
printf '#!/bin/sh\nexit 0\n' > "$fk/faked.sh"; chmod +x "$fk/fakev.sh" "$fk/faked.sh"
fkrun() { (cd "$fk" && PATH="$fk/bin:$PATH" GIAC_OUT="$fk/engine" N62_FLAKES_VITEST="$1" N62_FLAKES_E2E="$fk/faked.sh" "$script" flakes 7 2>&1); }
out="$(fkrun "$fk/fakev.sh")"
want='FLAKES 7: vitest 3 of 5 runs clean, e2e 5 of 5, flaky: src/a.test.ts: suite > case one (vitest 2/5), src/b.test.ts (vitest 2/5)'
grep -qF -- "$want" <<<"$out" || fail "A37: the census line is not '$want': $out"
grep -qF -- "$want" "$fk/.coord/log.md" || fail "A37: the log lacks the FLAKES line"
f7="$(ls "$fk"/.tasks/flakes-*.md 2>/dev/null | head -n1)"
[[ -n "$f7" ]] && grep -q "src/a.test.ts suite > case one" "$f7" && grep -q '^| 5 |' "$f7" || fail "A37: .tasks/flakes-<date>.md is missing or lacks the test and the per-run load rows"
rm -rf "$fk/.tasks"/flakes-*; echo 0 > "$fk/cnt"
out="$(FAKE_MOVE=1 fkrun "git -C $fk/.claude/worktrees/phase-1 -c user.name=t -c user.email=t@t commit -q --allow-empty -m move; true")"
grep -q 'FLAKES 7: ABORTED (HEAD moved during run 1' <<<"$out" || fail "A37/A54: a HEAD that moves during a run does not abort the census: $out"
# one title twice in one run's file counts once; a failure in 1 of 2 runs is flaky, not always failing
printf 'a\tt\na\tt\n' > "$tmp/d1"; : > "$tmp/d2"
[[ "$(flaky_items 2 "$tmp/d1" "$tmp/d2")" == $'1/2\ta\tt' ]] || fail "A37: a duplicate line in one run counts twice"
[[ -z "$(flaky_items 2 "$tmp/d1" "$tmp/d1")" ]] || fail "A37: a duplicate line in two runs is not always failing"

# A273: `nightly <n>` runs each family tool (NIGHTLY_TOOLS) once under host-cpu and logs one NIGHTLY line per tool; a failing tool is a
# FAILED line and the step goes on; a busy host-cpu is SKIPPED. Sandbox with fake sweep.ts, casback.ts, viewsweep.ts (G805) and unitsweep.ts (G800) and entrysweep.ts (R953) in the phase-1 tree.
out="$("$script" nightly 3 --dry-run 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "A273: nightly --dry-run: exit $rc: $out"
for want in 'host-cpu' 'sweep' 'casback' '--nightly' '.tasks/nightly-' '1200 s' 'NIGHTLY 3 <tool>: <runs> runs, <known> known, <new> new (seed <s>)' 'NIGHTLY 3: SKIPPED (host-cpu)'; do
  grep -qF -- "$want" <<<"$out" || fail "A273: nightly --dry-run does not print '$want': $out"
done
# A291: the entry sweep is first (a night without it does not count for the beta bar); the other four keep their order after it
[[ "${NIGHTLY_TOOLS[*]%%:*}" == "entrysweep sweep casback viewsweep unitsweep" ]] || fail "A291: NIGHTLY_TOOLS is not entrysweep, sweep, casback, viewsweep, unitsweep: ${NIGHTLY_TOOLS[*]%%:*}"
grep -qF 'DRY RUN: nightly step 3: entrysweep sweep casback viewsweep unitsweep (in this order) ' <<<"$out" && [[ "$(grep -m1 '^2\. ' <<<"$out")" == *'node scripts/entrysweep.ts --nightly) = entrysweep'* ]] || fail "A291: nightly --dry-run does not list entrysweep first: $out"
nt="$tmp/nt"; mkdir -p "$nt/tools" "$nt/docs/shifts" "$nt/app/scripts" "$nt/app/node_modules/x"; git init -q -b main "$nt"
cp "$sb/tools/devlock.sh" "$nt/tools/"; : > "$nt/docs/shifts/brief.md"; echo t > "$nt/tracked"
cat > "$nt/app/scripts/sweep.ts" <<'STUB'
import { appendFileSync } from "node:fs";
appendFileSync(process.env["NT_CALLS"] ?? "/dev/null", `sweep ${process.argv.slice(2).join(" ")} in ${process.cwd()} giac ${process.env["GIAC_OUT"]}\n`);
if (process.env["NT_SWEEP"] === "crash") { console.log("TypeError: boom"); console.log("  at x"); process.exit(1); }
if (process.env["NT_SWEEP"] === "silent") process.exit(0);
if (process.env["NT_SWEEP"] === "hang") await new Promise((r) => setTimeout(r, 60_000));
console.log("SWEEP SEED 42 (repeat: node scripts/sweep.ts --nightly --seed 42 --count 25000)");
console.log("FINDING angle 12 \\frac{1}{x} [mark]: shown = but wrong");
console.log("SWEEP NIGHTLY: 3 failures (1 not in the known files, 0 nightly rows now passing); 25000 runs of 25000 trees (seed 42): 20000 numbers judged, total 9.0 s; 0.4 s per 1,000 trees; report /x/sweep-42.md");
STUB
cat > "$nt/app/scripts/casback.ts" <<'STUB'
import { appendFileSync } from "node:fs";
appendFileSync(process.env["NT_CALLS"] ?? "/dev/null", `casback ${process.argv.slice(2).join(" ")} in ${process.cwd()} giac ${process.env["GIAC_OUT"]}\n`);
console.log("known (G798) det(c*A) [law]: x");
console.log("known (G799) inv [law]: y");
console.log("CASBACK NIGHTLY: 1200 questions and 60 laws (seed 9): 1100 checked, 160 skipped as not checkable, 2 failed, total 4.0 s; 0 new");
STUB
# G805: viewsweep's nightly line as viewsweep.ts prints it (viewsweep-crash.test.ts feeds the real one to nightly_counts)
cat > "$nt/app/scripts/viewsweep.ts" <<'STUB'
import { appendFileSync } from "node:fs";
appendFileSync(process.env["NT_CALLS"] ?? "/dev/null", `viewsweep ${process.argv.slice(2).join(" ")} in ${process.cwd()} giac ${process.env["GIAC_OUT"]}\n`);
console.log("known (G94) rad home 1 x [crash]: z");
console.log("FINDING rad cas 0.3 \\sin\\left(x\\right) [mark]: w");
console.log("VIEWSWEEP NIGHTLY: 3 failures (2 not in the known files); 1180 runs (comparisons) of 600 expressions (seed 20417), total 400.0 s; 3 engine restarts, 90000 Giac calls, heap up to 300 MB");
STUB
# G800: unitsweep's nightly line as unitsweep.ts prints it
cat > "$nt/app/scripts/unitsweep.ts" <<'STUB'
import { appendFileSync } from "node:fs";
appendFileSync(process.env["NT_CALLS"] ?? "/dev/null", `unitsweep ${process.argv.slice(2).join(" ")} in ${process.cwd()} giac ${process.env["GIAC_OUT"]}\n`);
console.log("UNITSWEEP SEED 31 (repeat: node scripts/unitsweep.ts --nightly --seed 31 --count 2000)");
console.log("FINDING PFX 12 pasupm(4.7,0.1)*{k:m} [form]: v");
console.log("UNITSWEEP NIGHTLY: 2 failures (1 not in the known files); 11000 runs of 2000 cases (seed 31), 30.0 s");
STUB
# R953: entrysweep's nightly lines as entrysweep.ts prints them
cat > "$nt/app/scripts/entrysweep.ts" <<'STUB'
import { appendFileSync } from "node:fs";
appendFileSync(process.env["NT_CALLS"] ?? "/dev/null", `entrysweep ${process.argv.slice(2).join(" ")} in ${process.cwd()} giac ${process.env["GIAC_OUT"]}\n`);
if (process.env["NT_ENTRY"] === "crash") { console.log("Error: no dev server"); process.exit(1); }
console.log("FINDING home textbook: d5 sq bksp [b6]: u");
console.log("  entrysweep NEW home textbook: d5 sq bksp [b6]: u");
console.log("entrysweep: 480 runs, 3 known, 1 new (seed 77)");
console.log("ENTRYSWEEP NIGHTLY: 4 failures (1 not in the known files); 480 runs of 5000 sequences (seed 77), 600.2 s");
STUB
# G805: viewsweep runs at the count NIGHTLY_TOOLS gives it (a whole run at its default 600 passes the 1200 s limit), after --nightly
vs_count="$(printf '%s\n' "${NIGHTLY_TOOLS[@]}" | sed -n 's/^viewsweep:scripts\/viewsweep\.ts --count \([0-9][0-9]*\)$/\1/p')"
[[ -n "$vs_count" && "$vs_count" -lt 600 ]] || fail "G805: NIGHTLY_TOOLS does not run viewsweep with a --count under 600: ${NIGHTLY_TOOLS[*]}"
grep -qF "node scripts/viewsweep.ts --nightly --count $vs_count) = viewsweep" <<<"$("$script" nightly 3 --dry-run 2>&1)" || fail "G805: the nightly dry run does not show viewsweep's --count"
git -C "$nt" add -A; gc "$nt" init; git -C "$nt" branch phase-1
ntrun() { (cd "$nt" && PATH="$sb/bin:$PATH" GIAC_OUT="$nt/engine" NT_CALLS="$nt/calls" N62_NIGHTLY_WAIT=2 "$@" "$script" nightly 7 2>&1); }
out="$(ntrun env)"; rc=$?
[[ $rc -eq 0 ]] || fail "A273: nightly: exit $rc: $out"
for want in 'NIGHTLY 7 sweep: 25000 runs, 2 known, 1 new (seed 42)' 'NIGHTLY 7 casback: 1100 runs, 2 known, 0 new (seed 9)' 'NIGHTLY 7 viewsweep: 1180 runs, 1 known, 2 new (seed 20417)' 'NIGHTLY 7 unitsweep: 11000 runs, 1 known, 1 new (seed 31)' 'NIGHTLY 7 entrysweep: 480 runs, 3 known, 1 new (seed 77)'; do
  grep -qF -- "$want" "$nt/.coord/log.md" || fail "A273: the log lacks '$want': $(cat "$nt/.coord/log.md")"
  grep -qF -- "$want" <<<"$out" || fail "A273: the RESULT line lacks '$want': $out"
done
[[ "$(wc -l < "$nt/calls")" -eq 5 && "$(grep -c '^entrysweep --nightly in .*/app giac ' "$nt/calls")" -eq 1 && "$(grep -c '^unitsweep --nightly in .*/app giac ' "$nt/calls")" -eq 1 && "$(grep -c '^sweep --nightly in .*/app giac ' "$nt/calls")" -eq 1 && "$(grep -c '^casback --nightly in .*/app giac ' "$nt/calls")" -eq 1 && "$(grep -c "^viewsweep --nightly --count $vs_count in .*/app giac " "$nt/calls")" -eq 1 ]] || fail "A273: each tool is not run once with --nightly in the phase-1 tree's app: $(cat "$nt/calls")"
grep -q "giac $nt/engine\$" <<<"$(head -n1 "$nt/calls")" || fail "A273: the tools do not get the shared GIAC_OUT: $(cat "$nt/calls")"
nrep="$(ls "$nt"/.tasks/nightly-*-7.md 2>/dev/null | head -n1)"
[[ -n "$nrep" ]] && grep -q 'FINDING angle 12' "$nrep" && ! grep -q 'known (G79' "$nrep" || fail "A273: .tasks/nightly-<date>-7.md is missing or does not hold the findings that are not known rows: $(cat "$nrep" 2>/dev/null)"
# a tool that exits non-zero, one that prints no summary, one that hangs past its timeout: FAILED (first line), the other tool still runs
rm -f "$nt/calls" "$nt/.coord/log.md"
out="$(ntrun env NT_SWEEP=crash)"
grep -qF 'NIGHTLY 7 sweep: FAILED (TypeError: boom)' "$nt/.coord/log.md" && grep -qF 'NIGHTLY 7 casback: 1100 runs, 2 known, 0 new (seed 9)' "$nt/.coord/log.md" || fail "A273: a crashing sweep is not FAILED with its first line, or casback did not run: $(cat "$nt/.coord/log.md")"
rm -f "$nt/.coord/log.md"; out="$(ntrun env NT_SWEEP=silent)"
grep -qE 'NIGHTLY 7 sweep: FAILED \(' "$nt/.coord/log.md" && grep -q 'NIGHTLY 7 casback: 1100 runs' "$nt/.coord/log.md" || fail "A273: a tool with no summary is not FAILED: $(cat "$nt/.coord/log.md")"
rm -f "$nt/.coord/log.md"; out="$(ntrun env NT_SWEEP=hang N62_NIGHTLY_TIMEOUT=2)"
grep -qE 'NIGHTLY 7 sweep: FAILED \(.*timed out' "$nt/.coord/log.md" && grep -q 'NIGHTLY 7 casback: 1100 runs' "$nt/.coord/log.md" || fail "A273: a hanging tool is not FAILED (timed out): $(cat "$nt/.coord/log.md")"
rm -f "$nt/.coord/log.md"; out="$(ntrun env NT_ENTRY=crash)"
grep -qF 'NIGHTLY 7 entrysweep: FAILED (Error: no dev server)' "$nt/.coord/log.md" && grep -q 'NIGHTLY 7 sweep: 25000 runs' "$nt/.coord/log.md" && grep -q 'NIGHTLY 7 unitsweep: 11000 runs' "$nt/.coord/log.md" || fail "A291: a FAILED entrysweep does not let the step go on: $(cat "$nt/.coord/log.md")"
# A291: host-cpu is got once, then busy past the wait: the entry sweep has run and logged before the SKIPPED line
printf '#!/bin/sh\n[ "$1" = acquire ] || exit 0\n[ ! -e "%s/taken" ] || exit 1\n: > "%s/taken"\n' "$nt" "$nt" > "$nt/tools/devlock.sh"
rm -f "$nt/.coord/log.md" "$nt/calls"; out="$(ntrun env)"; rc=$?
got="$(grep -oE 'NIGHTLY 7( [a-z]+)?: (SKIPPED|[0-9]+ runs)' "$nt/.coord/log.md" | paste -sd'|' -)"
[[ $rc -eq 0 && "$got" == 'NIGHTLY 7 entrysweep: 480 runs|NIGHTLY 7: SKIPPED' ]] || fail "A291: a host-cpu wait that fails before the second tool does not leave entrysweep's line, then SKIPPED (rc $rc): $(cat "$nt/.coord/log.md")"
printf '#!/bin/sh\nexit 1\n' > "$nt/tools/devlock.sh"   # every acquire fails: host-cpu is busy past the wait
rm -f "$nt/.coord/log.md" "$nt/calls"; out="$(ntrun env)"; rc=$?
grep -qF 'NIGHTLY 7: SKIPPED (host-cpu)' "$nt/.coord/log.md" && [[ $rc -eq 0 && ! -e "$nt/calls" ]] || fail "A273: a busy host-cpu is not SKIPPED (rc $rc, calls $(cat "$nt/calls" 2>/dev/null)): $(cat "$nt/.coord/log.md")"
grep -qF 'N62_NIGHTLY_TIMEOUT:-1200' "$here/pipeline.sh" && grep -qF 'timeout -k 60 "$2" node "$3" --nightly' "$here/pipeline.sh" || fail "A273: the tools have no 20-minute timeout -k 60"
grep -q '^NIGHTLY_TOOLS=(entrysweep:scripts/entrysweep.ts sweep:scripts/sweep.ts casback:scripts/casback.ts' "$here/pipeline-lib.sh" || fail "A273: pipeline-lib.sh lacks the NIGHTLY_TOOLS list"
# night.sh: the nightly step follows the device step of each pass (the A41 test's sequence holds it too)
out="$(N62_NIGHT_REPLIES="$tmp/replies" N62_NIGHT_NOW=22:00 "$here/night.sh" --dry-run --max-steps 20 2>&1)"
seq="$(grep -E '^[0-9:]+ run: ' <<<"$out" | sed -E 's/^[0-9:]+ run: //')"
want=$'scripts/pipeline.sh pass 7 "A1" "none"\nscripts/pipeline.sh device 7\nscripts/pipeline.sh nightly 7\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh device 8\nscripts/pipeline.sh nightly 8\nscripts/pipeline.sh ron "R1" --model sonnet --audit-model auto'
[[ "$seq" == "$want" ]] || fail "A273: the run sequence is not pass, device, nightly per pass: $seq"

# A36: red-first: a package that says its tests fail on phase-1 must have a new test that fails there
rf="$tmp/rf"; mkdir -p "$rf/app" "$rf/tests/golden"; git init -q -b phase-1 "$rf"; echo 1 > "$rf/app/code.txt"; printf -- '- id: old\n' > "$rf/tests/golden/g2.yaml"; cp "$rf/tests/golden/g2.yaml" "$rf/tests/golden/home.yaml"
git -C "$rf" add -A; gc "$rf" base
git -C "$rf" checkout -q -b p1/pass; echo 'it("a", () => expect(1).toBe(1)); // PASSES' > "$rf/app/a.test.ts"; git -C "$rf" add -A; gc "$rf" t
git -C "$rf" checkout -q -b p1/fail phase-1; echo 'it("b", () => expect(1).toBe(2)); // FAILS-ON-OLD' > "$rf/app/b.test.ts"; git -C "$rf" add -A; gc "$rf" t
git -C "$rf" checkout -q -b p1/none phase-1; echo 2 > "$rf/app/code.txt"; git -C "$rf" add -A; gc "$rf" t
git -C "$rf" checkout -q -b p1/crash phase-1; echo 'it("c", () => expect(1).toBe(1)); // CRASHES' > "$rf/app/c.test.ts"; git -C "$rf" add -A; gc "$rf" t
git -C "$rf" checkout -q -b p1/g2 phase-1; printf -- '- id: old\n- id: newcase\n' > "$rf/tests/golden/g2.yaml"; git -C "$rf" add -A; gc "$rf" t
git -C "$rf" checkout -q -b p1/home phase-1; printf -- '- id: old\n- id: newcase\n' > "$rf/tests/golden/home.yaml"; git -C "$rf" add -A; gc "$rf" t; git -C "$rf" checkout -q phase-1
printf '#!/bin/sh\ngrep -q FAILS-ON-OLD "$@" && { echo " Test Files  1 failed (1)"; echo "      Tests  1 failed (1)"; exit 1; }\ngrep -q CRASHES "$@" && { echo "Error: cannot import"; exit 1; }\nexit 0\n' > "$tmp/fakevitest.sh"
printf '#!/bin/sh\n[ "$ONLY" = home ] && [ -z "$GOLDEN_PASSES" ] && { [ -n "$GOLDEN_OTHER" ] && { echo "FAIL home: 12/13 match"; echo "  home other: got 1, expect 2"; echo "GOLDEN GATE FAILED"; exit 1; }; echo "FAIL home: 12/13 match"; echo "  home other: got 1, expect 2"; echo "  home newcase: got 1, expect 2"; echo "GOLDEN GATE FAILED"; exit 1; }\necho "ran ONLY=$ONLY" > "%s/golden-ran"; exit 0\n' "$tmp" > "$tmp/fakegolden.sh"; chmod +x "$tmp/fakevitest.sh" "$tmp/fakegolden.sh"
printf 'X, A1: tests failing on phase-1\n' > "$tmp/spec-red"; printf 'X, T1: a measurement\n' > "$tmp/spec-plain"
rfwt() { git -C "$rf" worktree add -q "$tmp/rfwt-${1#p1/}" "$1" 2>/dev/null; echo "$tmp/rfwt-${1#p1/}"; }
noscratch() { [[ "$(git -C "$rf" worktree list | wc -l)" -eq "$(( $(ls -d "$tmp"/rfwt-* 2>/dev/null | wc -l) + 1 ))" ]] || fail "A36: $1: a scratch worktree is left"; }
export N62_REDFIRST_VITEST="$tmp/fakevitest.sh" N62_REDFIRST_GOLDEN="$tmp/fakegolden.sh"
w="$(rfwt p1/pass)"; out="$(red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" && fail "A36: a test passing on phase-1 passes the stage"
grep -q 'every new test passes on phase-1' <<<"$out" || fail "A36: no reason for a passing test: $out"; noscratch passing
red_first "$w" "$tmp/spec-plain" "$tmp/eng" "$tmp/rf.log" >/dev/null || fail "A36: a package without the claim does not skip"; noscratch plain
w="$(rfwt p1/fail)"; red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log" >/dev/null || fail "A36: a test failing on phase-1 is refused"; noscratch failing
w="$(rfwt p1/none)"; red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log" >/dev/null || fail "A36: a branch with no test files does not skip"; noscratch none
# a crash without failed tests is a stage error, not red
w="$(rfwt p1/crash)"; out="$(red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" && fail "A36: a vitest crash counts as red"
grep -q 'stage error' <<<"$out" || fail "A36: a vitest crash is not a stage error: $out"; noscratch crash
# golden: a case id in a stage file runs that stage (ONLY=home) and a failing id is red; g2.yaml has no stage and is skipped
w="$(rfwt p1/home)"; red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log" >/dev/null || fail "A36: a golden case failing on phase-1 is refused"; noscratch golden-red
out="$(GOLDEN_PASSES=1 red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" && fail "A36: a golden case passing on phase-1 passes the stage"
out="$(GOLDEN_OTHER=1 red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" && fail "A36: another case failing while the new one passes counts as red"
grep -q 'every new test passes on phase-1' <<<"$out" || fail "A36: no reason when only another golden case fails: $out"
grep -q 'ONLY=home' "$tmp/golden-ran" || fail "A36: the golden stage run is not ONLY=home"; noscratch golden-green
rm -f "$tmp/golden-ran"; w="$(rfwt p1/g2)"; red_first "$w" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log" >/dev/null || fail "A36: a g2.yaml case does not skip"
[[ ! -e "$tmp/golden-ran" ]] || fail "A36: g2.yaml ran a golden stage"; noscratch g2
unset N62_REDFIRST_VITEST N62_REDFIRST_GOLDEN
red_first_wanted "$tmp/spec-red" && ! red_first_wanted "$tmp/spec-plain" || fail "A36: red_first_wanted"
# want_checks: redfirst only when the spec says so (the real function, extracted)
eval "$(sed -n '/^want_checks() {/,/^}/p' "$here/pipeline.sh")"
changed() { echo docs/x.md; }; checks=auto
spec_file="$tmp/spec-red"; [[ ",$(want_checks)," == *,redfirst,* ]] || fail "A36: want_checks lacks redfirst for a package that says so"
spec_file="$tmp/spec-plain"; [[ ",$(want_checks)," != *,redfirst,* ]] || fail "A36: want_checks has redfirst without the claim"
# A71: "fail on the stock build": the same stage on phase-1's code with the stock engine (GIAC_OUT of the stock build); the log says which engine ran
git -C "$rf" checkout -q -b p1/vgiac phase-1; echo 'expect(1).toBe(2); // FAILS-ON-OLD reads GIAC_OUT' > "$rf/app/d.test.ts"; git -C "$rf" add -A; gc "$rf" t; git -C "$rf" checkout -q phase-1
git -C "$rf" checkout -q -b p1/vnode phase-1; printf 'import { nodeHost } from "./engine/nodeGiac.ts";\nexpect(1).toBe(2); // FAILS-ON-OLD\n' > "$rf/app/e.test.ts"; git -C "$rf" add -A; gc "$rf" t; git -C "$rf" checkout -q phase-1
printf 'X, A2: tests that fail on the stock build\n' > "$tmp/spec-stock"
printf '#!/bin/sh\necho "GIAC_OUT=$GIAC_OUT" > "%s/vitest-ran"\ngrep -q FAILS-ON-OLD "$@" && { echo " Test Files  1 failed (1)"; echo "      Tests  1 failed (1)"; exit 1; }\nexit 0\n' "$tmp" > "$tmp/fakevitest-env.sh"
printf '#!/bin/sh\necho "GIAC_OUT=$GIAC_OUT ONLY=$ONLY" > "%s/golden-ran"\ncase "$GIAC_OUT" in *stock*) echo "FAIL home: 12/13 match"; echo "  home newcase: got 1, expect 2"; echo "GOLDEN GATE FAILED"; exit 1;; esac\nexit 0\n' "$tmp" > "$tmp/fakegolden-env.sh"
chmod +x "$tmp/fakevitest-env.sh" "$tmp/fakegolden-env.sh"
red_first_wanted "$tmp/spec-stock" && red_first_stock_wanted "$tmp/spec-stock" && ! red_first_stock_wanted "$tmp/spec-red" && ! red_first_stock_wanted "$tmp/spec-plain" || fail "A71: red_first_stock_wanted / red_first_wanted do not know 'fail on the stock build'"
export N62_REDFIRST_VITEST="$tmp/fakevitest-env.sh" N62_REDFIRST_GOLDEN="$tmp/fakegolden-env.sh"
mkdir -p "$tmp/stock-eng" "$tmp/patched-eng"
rm -f "$tmp/golden-ran"; w="$(rfwt p1/home)"
red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A71: a golden case failing on the stock engine is refused"
grep -q "GIAC_OUT=$tmp/stock-eng ONLY=home" "$tmp/golden-ran" || fail "A71: the golden stage did not run with GIAC_OUT on the stock engine: $(cat "$tmp/golden-ran" 2>&1)"
grep -q "stock engine.*$tmp/stock-eng" "$tmp/rf.log" || fail "A71: the red-first log does not say the stock engine was used: $(head -n2 "$tmp/rf.log")"
noscratch stock-golden
out="$(red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/patched-eng")" && fail "A71: a golden case passing on the engine given as stock passes the stage"
grep -q 'every new test passes on the stock build' <<<"$out" || fail "A71: no 'every new test passes on the stock build': $out"; noscratch stock-green
out="$(red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log")" && fail "A71: a stock spec without a stock engine passes"
grep -q 'no stock engine' <<<"$out" || fail "A71: no reason for a missing stock engine: $out"; noscratch stock-missing
# the phase-1 claim is as before: phase-1's engine, 'on phase-1' in the reason
out="$(red_first "$w" "$tmp/spec-red" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng")" && fail "A71: a phase-1 spec used the stock engine (the golden case failed there)"
grep -q 'every new test passes on phase-1' <<<"$out" && grep -q "GIAC_OUT=$tmp/patched-eng " "$tmp/golden-ran" || fail "A71: a phase-1 spec does not run on phase-1's engine: $out"; noscratch stock-phase1
# vitest files: only those that read GIAC_OUT run, with the stock engine
rm -f "$tmp/vitest-ran"; w="$(rfwt p1/fail)"
red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A71: a branch whose only test does not read GIAC_OUT does not skip"
[[ ! -e "$tmp/vitest-ran" ]] || fail "A71: a vitest file that does not read GIAC_OUT ran in the stock check"; noscratch stock-vitest-skip
w="$(rfwt p1/vgiac)"; red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A71: a vitest file that reads GIAC_OUT and fails on the stock engine is refused"
grep -q "GIAC_OUT=$tmp/stock-eng" "$tmp/vitest-ran" || fail "A71: vitest ran without GIAC_OUT on the stock engine: $(cat "$tmp/vitest-ran" 2>&1)"; noscratch stock-vitest
# A71f2: a file that imports nodeGiac (the module that reads GIAC_OUT) without naming it also runs, on the stock engine
rm -f "$tmp/vitest-ran"; w="$(rfwt p1/vnode)"; red_first "$w" "$tmp/spec-stock" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A71f2: a vitest file that imports nodeGiac and fails on the stock engine is refused"
grep -q "GIAC_OUT=$tmp/stock-eng" "$tmp/vitest-ran" 2>/dev/null || fail "A71f2: the nodeGiac file did not run with GIAC_OUT on the stock engine: $(cat "$tmp/vitest-ran" 2>&1)"; noscratch stock-vitest-nodegiac
# A150: a phase-1 spec runs its vitest files on phase-1's engine (the eng argument), not on the caller's GIAC_OUT (the branch's own build)
rm -f "$tmp/vitest-ran"; w="$(rfwt p1/vgiac)"
GIAC_OUT="$tmp/caller-eng" red_first "$w" "$tmp/spec-red" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A150: a vitest file that reads GIAC_OUT and fails on phase-1's engine is refused"
grep -qx "GIAC_OUT=$tmp/patched-eng" "$tmp/vitest-ran" 2>/dev/null || fail "A150: a phase-1 spec's vitest run did not get phase-1's engine as GIAC_OUT: $(cat "$tmp/vitest-ran" 2>&1)"; noscratch p1-vitest-engine
rm -f "$tmp/vitest-ran"; w="$(rfwt p1/fail)"
GIAC_OUT="$tmp/caller-eng" red_first "$w" "$tmp/spec-red" "$tmp/patched-eng" "$tmp/rf.log" "$tmp/stock-eng" >/dev/null || fail "A150: a vitest file that does not read the engine, failing on phase-1, is refused"
[[ -e "$tmp/vitest-ran" ]] || fail "A150: a vitest file that does not read the engine did not run"; noscratch p1-vitest-noeng
unset N62_REDFIRST_VITEST N62_REDFIRST_GOLDEN
# the stock engine: built once per key by build-wasm.sh with GIAC_PATCHES=none, reused after, stamped
sk="$tmp/sk"; mkdir -p "$sk/tools" "$sk/engine/giac"; cp "$sb/tools/devlock.sh" "$sk/tools/"
cat > "$sk/engine/giac/build-wasm.sh" <<STUB
#!/bin/sh
[ "\$1" = stock-key ] && { echo ab71; exit 0; }
[ "\$GIAC_PATCHES" = none ] || exit 9
echo run >> "$sk/builds"; mkdir -p "\$GIAC_BUILD_OUT/stock-ab71" && echo wasm > "\$GIAC_BUILD_OUT/stock-ab71/giac.wasm"
STUB
chmod +x "$sk/engine/giac/build-wasm.sh"
mkdir -p "$sk/_out"
cd "$sk" && stock_engine_ensure "$sk" "$sk/_out" "$sk/build.log" || fail "A71: stock_engine_ensure failed: $engine_why"; cd - >/dev/null
[[ "$stock_dir" == "$sk/_out/stock-ab71" && -f "$stock_dir/giac.wasm" && "$(engine_stamp "$stock_dir")" == ab71 ]] || fail "A71: stock_engine_ensure gave '$stock_dir' without a stamped build"
cd "$sk" && stock_engine_ensure "$sk" "$sk/_out" "$sk/build.log" || fail "A71: the second stock_engine_ensure failed: $engine_why"; cd - >/dev/null
[[ "$(wc -l < "$sk/builds")" -eq 1 ]] || fail "A71: the stock engine was built $(wc -l < "$sk/builds") times, once expected"
grep -q 'GIAC_PATCHES=none' "$here/../engine/giac/build-wasm.sh" && GIAC_PATCHES=none "$here/../engine/giac/build-wasm.sh" stock-key | grep -qE '^[0-9a-f]{16}$' || fail "A71: build-wasm.sh has no GIAC_PATCHES=none or no stock-key"
[[ "$("$here/../engine/giac/build-wasm.sh" stock-key)" == "$(GIAC_PATCHES=none "$here/../engine/giac/build-wasm.sh" stock-key)" ]] || fail "A71: the stock key depends on GIAC_PATCHES"
# A71f1: the stock key follows wasm/ (api.cc) and ignores patches/
ek="$tmp/engine-key"; rm -rf "$ek"; mkdir -p "$ek" && cp -a "$here/../engine/giac/build-wasm.sh" "$here/../engine/giac/wasm" "$here/../engine/giac/patches" "$ek/"
k0="$("$ek/build-wasm.sh" stock-key)"; echo "// changed" >> "$ek/wasm/api.cc"; k1="$("$ek/build-wasm.sh" stock-key)"
[[ "$k0" != "$k1" ]] || fail "A71f1: the stock key did not change when wasm/api.cc changed"
echo "# changed" >> "$ek/patches/README.md"; echo "--- a" > "$ek/patches/9999-new.patch"; [[ "$("$ek/build-wasm.sh" stock-key)" == "$k1" ]] || fail "A71f1: the stock key changed when only patches/ changed"
# want_checks: redfirst for a spec that says the stock build, too
spec_file="$tmp/spec-stock"; [[ ",$(want_checks)," == *,redfirst,* ]] || fail "A71: want_checks lacks redfirst for a package that says 'fail on the stock build'"
grep -q 'stock_engine_ensure' "$here/pipeline.sh" || fail "A71: pipeline.sh does not build the stock engine"
# A67: red-first counts a changed vitest file only when its diff adds more test lines (it(/test() or assertion lines (expect(/assert)
# than it takes away; a file that only loosens or drops its asserts (R112, run #509) is not the package's red test
git -C "$rf" checkout -q phase-1; printf 'it("old", () => {\n  expect(f(1)).toBe(true);\n  expect(f(2)).toBe(false);\n});\n' > "$rf/app/l.test.ts"; git -C "$rf" add -A; gc "$rf" lbase
rfb() { git -C "$rf" checkout -q -b "$1" phase-1; }; rfc() { git -C "$rf" add -A; gc "$rf" t; git -C "$rf" checkout -q phase-1; }
loose='it("old, renamed", () => {\n  f(1); // was an expect\n  f(2);\n});\n'
rfb p1/loose; printf "$loose" > "$rf/app/l.test.ts"; mkdir -p "$rf/app/test"; echo 'test("e2e", () => expect(1).toBe(2));' > "$rf/app/test/x.spec.ts"; rfc
dropexp='it("old", () => {\n});\n'  # its asserts only removed
rfb p1/dropexp; printf "$dropexp" > "$rf/app/l.test.ts"; mkdir -p "$rf/app/test"; echo 'test("e2e", () => expect(1).toBe(2));' > "$rf/app/test/x.spec.ts"; rfc
rfb p1/loosemix; printf "$dropexp" > "$rf/app/l.test.ts"; echo 'it("m", () => expect(1).toBe(2)); // FAILS-ON-OLD' > "$rf/app/m.test.ts"; rfc
rfb p1/purerename; mkdir -p "$rf/app/sub"; git -C "$rf" mv app/l.test.ts app/sub/l2.test.ts; rfc
rfb p1/addexpect; printf 'it("old", () => {\n  expect(f(1)).toBe(true);\n  expect(f(2)).toBe(false);\n  expect(f(3)).toBe(true); // FAILS-ON-OLD\n});\n' > "$rf/app/l.test.ts"; rfc
rfb p1/addit; printf '  test("new", () => { f(3); }); // FAILS-ON-OLD\n' >> "$rf/app/l.test.ts"; rfc
rfb p1/tighten; printf 'it("old", () => {\n  expect(f(1)).toBe(true);\n  expect(f(2)).toBe(true); // FAILS-ON-OLD\n});\n' > "$rf/app/l.test.ts"; rfc
rfb p1/loosenin; printf 'it("old", () => {\n  expect(f(1)).toBe(true);\n  expect(f(2)).toBeDefined();\n});\n' > "$rf/app/l.test.ts"; rfc
rfb p1/renamed; mkdir -p "$rf/app/sub"; git -C "$rf" mv app/l.test.ts app/sub/l2.test.ts; printf 'it("old", () => {\n  expect(f(1)).toBe(true);\n  expect(f(2)).toBe(false);\n  expect(f(3)).toBe(true); // FAILS-ON-OLD\n});\n' > "$rf/app/sub/l2.test.ts"; rfc
printf '#!/bin/sh\necho "$@" > "%s/vitest-args"\ngrep -q FAILS-ON-OLD "$@" && { echo " Test Files  1 failed (1)"; echo "      Tests  1 failed (1)"; exit 1; }\nexit 0\n' "$tmp" > "$tmp/fakevitest-args.sh"; chmod +x "$tmp/fakevitest-args.sh"
export N62_REDFIRST_VITEST="$tmp/fakevitest-args.sh" N62_REDFIRST_GOLDEN="$tmp/fakegolden.sh"
[[ "$(red_first_test_files "$(rfwt p1/dropexp)")" == $'drop\tapp/l.test.ts' ]] || fail "A67: red_first_test_files on a file that drops its asserts: $(red_first_test_files "$tmp/rfwt-dropexp" | tr '\t\n' ' |')"
[[ "$(red_first_test_files "$(rfwt p1/loose)")" == $'edit\tapp/l.test.ts' ]] || fail "A67: red_first_test_files on a retitled, loosened file: $(red_first_test_files "$tmp/rfwt-loose" | tr '\t\n' ' |')"
[[ "$(red_first_test_files "$(rfwt p1/loosemix)" | sort)" == $'count\tapp/m.test.ts\ndrop\tapp/l.test.ts' ]] || fail "A67: red_first_test_files on loosened + new: $(red_first_test_files "$tmp/rfwt-loosemix" | tr '\t\n' ' |')"
# a file that only drops its asserts, with e2e specs changed: skipped, the log names the e2e tests, vitest never runs
rm -f "$tmp/vitest-args"; out="$(red_first "$tmp/rfwt-dropexp" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: a branch whose only vitest change drops asserts is refused: $out"
grep -q "^red-first: skipped (no new unit test; the package's red tests are e2e: app/test/x.spec.ts;" "$tmp/rf.log" || fail "A67: the log does not say the red tests are e2e: $(cat "$tmp/rf.log")"
grep -q '^red-first: not counted (adds no line but comments): app/l.test.ts$' "$tmp/rf.log" || fail "A67: the log does not name the file it does not count: $(cat "$tmp/rf.log")"
[[ ! -e "$tmp/vitest-args" ]] || fail "A67: vitest ran on a file that drops its asserts: $(cat "$tmp/vitest-args")"; noscratch dropexp
# R112's shape (a test retitled in place, its asserts made bare calls), with e2e specs changed: run, green there, skipped with both named
rm -f "$tmp/vitest-args"; out="$(red_first "$tmp/rfwt-loose" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: a branch whose only vitest change loosens asserts in place is refused: $out"
grep -q "^red-first: skipped (no new unit test; edited in place and passing on phase-1: app/l.test.ts; the package's red tests are e2e: app/test/x.spec.ts; e2e is not run on phase-1)$" "$tmp/rf.log" || fail "A67: loose: the skip line does not name the edited file and the e2e spec: $(cat "$tmp/rf.log")"
grep -q 'l.test.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: loose: the edited file did not run: $(cat "$tmp/vitest-args" 2>&1)"; noscratch loose
# an assertion tightened in place (a wrong expected value corrected) is run on phase-1 and, red there, passes the stage
[[ "$(red_first_test_files "$(rfwt p1/tighten)")" == $'edit\tapp/l.test.ts' ]] || fail "A67: red_first_test_files on an in-place tightened expect(: $(red_first_test_files "$tmp/rfwt-tighten" | tr '\t\n' ' |')"
rm -f "$tmp/vitest-args"; out="$(red_first "$tmp/rfwt-tighten" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: a tightened expect( that fails on phase-1 is refused: $out"
grep -q 'l.test.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: tighten: the edited file did not run: $(cat "$tmp/vitest-args" 2>&1)"
grep -q 'skipped\|not counted' "$tmp/rf.log" && fail "A67: tighten: the stage was skipped or the file not counted: $(cat "$tmp/rf.log")"; noscratch tighten
# an assertion loosened in place that passes on phase-1 is run, then skipped with a note naming it, never refused
rm -f "$tmp/vitest-args"; out="$(red_first "$(rfwt p1/loosenin)" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: an in-place loosened expect( that passes on phase-1 is refused: $out"
grep -q 'l.test.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: loosenin: the edited file did not run: $(cat "$tmp/vitest-args" 2>&1)"
grep -q '^red-first: skipped (no new unit test; edited in place and passing on phase-1: app/l.test.ts; e2e is not run on phase-1)$' "$tmp/rf.log" || fail "A67: loosenin: no skip line naming the file: $(cat "$tmp/rf.log")"; noscratch loosenin
# a loosened file beside a new failing one: only the new one runs, and it is red
rm -f "$tmp/vitest-args"; out="$(red_first "$tmp/rfwt-loosemix" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: loosened + a new red test is refused: $out"
grep -q 'm.test.ts' "$tmp/vitest-args" 2>/dev/null && ! grep -q 'l.test.ts' "$tmp/vitest-args" || fail "A67: vitest did not run the new file alone: $(cat "$tmp/vitest-args" 2>&1)"
grep -q '^red-first: not counted (adds no line but comments): app/l.test.ts$' "$tmp/rf.log" || fail "A67: loosemix: the dropped file is not logged: $(cat "$tmp/rf.log")"; noscratch loosemix
# a rename without a new line is no new test; without e2e the skip keeps its old words
rm -f "$tmp/vitest-args"; out="$(red_first "$(rfwt p1/purerename)" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: a pure rename is refused: $out"
grep -q '^red-first: skipped (no new or changed golden case or vitest file' "$tmp/rf.log" && [[ ! -e "$tmp/vitest-args" ]] || fail "A67: a pure rename ran or logged: $(cat "$tmp/rf.log")"; noscratch purerename
# an added expect(, an added test( and a renamed file with an added expect( count as before (red: they fail on phase-1)
for b in addexpect addit renamed; do
  rm -f "$tmp/vitest-args"; out="$(red_first "$(rfwt "p1/$b")" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: $b: a new red test is refused: $out"
  grep -qE '(^| )(l|sub/l2)\.test\.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: $b: the file did not run: $(cat "$tmp/vitest-args" 2>&1)"; noscratch "$b"
done
[[ "$(red_first_test_files "$tmp/rfwt-renamed")" == $'count\tapp/sub/l2.test.ts' ]] || fail "A67: a renamed file with an added expect( is not counted under its new path: $(red_first_test_files "$tmp/rfwt-renamed" | tr '\t\n' ' |')"
# the same added expect( that passes on phase-1 still refuses the branch (counted, not red)
rfb p1/addgreen; printf '  expect(f(4)).toBe(true);\n' >> "$rf/app/l.test.ts"; rfc
out="$(red_first "$(rfwt p1/addgreen)" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" && fail "A67: an added expect( that passes on phase-1 passes the stage"
grep -q 'every new test passes on phase-1' <<<"$out" || fail "A67: addgreen: no reason: $out"; noscratch addgreen
# a new row of an it.each table (the usual way to add a case here) adds no it( or expect( line: it runs on phase-1 all the same; red
# there it passes the stage, green it is skipped with the note that pipeline.sh copies into .coord/log.md (audit, fix round 2)
printf 'it.each([\n  [1, true],\n  [2, false],\n])("row %%s", (x, y) => {\n  expect(f(x)).toBe(y);\n});\n' >> "$rf/app/l.test.ts"; git -C "$rf" add -A; gc "$rf" table
rfb p1/addrow; sed -i 's|^\])(|  [3, true], // FAILS-ON-OLD\n])(|' "$rf/app/l.test.ts"; rfc
rfb p1/addrowgreen; sed -i 's|^\])(|  [4, true],\n])(|' "$rf/app/l.test.ts"; rfc
[[ "$(red_first_test_files "$(rfwt p1/addrow)")" =~ ^(edit|count)$'\t'app/l\.test\.ts$ ]] || fail "A67: addrow: a new it.each row is not run: $(red_first_test_files "$tmp/rfwt-addrow" | tr '\t\n' ' |')"
rm -f "$tmp/vitest-args"; out="$(red_first "$tmp/rfwt-addrow" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: addrow: a new it.each row red on phase-1 is refused: $out"
grep -q 'l.test.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: addrow: the file did not run: $(cat "$tmp/vitest-args" 2>&1)"
grep -q 'skipped\|not counted' "$tmp/rf.log" && fail "A67: addrow: the stage was skipped or the file not counted: $(cat "$tmp/rf.log")"; noscratch addrow
rm -f "$tmp/vitest-args"; out="$(red_first "$(rfwt p1/addrowgreen)" "$tmp/spec-red" "$tmp/eng" "$tmp/rf.log")" || fail "A67: addrowgreen: refused: $out"
grep -q 'l.test.ts' "$tmp/vitest-args" 2>/dev/null || fail "A67: addrowgreen: the file did not run: $(cat "$tmp/vitest-args" 2>&1)"
grep -q '^red-first: skipped (no new unit test; edited in place and passing on phase-1: app/l.test.ts; e2e is not run on phase-1)$' "$tmp/rf.log" || fail "A67: addrowgreen: no logged skip line naming the file: $(cat "$tmp/rf.log")"; noscratch addrowgreen
unset N62_REDFIRST_VITEST N62_REDFIRST_GOLDEN
grep -q "red-first: skipped (no new unit test" "$here/pipeline.sh" || fail "A67: pipeline.sh does not log the e2e skip in .coord/log.md"
# the whole run: a worker that loosens a vitest file and changes an e2e spec is merged, and .coord/log.md says why red-first let it by
sb67="$tmp/sb67"; mkdir -p "$sb67/bin" "$sb67/tools" "$sb67/docs/shifts" "$sb67/app/node_modules/x"; git init -q -b main "$sb67"
cp "$sb/tools/devlock.sh" "$sb67/tools/"; cp "$sb/bin/npm" "$sb67/bin/"; : > "$sb67/docs/shifts/brief.md"; printf 'it("k", () => {\n  expect(k()).toBe(1);\n});\n' > "$sb67/app/k.test.ts"
printf '#!/bin/sh\ncase "$*" in *"--agent sofia"*) echo APPROVED;; *) printf "it(\\"k\\", () => {\\n  k();\\n});\\n" > app/k.test.ts; mkdir -p app/test; echo "test(1)" > app/test/y.spec.ts; git add -A; git -c user.name=t -c user.email=t@t commit -qm work; echo done;; esac\n' > "$sb67/bin/claude"; chmod +x "$sb67/bin/claude"
git -C "$sb67" add -A; gc "$sb67" init; git -C "$sb67" branch phase-1
out="$(cd "$sb67" && PATH="$sb67/bin:$PATH" GIAC_OUT="$sb67/engine" N62_REDFIRST_VITEST="$tmp/fakevitest.sh" "$script" ron "package A9: tests fail on phase-1" --id T7 --branch p1/t7 --checks redfirst 2>&1)"
grep -q '^RESULT #1 T7: MERGED' <<<"$out" || fail "A67: a loosened vitest file beside an e2e spec is not merged: $out"
grep -q "pipeline #1 T7: red-first: skipped (no new unit test; edited in place and passing on phase-1: app/k.test.ts; the package's red tests are e2e: app/test/y.spec.ts;" "$sb67/.coord/log.md" || fail "A67: .coord/log.md lacks the e2e skip line: $(grep -i red-first "$sb67/.coord/log.md")"
# the whole run: a sandbox with a worker that adds a passing test; the failure line reaches fail-<round>.txt
sb4="$tmp/sb4"; mkdir -p "$sb4/bin" "$sb4/tools" "$sb4/docs/shifts" "$sb4/app/node_modules/x"; git init -q -b main "$sb4"
cp "$sb/tools/devlock.sh" "$sb4/tools/"; cp "$sb/bin/npm" "$sb4/bin/"; : > "$sb4/docs/shifts/brief.md"; echo t > "$sb4/app/keep"
printf '#!/bin/sh\ncase "$*" in *"--agent sofia"*) echo APPROVED;; *) echo "expect(1).toBe(1); // PASSES" > app/n.test.ts; git add -A; git -c user.name=t -c user.email=t@t commit -qm work; echo done;; esac\n' > "$sb4/bin/claude"; chmod +x "$sb4/bin/claude"
git -C "$sb4" add -A; gc "$sb4" init; git -C "$sb4" branch phase-1
out="$(cd "$sb4" && PATH="$sb4/bin:$PATH" GIAC_OUT="$sb4/engine" N62_REDFIRST_VITEST="$tmp/fakevitest.sh" "$script" ron "package A9: tests fail on phase-1" --id T9 --branch p1/t9 --checks redfirst 2>&1)"
grep -q 'NOT MERGED' <<<"$out" || fail "A36: a passing new test does not fail the run: $out"
grep -qs 'checks failed: red-first (every new test passes on phase-1)' "$sb4"/.tasks/*/fail-1.txt || fail "A36: fail-1.txt lacks the red-first line"

# A38: a resumed branch behind phase-1 gets phase-1 merged in before the worker starts; a conflict goes to the resolve round; a branch that has it is left alone
sb6="$tmp/sb6"; mkdir -p "$sb6/bin" "$sb6/tools" "$sb6/docs/shifts" "$sb6/app/node_modules/x"; git init -q -b main "$sb6"
cp "$sb/tools/devlock.sh" "$sb6/tools/"; cp "$sb/bin/npm" "$sb6/bin/"; : > "$sb6/docs/shifts/brief.md"; echo t > "$sb6/app/keep"; echo base > "$sb6/conf.txt"
cat > "$sb6/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo APPROVED;;
  *"merge of phase-1 is in progress"*) [ -z "$SB_NORESOLVE" ] || { echo unresolved; exit 0; }; git ls-files -u del.txt | grep -q . && git rm -q del.txt; echo resolved > conf.txt; git add conf.txt; git -c user.name=t -c user.email=t@t commit -qm resolve; echo resolved;;
  *) echo "worker saw $(git log --oneline | wc -l) commits, p1.txt=$(cat p1.txt 2>/dev/null)" > seen.txt; echo w >> w.txt; git add -A; git -c user.name=t -c user.email=t@t commit -qm work; echo done;;
esac
STUB
chmod +x "$sb6/bin/claude"; git -C "$sb6" add -A; gc "$sb6" init; git -C "$sb6" branch phase-1
sb6run() { (cd "$sb6" && PATH="$sb6/bin:$PATH" GIAC_OUT="$sb6/engine" "$@"); }
sb6run "$script" ron "x" --id P0 --branch p1/p0 --checks none --no-merge >/dev/null 2>&1   # creates the phase-1 worktree
p1wt="$sb6/.claude/worktrees/phase-1"
git -C "$sb6" branch p1/behind phase-1; git -C "$sb6" branch p1/conflict phase-1
echo 1 > "$p1wt/p1.txt"; git -C "$p1wt" add p1.txt; gc "$p1wt" "later merge"
git -C "$sb6" worktree add -q "$tmp/cw" p1/conflict; echo branchside > "$tmp/cw/conf.txt"; git -C "$tmp/cw" add conf.txt; gc "$tmp/cw" "branch edit"; git -C "$sb6" worktree remove --force "$tmp/cw"
echo phaseside > "$p1wt/conf.txt"; git -C "$p1wt" add conf.txt; gc "$p1wt" "phase edit"
git -C "$sb6" branch p1/uptodate2 phase-1   # after the last phase-1 commit: really up to date
out="$(sb6run "$script" ron "x" --id P1 --branch p1/behind --checks none --no-merge 2>&1)"
grep -q 'merging phase-1 into p1/behind' "$sb6/.coord/log.md" || fail "A38: a resumed branch behind phase-1: no 'merging phase-1 into' log line: $out"
git -C "$sb6" show p1/behind:seen.txt 2>/dev/null | grep -q 'p1.txt=1' || fail "A38: the worker did not start on a branch with phase-1 merged in: $out"
git -C "$sb6" merge-base --is-ancestor phase-1 p1/behind || fail "A38: the resumed branch lacks phase-1 after the run"
git -C "$sb6" merge-base --is-ancestor phase-1 p1/uptodate2 || fail "A38: fixture: p1/uptodate2 is not up to date"
out="$(sb6run "$script" ron "x" --id P2 --branch p1/uptodate2 --checks none --no-merge 2>&1)"
grep -q 'merging phase-1 into p1/uptodate2' "$sb6/.coord/log.md" && fail "A38: a branch containing phase-1 logged a merge of phase-1"
[[ "$(git -C "$sb6" log --merges --format=%s p1/uptodate2 | wc -l)" -eq 0 ]] || fail "A38: a branch containing phase-1 got a merge commit: $out"
out="$(sb6run "$script" ron "x" --id P3 --branch p1/conflict --checks none --no-merge 2>&1)"
grep -q 'conflicts with phase-1 resolved by ron' "$sb6/.coord/log.md" && [[ "$(git -C "$sb6" show p1/conflict:conf.txt)" == resolved ]] || fail "A38: a conflict on resume does not go to the resolve round: $out"
# A38f1: a branch that deleted a file phase-1 modified (modify/delete: no conflict markers) reaches the resolve round, with a note in the resolve file
echo base > "$p1wt/del.txt"; git -C "$p1wt" add del.txt; gc "$p1wt" "add del"; git -C "$sb6" branch p1/mdel phase-1
git -C "$sb6" worktree add -q "$tmp/mw" p1/mdel; git -C "$tmp/mw" rm -q del.txt; gc "$tmp/mw" "branch deletes del.txt"; git -C "$sb6" worktree remove --force "$tmp/mw"
echo changed > "$p1wt/del.txt"; git -C "$p1wt" add del.txt; gc "$p1wt" "phase modifies del.txt"
out="$(sb6run "$script" ron "x" --id P4 --branch p1/mdel --checks none --no-merge 2>&1)"
grep -q '^RESULT #[0-9]* P4: ' <<<"$out" || fail "A38f1: a modify/delete conflict on resume ended without a RESULT line: $out"
grep -q 'conflicts with phase-1 resolved by ron' "$sb6/.coord/log.md" && git -C "$sb6" merge-base --is-ancestor phase-1 p1/mdel || fail "A38f1: a modify/delete conflict on resume did not finish the merge: $out"
grep -qs 'no conflict markers: a modify/delete conflict' "$sb6"/.tasks/*-p4/resolve-1.txt || fail "A38f1: the resolve file has no modify/delete note for del.txt"

# A18: the audit sees the behaviour diff
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -q '## Behaviour changes' <<<"$out" || fail "A18: the dry run does not show the Behaviour changes section"
printf '%s\n' app/src/engine/x.ts | behaviour_selected || fail "A18: an engine diff does not select the behaviour diff"
printf '%s\n' app/src/ui/x.ts docs/a.md | behaviour_selected && fail "A18: a UI diff selects the behaviour diff"
bh="$tmp/bh"; mkdir -p "$bh/a/app" "$bh/b/app"; echo 'round=old' > "$bh/a/round"; echo 'round=new' > "$bh/b/round"
cat > "$bh/tool.mjs" <<'STUB'
import { readFileSync } from "node:fs";
const [a, b] = process.argv.slice(2);
if (process.env.STUB_SLOW) await new Promise((r) => setTimeout(r, 5000));
const x = readFileSync(a + "/round", "utf8"), y = readFileSync(b + "/round", "utf8");
console.log(x === y ? "none" : "| where | input | A | B |\n| Home | round(2.5) | 2 | 3 |\n1 difference(s)");
STUB
N62_BEHAVIOUR_TOOL="$bh/tool.mjs" behaviour_section "$bh/a" "$bh/b" "$bh/o1.md"
grep -q '^## Behaviour changes' "$bh/o1.md" && grep -q 'round(2.5)' "$bh/o1.md" || fail "A18: a branch that changes round is not listed: $(cat "$bh/o1.md")"
cp "$bh/a/round" "$bh/b/round"; N62_BEHAVIOUR_TOOL="$bh/tool.mjs" behaviour_section "$bh/a" "$bh/b" "$bh/o2.md"
grep -qx 'none' "$bh/o2.md" || fail "A18: no change does not print none"
STUB_SLOW=1 N62_BEHAVIOUR_SECONDS=1 N62_BEHAVIOUR_TOOL="$bh/tool.mjs" behaviour_section "$bh/a" "$bh/b" "$bh/o3.md"
grep -q 'timed out after 20 min' "$bh/o3.md" || fail "A18: a timeout is not reported: $(cat "$bh/o3.md")"
grep -q 'behaviour_section "$integ" "$wt"' "$here/pipeline.sh" || fail "A18: pipeline.sh does not run the stage"
# A53: the real behaviour-diff.ts on fake trees (no engine). fake_tree <dir> <display JS> [bridge|nobridge]: its loader hands the host a
# bridge (or none, as the old tool built it) and the host reads it on every call, as the real one does (ctxGate.ts flush()).
fake_tree() {
  local e="$1/app/src/engine" br="{ ctxSet: () => 0 }"; [[ "${3:-bridge}" == bridge ]] || br=undefined
  mkdir -p "$e"; echo '{"type":"module"}' > "$1/package.json"; echo '{"type":"module"}' > "$1/app/package.json"
  echo 'export const defaultHomeSettings = {};' > "$e/homeEval.ts"; echo 'export const defaultCasSettings = {};' > "$e/types.ts"
  echo 'export const markOf = () => null;' > "$e/format.ts"
  echo "export async function loadNodeGiac(mjs) { return { giac: { mjs: mjs.split('/').slice(-2).join('/'), eval: () => '' }, bridge: $br }; }" > "$e/nodeGiac.ts"
  printf 'const display = %s;\nexport class EngineHost {\n  constructor(giac, bridge) { this.giac = giac; this.bridge = bridge; }\n  call(input) { this.bridge.ctxSet; const d = display(input, this.giac.mjs); return { result: { ok: true, display: d, text: d } }; }\n  home(input) { return this.call(input); }\n  cas(input) { return this.call(input); }\n}\n' "$2" > "$e/host.ts"
}
bd="$tmp/bd"; realtool="$here/../app/scripts/behaviour-diff.ts"
fake_tree "$bd/a" "(i) => 'same'"; fake_tree "$bd/b" "(i) => (/sin/.test(i) ? 'other' : 'same')"; fake_tree "$bd/old" "(i) => 'same'" nobridge
N62_BEHAVIOUR_TOOL="$realtool" behaviour_section "$bd/a" "$bd/b" "$bd/o1.md" "$bd/p1eng" "$bd/breng"
grep -q '^| home 12 rad | [^|]*sin[^|]* | - same | - other |$' "$bd/o1.md" && grep -q 'difference(s)$' "$bd/o1.md" || fail "A53: tree B's changed display is not listed: $(head -n 8 "$bd/o1.md")"
grep -qx "engine A $bd/p1eng/giac.mjs" "$bd/o1.md" && grep -qx "engine B $bd/breng/giac.mjs" "$bd/o1.md" || fail "A53: the section does not run phase-1's engine for A and the branch's for B: $(head -n 6 "$bd/o1.md")"
fake_tree "$bd/e" "(i, mjs) => (/sin/.test(i) ? mjs : 'same')"
N62_BEHAVIOUR_TOOL="$realtool" behaviour_section "$bd/e" "$bd/e" "$bd/o2.md" "$bd/p1eng" "$bd/breng"
grep -q '^| cas 30 deg | [^|]*sin[^|]* | - p1eng/giac.mjs | - breng/giac.mjs |$' "$bd/o2.md" || fail "A53: one tree on two engines does not show each tree its own engine: $(head -n 8 "$bd/o2.md")"
N62_BEHAVIOUR_TOOL="$realtool" behaviour_section "$bd/old" "$bd/old" "$bd/o3.md"
grep -q 'failed to run (exit 1' "$bd/o3.md" && grep -q "Cannot read properties of undefined (reading 'ctxSet')" "$bd/o3.md" && ! grep -qx none "$bd/o3.md" || fail "A53: trees whose every run throws do not give 'failed to run' with the message: $(cat "$bd/o3.md")"
grep -q 'behaviour_section "$integ" "$wt" "$run/behaviour-$rounds.md" "$b_p1" "$GIAC_OUT"' "$here/pipeline.sh" || fail "A53: pipeline.sh does not pass phase-1's and the branch's engines"
grep -q 'b_p1="$engine_root/key-$p1key"' "$here/pipeline.sh" || fail "A53: the managed phase-1 engine is not key-<phase-1 key>"

# A47a: jobs apart. A sandbox with the real devlock, a managed engine (a stub build-wasm.sh that counts its builds) and a stub
# worker that commits the PW_PORT and GIAC_OUT it was given.
ja="$tmp/ja"; mkdir -p "$ja/bin" "$ja/tools" "$ja/docs/shifts" "$ja/app" "$ja/engine/giac/patches"; git init -q -b main "$ja"
cp "$here/../tools/devlock.sh" "$ja/tools/"; : > "$ja/docs/shifts/brief.md"; echo t > "$ja/app/keep"
printf '#!/bin/sh\necho b >> "%s/ja-builds"; sleep 2; mkdir -p "$GIAC_BUILD_OUT/gsl" && echo wasm > "$GIAC_BUILD_OUT/gsl/giac.wasm"\n' "$tmp" > "$ja/engine/giac/build-wasm.sh"
printf '#!/bin/sh\n[ "$1" = ci ] && mkdir -p node_modules/x\nexit 0\n' > "$ja/bin/npm"
cat > "$ja/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"Opus pass "*) sleep 1; echo "OPUS PASS port=$PW_PORT";;
  *"--agent sofia"*) echo APPROVED;;
  *) if [ -n "$JA_HOLD" ]; then i=0; while [ ! -e "$JA_HOLD" ] && [ $i -lt 100 ]; do sleep 0.2; i=$((i + 1)); done; fi
     echo "$PW_PORT" > port.txt; echo "$GIAC_OUT" > giac.txt; git add -A; git -c user.name=t -c user.email=t@t commit -qm "work $$"; echo done;;
esac
STUB
chmod +x "$ja/bin/"* "$ja/engine/giac/build-wasm.sh"; git -C "$ja" add -A; gc "$ja" init; git -C "$ja" branch phase-1
git -C "$ja" worktree add -q "$ja/.claude/worktrees/phase-1" phase-1
jarun() { (cd "$ja" && unset GIAC_OUT N62_COORD PW_PORT N62_LOCK_PID && PATH="$ja/bin:$PATH" "$@"); }
# two runs started at once: different numbers, run dirs and ports; phase-1's engine built once; GIAC_OUT a key-<k> directory
jarun "$script" ron "sandbox task" --id J1 --branch p1/j1 --checks typecheck --no-merge > "$tmp/j1.out" 2>&1 & j1=$!
jarun "$script" ron "sandbox task" --id J2 --branch p1/j2 --checks typecheck --no-merge > "$tmp/j2.out" 2>&1 & j2=$!
wait "$j1" "$j2"
r1="$(grep -oE '^RESULT #[0-9]+ J1: APPROVED' "$tmp/j1.out")"; r2="$(grep -oE '^RESULT #[0-9]+ J2: APPROVED' "$tmp/j2.out")"
[[ -n "$r1" && -n "$r2" && "${r1%% J1*}" != "${r2%% J2*}" ]] || fail "A47a: two runs started at once: $(cat "$tmp/j1.out" "$tmp/j2.out")"
[[ "$(ls -d "$ja"/.tasks/[0-9][0-9][0-9]-j[12] 2>/dev/null | wc -l)" -eq 2 ]] || fail "A47a: two runs started at once share a run dir: $(ls "$ja/.tasks")"
p1="$(git -C "$ja" show p1/j1:port.txt 2>/dev/null)"; p2="$(git -C "$ja" show p1/j2:port.txt 2>/dev/null)"
[[ -n "$p1" && -n "$p2" && "$p1" != "$p2" ]] || fail "A47a: two runs started at once share a port ($p1, $p2)"
[[ "$(wc -l < "$tmp/ja-builds" 2>/dev/null)" -eq 1 ]] || fail "A47a: one engine key built $(wc -l < "$tmp/ja-builds" 2>/dev/null) times by two runs"
for b in p1/j1 p1/j2; do
  git -C "$ja" show "$b:giac.txt" 2>/dev/null | grep -qE '/engine/giac/_out/key-[0-9a-f]{16}$' || fail "A47a: the GIAC_OUT of $b is not a key-<k> directory: $(git -C "$ja" show "$b:giac.txt" 2>&1)"
done
no1="${r1#RESULT #}"; no1="${no1%% *}"; [[ -f "$ja/.tasks/$(printf '%03d' "$no1")-j1/pid" ]] || fail "A47a: the run dir has no pid file"
# two passes started at once: different pass numbers and ports
jarun "$script" pass 3 "X1" none > "$tmp/ps1.out" 2>&1 & q1=$!
jarun "$script" pass 3 "X2" none > "$tmp/ps2.out" 2>&1 & q2=$!
wait "$q1" "$q2"
pn="$(cat "$tmp/ps1.out" "$tmp/ps2.out" | grep -oE '^RESULT pass [0-9]+' | sort -u | wc -l)"; pp="$(cat "$tmp/ps1.out" "$tmp/ps2.out" | grep -oE 'port=[0-9]+' | sort -u | wc -l)"
[[ "$pn" -eq 2 && "$pp" -eq 2 ]] || fail "A47a: two passes started at once share a pass number or a port: $(cat "$tmp/ps1.out" "$tmp/ps2.out")"
grep -q 'RESULT pass 3: ' "$tmp/ps1.out" "$tmp/ps2.out" && grep -q 'RESULT pass 4: ' "$tmp/ps1.out" "$tmp/ps2.out" || fail "A47a: pass 3 twice does not give passes 3 and 4"
grep -q 'pass number 3 is taken; this pass is 4' "$ja/.coord/log.md" || fail "A47a: the moved pass number is not logged"
# a second run on a branch whose run is alive ends at once with a RESULT line
export JA_HOLD="$tmp/ja-hold"
jarun "$script" ron "sandbox task" --id J3 --branch p1/j3 --checks none --no-merge > "$tmp/j3.out" 2>&1 & j3=$!
for _ in $(seq 1 100); do git -C "$ja" show-ref --verify --quiet refs/heads/p1/j3 && break; sleep 0.1; done
t0=$SECONDS; out="$(jarun timeout -k 5 15 "$script" ron "sandbox task" --id J4 --branch p1/j3 --checks none --no-merge 2>&1)"; dt=$((SECONDS - t0))
touch "$JA_HOLD"; wait "$j3"; unset JA_HOLD
grep -q '^RESULT .*branch p1/j3 is in use by another run' <<<"$out" && [[ $dt -lt 10 ]] || fail "A47a: a second run on a live run's branch: ${dt} s: $out"
[[ "$(git -C "$ja" log --oneline phase-1..p1/j3 | wc -l)" -eq 1 ]] || fail "A47a: two workers committed on one branch"
grep -q '^RESULT #[0-9]* J3: APPROVED' "$tmp/j3.out" || fail "A47a: the first run on the branch did not finish: $(cat "$tmp/j3.out")"
# a host-cpu wait is logged once with its holder, and its length; every wait of the pipeline is 7200 s
(cd "$ja" && unset N62_COORD N62_LOCK_PID && mkdir -p .coord/locks/host-cpu && echo holder-x > .coord/locks/host-cpu/owner \
  && coord="$ja/.coord" && log() { echo "$*" >> "$tmp/ja-cpu.log"; } && N62_CPU_WAIT=1 host_cpu_acquire me "pre:") && fail "A47a: a busy host-cpu was taken"
rm -rf "$ja/.coord/locks/host-cpu"
[[ "$(grep -c '^pre: waiting for host-cpu (holder-x)$' "$tmp/ja-cpu.log" 2>/dev/null)" -eq 1 ]] && grep -q '^pre: host-cpu still busy after a wait of [0-9]* s$' "$tmp/ja-cpu.log" || fail "A47a: the host-cpu wait is not logged once with its holder and length: $(cat "$tmp/ja-cpu.log" 2>&1)"
grep -q 'N62_CPU_WAIT:-7200' "$here/pipeline-lib.sh" || fail "A47a: the host-cpu wait is not 7200 s"
grep -qE 'acquire host-cpu [^ ]+ 1800' "$here/pipeline.sh" "$here/pipeline-lib.sh" && fail "A47a: a host-cpu wait of 1800 s is left"
# effort: high for the worker, fix rounds, audit, pass and report; henri stays medium
grep -q 'effort="high"' "$here/pipeline.sh" && grep -q 'sofia "$(resolve_audit_model)" high' "$here/pipeline.sh" && grep -q 'agent sofia --model "$pass_model" --effort high' "$here/pipeline.sh" && grep -q 'model sonnet --effort high "${claude_common\[@\]}" ${report_tools\[@\]+"${report_tools\[@\]}"} -n report' "$here/pipeline.sh" || fail "A47a: an effort is not high"
grep -q 'agent henri --model sonnet --effort medium' "$here/night.sh" || fail "A47a: henri is not medium"
# selftest: PASSED on real tests (the pipeline test itself is left out: it would run itself), FAILED with the first failing line
printf '#!/bin/sh\necho ok\n' > "$tmp/st-ok.sh"; printf '#!/bin/sh\necho noise\necho "FAIL: stub broke"\nexit 1\n' > "$tmp/st-bad.sh"; chmod +x "$tmp/st-ok.sh" "$tmp/st-bad.sh"
out="$(jarun env N62_SELFTEST_TESTS="$here/gc.test.sh $here/../tools/devlock.test.sh $tmp/st-ok.sh" "$script" selftest --audit-model auto 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -qx 'RESULT selftest: PASSED' <<<"$out" || fail "A47a: selftest on passing tests: rc $rc: $out"
out="$(jarun env N62_SELFTEST_TESTS="$tmp/st-ok.sh $tmp/st-bad.sh" "$script" selftest --audit-model auto 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && grep -qx 'RESULT selftest: FAILED (st-bad.sh: FAIL: stub broke)' <<<"$out" || fail "A47a: selftest on a failing stub: rc $rc: $out"
grep -q 'pipeline selftest: FAILED (st-bad.sh: FAIL: stub broke)' "$ja/.coord/log.md" || fail "A47a: selftest is not logged"
# the check shell joins the auto checks for scripts/ and tools/*.sh
printf '%s\n' scripts/gc.sh | shell_selected && printf '%s\n' tools/devlock.sh | shell_selected || fail "A47a: a script diff does not select the shell check"
printf '%s\n' tools/find-index/x.mjs app/src/a.ts docs/x.md | shell_selected && fail "A47a: an unrelated diff selects the shell check"
eval "$(sed -n '/^want_checks() {/,/^}/p' "$here/pipeline.sh")"
changed() { echo scripts/gc.sh; }; checks=auto; spec_file="$tmp/spec-plain"
[[ ",$(want_checks)," == *,shell,* ]] || fail "A47a: want_checks lacks shell for a scripts/ diff"
changed() { echo docs/x.md; }; [[ ",$(want_checks)," != *,shell,* ]] || fail "A47a: want_checks has shell for a docs diff"
grep -qF '[[ "$name" != shell ]] && machine_failure "$out"' "$here/pipeline.sh" || fail "A47a: a shell check quoting 'command not found' counts as a machine failure"

# A47b: the merge queue. A sandbox with the real devlock and stub agents that write who holds integ (or "free") where it matters.
mq="$tmp/mq"; mkdir -p "$mq/bin" "$mq/tools" "$mq/docs/shifts/packages" "$mq/app"; git init -q -b main "$mq"
cp "$here/../tools/devlock.sh" "$mq/tools/"; : > "$mq/docs/shifts/brief.md"; echo t > "$mq/app/keep"; echo t > "$mq/tracked"
printf '### annabell, Z1: a package, branch `p1/z1`\n' > "$mq/docs/shifts/packages/Z1.md"
echo node_modules/ > "$mq/.gitignore"  # the stub workers commit with git add -A
cat > "$mq/bin/owner" <<STUB
#!/bin/sh
cat "$mq/.coord/locks/integ/owner" 2>/dev/null || echo free
STUB
cat > "$mq/bin/npm" <<STUB
#!/bin/sh
case "\$*" in
  ci*) owner >> "$mq/npmci-owner"; mkdir -p node_modules/x; node "$mq/fake-ci.js";;
  *typecheck*) echo "\$(git rev-parse --abbrev-ref HEAD) merges=\$(git log --merges --oneline phase-1 | wc -l) integ=\$(owner) newdep=\$(test -f node_modules/newdep/package.json && echo yes || echo no)" >> "$mq/checks";;
esac
exit 0
STUB
cat > "$mq/bin/claude" <<STUB
#!/bin/sh
. "\$JOUT"
br=\$(git rev-parse --abbrev-ref HEAD 2>/dev/null | tr / -)
case "\$*" in
  *"a merge of phase-1 is in progress"*) echo "\$(git rev-parse --abbrev-ref HEAD)" >> "$mq/pass-resolves"  # A287: a pass's resolve round
     if [ -n "\$MQ_RESOLVE" ]; then for f in \$(git diff --name-only --diff-filter=U); do git checkout -q --ours "\$f"; git add "\$f"; done; git -c user.name=t -c user.email=t@t commit -q --no-edit; fi
     jout "\$*" resolved;;
  *"Room round for pass-"*) echo "\$(git rev-parse --abbrev-ref HEAD)" >> "$mq/pass-rooms"  # A287: a pass's room round
     if [ -n "\$MQ_ROOM" ]; then echo mended > docs/pass-note.md; git add docs/pass-note.md; git -c user.name=t -c user.email=t@t commit -qm "docs: room"; fi
     jout "\$*" room;;
  *"Opus pass "*) owner > "$mq/pass-start"; echo "\$(pwd) \$(git rev-parse --abbrev-ref HEAD) \$(git rev-parse --short=9 HEAD)" > "$mq/pass-where"
     { cat "$mq/.coord/locks/pass/owner" 2>/dev/null || echo free; } > "$mq/passlock-start"  # A86: who holds the pass lock while sofia runs
     case "\$MQ_PASS" in  # A85: what sofia commits; edit and conflict also let another lane merge into phase-1 meanwhile
       edit) echo "note \$(basename "\$(pwd)")" > docs/pass-note.md; git add docs/pass-note.md; git -c user.name=t -c user.email=t@t commit -qm "docs: pass"
             echo "x \$(basename "\$(pwd)")" > "\$MQ_P1/other-lane.txt"; git -C "\$MQ_P1" add other-lane.txt; git -C "\$MQ_P1" -c user.name=t -c user.email=t@t commit -qm "other lane";;
       bad) echo BAD""LINK > docs/pass-note.md; git add docs/pass-note.md; git -c user.name=t -c user.email=t@t commit -qm "docs: bad";;
       conflict) echo "mine \$(basename "\$(pwd)")" > tracked; git add tracked; git -c user.name=t -c user.email=t@t commit -qm "docs: mine"
             echo "theirs \$(basename "\$(pwd)")" > "\$MQ_P1/tracked"; git -C "\$MQ_P1" add tracked; git -C "\$MQ_P1" -c user.name=t -c user.email=t@t commit -qm "other lane: theirs"
             git -C "\$MQ_P1" rev-parse HEAD > "$mq/p1-other";;
       dirty) echo uncommitted >> tracked; echo new > docs/untracked-note.md;;  # A85f: edits she never commits
       line) wn=\$(basename "\$(pwd)"); echo "start \$wn \$(cat "$mq/passlock-start")" >> "$mq/pass-seq"; cat docs/line.md >> "$mq/line-seen"
             sleep 3; echo "\$wn" > docs/line.md; git add docs/line.md; git -c user.name=t -c user.email=t@t commit -qm "docs: line \$wn"
             echo "end \$wn" >> "$mq/pass-seq";;  # A86 (a): two passes edit the same line
       hold) touch "$mq/hold.started"; i=0; while [ ! -e "$mq/hold.go" ] && [ \$i -lt 300 ]; do sleep 0.2; i=\$((i + 1)); done;;
       limit) echo "Claude usage limit reached" >&2; exit 1;;
     esac
     owner > "$mq/pass-end"; jout "\$*" "\$(printf 'My preface.\nOPUS PASS 1\nVERDICT: old\n\nOPUS PASS 2\nVERDICT: last\nNOTES: n')";;
  *"Write the shift report"*) owner > "$mq/report-owner"; printf '%s\n' "\$*" > "$mq/report-args"
     case "\$MQ_REPORT" in limit) jout "\$*" "You've hit your 5-hour limit" err; exit 1;; limittext) echo "You've hit your 5-hour limit"; exit 1;; fail) echo "something broke"; exit 1;; esac
     jout "\$*" abc1234;;
  *"--agent sofia"*) echo "\$br \$(owner)" >> "$mq/audits"; sleep 2
     if [ -n "\$MQ_FIX" ] && [ "\$br" = "\$MQ_FIX" ] && [ ! -e "$mq/fixed-\$br" ]; then touch "$mq/fixed-\$br"; jout "\$*" "\$(printf 'FIX\na.txt:1: say more')"; else jout "\$*" APPROVED; fi;;
  *"fix round"*) echo "\$br \$(owner)" >> "$mq/fixes"; echo more >> "\$br.txt"; git add -A; git -c user.name=t -c user.email=t@t commit -qm fix; jout "\$*" fixed;;
  *) if [ -n "\$MQ_HOLD" ]; then touch "\$MQ_HOLD.started"; i=0; while [ ! -e "\$MQ_HOLD" ] && [ \$i -lt 150 ]; do sleep 0.2; i=\$((i + 1)); done; fi
     echo w > "\$br.txt"; git add -A; git -c user.name=t -c user.email=t@t commit -qm "work \$br"; jout "\$*" done;;
esac
STUB
cat > "$mq/fake-ci.js" <<'STUB'
// npm ci, faked: every package of package-lock.json into node_modules, and the hidden lock node_modules_stale reads
const fs = require("fs");
let lock; try { lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8")); } catch { process.exit(0); }
for (const [k, v] of Object.entries(lock.packages || {})) {
  if (!k.startsWith("node_modules/")) continue;
  fs.mkdirSync(k, { recursive: true }); fs.writeFileSync(k + "/package.json", JSON.stringify({ version: v.version }));
}
fs.writeFileSync("node_modules/.package-lock.json", JSON.stringify(lock));
STUB
chmod +x "$mq/bin/"*; git -C "$mq" add -A; gc "$mq" init; git -C "$mq" branch phase-1
git -C "$mq" worktree add -q "$mq/.claude/worktrees/phase-1" phase-1; p1q="$mq/.claude/worktrees/phase-1"
mqrun() { (cd "$mq" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$mq/bin:$PATH" GIAC_OUT="$mq/engine" "$@"); }
# the package is read from phase-1's commit: a changed package file in the phase-1 worktree is not what the run reads
sed -i 's/p1\/z1/p1\/zz/' "$p1q/docs/shifts/packages/Z1.md"
out="$(mqrun "$script" annabell Z1 --dry-run 2>&1)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'branch p1/z1' <<<"$out" || fail "A47b: the package is not read from phase-1's commit (dirty worktree): rc $rc: $(head -n 3 <<<"$out")"
git -C "$p1q" checkout -q docs/shifts/packages/Z1.md
# two runs whose workers finish together: the second's checks start after the first's merge; each merge's tree is its audited tree
export MQ_HOLD="$tmp/mq-hold"
mqrun "$script" ron "queue task" --id Q1 --branch p1/q1 --checks typecheck > "$tmp/q1.out" 2>&1 & q1=$!
mqrun "$script" ron "queue task" --id Q2 --branch p1/q2 --checks typecheck > "$tmp/q2.out" 2>&1 & q2=$!
for _ in $(seq 1 100); do git -C "$mq" show-ref --verify --quiet refs/heads/p1/q1 && git -C "$mq" show-ref --verify --quiet refs/heads/p1/q2 && break; sleep 0.1; done
sleep 1; touch "$MQ_HOLD"; wait "$q1" "$q2"; unset MQ_HOLD
grep -q '^RESULT #[0-9]* Q1: MERGED' "$tmp/q1.out" && grep -q '^RESULT #[0-9]* Q2: MERGED' "$tmp/q2.out" || fail "A47b: two queued runs did not both merge: $(cat "$tmp/q1.out" "$tmp/q2.out")"
[[ "$(sed -n 's/^[^ ]* merges=\([0-9]*\).*/\1/p' "$mq/checks" | tr '\n' ' ')" == "0 1 " ]] || fail "A47b: the second run's checks did not start after the first merge: $(cat "$mq/checks")"
grep -q 'integ=free' "$mq/checks" && fail "A47b: checks ran without the integ lock: $(cat "$mq/checks")"
[[ -n "$(cat "$mq/npmci-owner" 2>/dev/null)" ]] && ! grep -q free "$mq/npmci-owner" || fail "A47b: npm ci in the phase-1 worktree ran without integ: $(cat "$mq/npmci-owner" 2>&1)"
for m in $(git -C "$mq" rev-list --merges --first-parent phase-1); do
  [[ -z "$(git -C "$mq" diff "$m^2" "$m")" ]] || fail "A47b: merge ${m:0:9} differs from its audited commit: $(git -C "$mq" diff --stat "$m^2" "$m")"
done
grep -q 'free' "$mq/audits" && fail "A47b: an audit ran without integ: $(cat "$mq/audits")"
# a FIX releases integ; the fix round runs outside it; the run queues again and merges
: > "$mq/audits"
out="$(MQ_FIX=p1-q3 mqrun "$script" ron "queue task" --id Q3 --branch p1/q3 --checks typecheck 2>&1)"
grep -q '^RESULT #[0-9]* Q3: MERGED' <<<"$out" || fail "A47b: a run with one FIX did not merge: $out"
[[ "$(cat "$mq/fixes" 2>/dev/null)" == "p1-q3 free" ]] || fail "A47b: the fix round ran under integ: $(cat "$mq/fixes" 2>&1)"
[[ "$(grep -c '^p1-q3 pipeline-' "$mq/audits")" -eq 2 ]] || fail "A47b: the run did not queue again for its second audit: $(cat "$mq/audits")"
[[ "$(grep -c 'pipeline #[0-9]* Q3: in the queue' "$mq/.coord/log.md")" -eq 2 ]] || fail "A47b: the two queue entries are not logged: $(grep Q3 "$mq/.coord/log.md")"
# a start with a dirty phase-1 worktree (an interactive session holds integ) waits for integ, then merges
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire integ owner-x 0 >/dev/null)
echo edit >> "$p1q/tracked"
mqrun "$script" ron "queue task" --id Q4 --branch p1/q4 --checks typecheck > "$tmp/q4.out" 2>&1 & q4=$!
for _ in $(seq 1 150); do grep -q 'Q4: waiting for integ (owner-x)' "$mq/.coord/log.md" 2>/dev/null && break; sleep 0.2; done
grep -q 'Q4: waiting for integ (owner-x)' "$mq/.coord/log.md" || fail "A47b: a start with a dirty phase-1 worktree does not wait for integ: $(cat "$tmp/q4.out")"
git -C "$p1q" checkout -q tracked; (cd "$mq" && tools/devlock.sh release integ owner-x >/dev/null)
wait "$q4"
grep -q '^RESULT #[0-9]* Q4: MERGED' "$tmp/q4.out" || fail "A47b: the run that waited for integ did not merge: $(cat "$tmp/q4.out")"
grep -q 'Q4: integ taken after a wait of [0-9]* s' "$mq/.coord/log.md" || fail "A47b: the integ wait's length is not logged"
# phase-1 gains a dependency (a lock entry) while the worker runs: after the queue merges phase-1 in, the checks see the new module
export MQ_HOLD="$tmp/mq-hold5"
mqrun "$script" ron "queue task" --id Q5 --branch p1/q5 --checks typecheck > "$tmp/q5.out" 2>&1 & q5=$!
for _ in $(seq 1 100); do [[ -e "$MQ_HOLD.started" ]] && break; sleep 0.1; done  # the worker runs: its node_modules are copied
printf '{"packages":{"":{},"node_modules/newdep":{"version":"1.0.0"}}}' > "$p1q/app/package-lock.json"
git -C "$p1q" add app/package-lock.json; git -C "$p1q" -c user.name=t -c user.email=t@t commit -qm "dep: newdep"
touch "$MQ_HOLD"; wait "$q5"; unset MQ_HOLD
grep -q '^RESULT #[0-9]* Q5: MERGED' "$tmp/q5.out" || fail "A47b: the run after phase-1 gained a dependency did not merge: $(cat "$tmp/q5.out")"
grep -q '^p1/q5 .* newdep=yes$' "$mq/checks" || fail "A47b: the checks ran on node_modules without phase-1's new dependency: $(grep '^p1/q5 ' "$mq/checks")"
# A85: a pass works in its own worktree on p1/pass-<n> from phase-1 and holds no integ while sofia runs; at the end it takes integ,
# merges phase-1 into its branch, runs the docs check and merges --no-ff; a conflict or a failing docs check leaves phase-1 unchanged
# and keeps the branch; a pass that changes no file merges nothing; a reply with several OPUS PASS blocks is logged once, the last.
printf 'import { spawnSync } from "node:child_process";\nif (spawnSync("git", ["grep", "-q", "BAD" + "LINK"]).status === 0) { console.error("docs: a broken link (BAD" + "LINK)"); process.exit(1); }\nconsole.log("docs: ok");\n' > "$p1q/tools/docs-check.mjs"
git -C "$p1q" add tools/docs-check.mjs; gc "$p1q" "docs check stub"
mqpass() {  # <mode: edit|none|bad|conflict> <n>: one pass; prints its RESULT line
  rm -f "$mq/pass-start" "$mq/pass-end" "$mq/pass-where" "$mq/passlock-start"
  mqrun env MQ_PASS="$1" MQ_P1="$p1q" "$script" pass "$2" "Q1" none 2>&1 | tee "$tmp/pass-$1.out" | grep '^RESULT pass '
}
pass_at() { sed -nE 's/^RESULT pass ([0-9]+):.*/\1/p' <<<"$1"; }
p1before="$(git -C "$mq" rev-parse phase-1)"
r="$(mqpass edit 5)"; pn="$(pass_at "$r")"
[[ "$(cat "$mq/pass-where" 2>/dev/null)" == "$mq/.claude/worktrees/pass-$pn p1/pass-$pn ${p1before:0:9}" ]] || fail "A85 (a): the pass does not run in its own worktree on p1/pass-$pn from phase-1: $(cat "$mq/pass-where" 2>&1)"
[[ "$(cat "$mq/pass-start" 2>/dev/null)" == free && "$(cat "$mq/pass-end" 2>/dev/null)" == free ]] || fail "A85 (a): the pass holds integ while sofia runs: $(cat "$mq/pass-start" "$mq/pass-end" 2>&1)"
grep -qE "^RESULT pass $pn: done \(exit 0; MERGED [0-9a-f]+\)" <<<"$r" || fail "A85 (b): the pass with a doc change did not merge: $(cat "$tmp/pass-edit.out")"
[[ "$(git -C "$mq" log -1 --format=%s phase-1)" == "Merge p1/pass-$pn: Opus pass $pn" && "$(git -C "$mq" rev-list --parents -1 phase-1 | wc -w)" -eq 3 ]] || fail "A85 (b): phase-1's tip is not the pass's --no-ff merge: $(git -C "$mq" log -2 --format=%s phase-1)"
git -C "$mq" show phase-1:docs/pass-note.md >/dev/null 2>&1 && git -C "$mq" show phase-1^2:other-lane.txt >/dev/null 2>&1 || fail "A85 (b): the merge lacks the pass's note or phase-1's commit made while it ran (phase-1 not merged into the branch)"
[[ -s "$mq/.tasks/pass-$pn/docs-check.log" ]] || fail "A85 (b): the docs check did not run before the merge"
grep -q "Opus pass $pn: integ released after [0-9]* s" "$mq/.coord/log.md" && [[ ! -e "$mq/.coord/locks/integ" ]] || fail "A85 (b): integ is not released (and logged) after the merge"
[[ ! -d "$mq/.claude/worktrees/pass-$pn" ]] && ! git -C "$mq" show-ref --verify --quiet "refs/heads/p1/pass-$pn" || fail "A85 (b): the merged pass's worktree or branch is left"
# (e) the reply held two blocks: the log and stdout carry the last one, once
[[ "$(grep -c '^OPUS PASS' "$tmp/pass-edit.out")" -eq 1 ]] && grep -q '^OPUS PASS 2$' "$tmp/pass-edit.out" || fail "A85 (e): stdout does not hold the reply once, from its last block: $(cat "$tmp/pass-edit.out")"
[[ "$(grep -c '^    OPUS PASS' "$mq/.coord/log.md")" -eq 1 ]] && grep -q '^    VERDICT: last$' "$mq/.coord/log.md" && ! grep -q 'VERDICT: old' "$mq/.coord/log.md" || fail "A85 (e): the log does not hold the reply once, from its last block"
# (c) a conflict with what phase-1 got meanwhile: phase-1 unchanged (but for that commit), NOT MERGED logged, the branch kept
r="$(mqpass conflict 6)"; pn="$(pass_at "$r")"; p1other="$(cat "$mq/p1-other" 2>/dev/null)"
grep -q "^RESULT pass $pn: done (exit 0; NOT MERGED (conflict" <<<"$r" || fail "A85 (c): a conflicting pass is not NOT MERGED (conflict ...): $(cat "$tmp/pass-conflict.out")"
[[ -n "$p1other" && "$(git -C "$mq" rev-parse phase-1)" == "$p1other" ]] && integ_clean "$p1q" || fail "A85 (c): a conflicting pass changed phase-1 or left its worktree dirty"
grep -q "Opus pass $pn: NOT MERGED (conflict" "$mq/.coord/log.md" && git -C "$mq" show-ref --verify --quiet "refs/heads/p1/pass-$pn" || fail "A85 (c): the conflict is not logged or the branch is gone"
# (c) a failing docs check
p1before="$(git -C "$mq" rev-parse phase-1)"
r="$(mqpass bad 7)"; pn="$(pass_at "$r")"
grep -q "^RESULT pass $pn: done (exit 0; NOT MERGED (docs check failed" <<<"$r" || fail "A85 (c): a pass failing the docs check is not NOT MERGED (docs check failed ...): $(cat "$tmp/pass-bad.out")"
[[ "$(git -C "$mq" rev-parse phase-1)" == "$p1before" ]] && git -C "$mq" show-ref --verify --quiet "refs/heads/p1/pass-$pn" || fail "A85 (c): a failing docs check changed phase-1 or dropped the branch"
grep -q "Opus pass $pn: NOT MERGED (docs check failed: docs: a broken link" "$mq/.coord/log.md" || fail "A85 (c): the docs check failure is not logged with its line"
[[ ! -e "$mq/.coord/locks/integ" ]] || fail "A85 (c): a NOT MERGED pass left integ held"
# (d) a pass that changes no file merges nothing and leaves no branch
r="$(mqpass none 8)"; pn="$(pass_at "$r")"
grep -q "^RESULT pass $pn: done (exit 0; nothing to merge)" <<<"$r" && [[ "$(git -C "$mq" rev-parse phase-1)" == "$p1before" ]] || fail "A85 (d): a pass without changes merged something: $(cat "$tmp/pass-none.out")"
[[ ! -d "$mq/.claude/worktrees/pass-$pn" ]] && ! git -C "$mq" show-ref --verify --quiet "refs/heads/p1/pass-$pn" || fail "A85 (d): an empty pass's worktree or branch is left"
# (A85f) uncommitted edits (a tracked file and a new untracked doc): nothing merged, nothing deleted, the worktree and branch kept
r="$(mqpass dirty 10)"; pn="$(pass_at "$r")"
grep -q "^RESULT pass $pn: done (exit 0; NOT MERGED (uncommitted changes in $mq/.claude/worktrees/pass-$pn: " <<<"$r" && [[ "$(git -C "$mq" rev-parse phase-1)" == "$p1before" ]] || fail "A85f: a pass with uncommitted edits is not NOT MERGED (uncommitted changes ...) or changed phase-1: $(cat "$tmp/pass-dirty.out")"
grep -q 'uncommitted' "$mq/.claude/worktrees/pass-$pn/tracked" 2>/dev/null && [[ -f "$mq/.claude/worktrees/pass-$pn/docs/untracked-note.md" ]] && git -C "$mq" show-ref --verify --quiet "refs/heads/p1/pass-$pn" || fail "A85f: a pass's uncommitted edits (tracked or untracked) were deleted, or its branch"
grep -q "Opus pass $pn: NOT MERGED (uncommitted changes in .*untracked-note.md" "$mq/.coord/log.md" || fail "A85f: the untracked doc is not named in the log"
# A287: a pass's conflict gets one resolve round (the runs' prompt), a failing docs check one room round, before NOT MERGED; above, both
# rounds ran and mended nothing (6 and 7 stayed NOT MERGED); here they mend it and the pass merges
grep -qx 'p1/pass-6' "$mq/pass-resolves" 2>/dev/null && grep -qx 'p1/pass-7' "$mq/pass-rooms" 2>/dev/null || fail "A287: the NOT MERGED passes had no resolve or room round: $(cat "$mq/pass-resolves" "$mq/pass-rooms" 2>&1)"
r="$(MQ_RESOLVE=1 mqpass conflict 11)"; pn="$(pass_at "$r")"
grep -qE "^RESULT pass $pn: done \(exit 0; MERGED [0-9a-f]+\)" <<<"$r" && [[ "$(git -C "$mq" show phase-1:tracked)" == "mine pass-$pn" ]] || fail "A287: a pass whose resolve round finished the merge did not merge: $(cat "$tmp/pass-conflict.out")"
grep -q "Opus pass $pn: conflict merging phase-1 into p1/pass-$pn (tracked): one resolve round (sofia)" "$mq/.coord/log.md" && grep -q "Opus pass $pn: conflicts with phase-1 resolved by sofia" "$mq/.coord/log.md" || fail "A287: the pass's resolve round is not logged"
grep -qF 'tracked' "$mq/.tasks/pass-$pn/resolve.txt" || fail "A287: the pass's resolve round got no conflict list"
r="$(MQ_ROOM=1 mqpass bad 12)"; pn="$(pass_at "$r")"
grep -qE "^RESULT pass $pn: done \(exit 0; MERGED [0-9a-f]+\)" <<<"$r" && [[ "$(git -C "$mq" show phase-1:docs/pass-note.md)" == mended ]] || fail "A287: a pass whose room round mended the docs check did not merge: $(cat "$tmp/pass-bad.out")"
grep -q "Opus pass $pn: the room round mended the docs check" "$mq/.coord/log.md" || fail "A287: the room round is not logged"
grep -q 'docs: a broken link' "$mq/.tasks/pass-$pn/room.txt" && grep -q 'The docs budgets stay' "$mq/.tasks/pass-$pn/room.txt" && grep -q 'rules.md section 10' "$mq/.tasks/pass-$pn/room.txt" || fail "A287: the room round's input lacks the failing lines, the budget rule or the archive rules: $(cat "$mq/.tasks/pass-$pn/room.txt" 2>&1)"
# A86: one pass at a time: the pass lock, taken before the pass number and the branch and held to the end; runs and integ go on meanwhile.
plk="$mq/.coord/locks/pass"
lock_cycle() {  # <requested n> <what>: the pass held the lock pass-<n> while sofia ran, and released it on its exit
  [[ "$(cat "$mq/passlock-start" 2>/dev/null)" == "pass-$1" && ! -e "$plk" ]] || fail "A86 (c): $2: the pass lock was not held while sofia ran ($(cat "$mq/passlock-start" 2>&1)) or not released ($(cat "$plk/owner" 2>&1))"
}
# (c) every exit releases it: a normal end, nothing to merge, NOT MERGED (conflict, docs check, uncommitted), a LIMIT, a TERM
r="$(mqpass edit 15)"; grep -q '^RESULT pass 15: done (exit 0; MERGED' <<<"$r" || fail "A86 (c): pass 15 did not merge: $(cat "$tmp/pass-edit.out")"; lock_cycle 15 "a merged pass"
r="$(mqpass none 16)"; grep -q '^RESULT pass 16: done (exit 0; nothing to merge)' <<<"$r" || fail "A86 (c): pass 16: $r"; lock_cycle 16 "nothing to merge"
r="$(mqpass conflict 17)"; grep -q '^RESULT pass 17: done (exit 0; NOT MERGED (conflict' <<<"$r" || fail "A86 (c): pass 17: $r"; lock_cycle 17 "NOT MERGED (conflict)"
r="$(mqpass bad 18)"; grep -q '^RESULT pass 18: done (exit 0; NOT MERGED (docs check' <<<"$r" || fail "A86 (c): pass 18: $r"; lock_cycle 18 "NOT MERGED (docs check)"
r="$(mqpass limit 19)"; grep -qx 'RESULT pass 19: LIMIT' <<<"$r" || fail "A86 (c): a usage limit is not RESULT pass 19: LIMIT: $(cat "$tmp/pass-limit.out")"; lock_cycle 19 "a LIMIT"
rm -f "$mq/hold.started" "$mq/hold.go" "$mq/passlock-start"
(cd "$mq" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$mq/bin:$PATH" GIAC_OUT="$mq/engine" MQ_PASS=hold exec "$script" pass 20 "Q1" none) > "$tmp/pass-term.out" 2>&1 & tp=$!
for _ in $(seq 1 150); do [[ -e "$mq/hold.started" ]] && break; sleep 0.2; done
kill -TERM "$tp" 2>/dev/null; wait "$tp"; rc=$?; touch "$mq/hold.go"
[[ $rc -eq 143 ]] || fail "A86 (c): a pass killed with TERM exits $rc, not 143: $(cat "$tmp/pass-term.out")"; lock_cycle 20 "a pass killed with TERM"
# (a) two passes started together that edit the same line: the second's sofia starts after the first's merge, on a branch made from
# phase-1 after it; both merge
rm -f "$mq/pass-seq" "$mq/line-seen"; echo base > "$p1q/docs/line.md"; git -C "$p1q" add docs/line.md; gc "$p1q" "docs: line"
mqrun env MQ_PASS=line "$script" pass 21 "Q1" none > "$tmp/pass-a1.out" 2>&1 & pa=$!
mqrun env MQ_PASS=line "$script" pass 22 "Q1" none > "$tmp/pass-a2.out" 2>&1 & pb=$!
wait "$pa" "$pb"
grep -qE '^RESULT pass [0-9]+: done \(exit 0; MERGED' "$tmp/pass-a1.out" && grep -qE '^RESULT pass [0-9]+: done \(exit 0; MERGED' "$tmp/pass-a2.out" || fail "A86 (a): two passes that edit the same line did not both merge: $(grep -h '^RESULT' "$tmp/pass-a1.out" "$tmp/pass-a2.out")"
mapfile -t seq < "$mq/pass-seq" 2>/dev/null
x="$(cut -d' ' -f2 <<<"${seq[0]:-}")"; y="$(cut -d' ' -f2 <<<"${seq[2]:-}")"
lre='^start pass-[0-9]+ pass-2[12]$'  # the lock's owner is the asked number (taken before the pass number)
[[ ${#seq[@]} -eq 4 && "${seq[0]}" =~ $lre && "${seq[1]}" == "end $x" && "${seq[2]}" =~ $lre && "${seq[3]}" == "end $y" && "$x" != "$y" ]] || fail "A86 (a): the second pass's sofia started before the first ended, or without the pass lock: $(cat "$mq/pass-seq" 2>&1)"
[[ "$(sed -n 2p "$mq/line-seen" 2>/dev/null)" == "$x" ]] || fail "A86 (a): the second pass's branch was not made from phase-1 after the first's merge: $(cat "$mq/line-seen" 2>&1)"
[[ "$(git -C "$mq" show phase-1:docs/line.md 2>/dev/null)" == "$y" && ! -e "$plk" ]] || fail "A86 (a): phase-1 does not end with the second pass's line, or the lock is left"
# (b) while a pass holds the pass lock (sofia running), a package run takes integ, merges and releases it; pass 30: (a) may use 21-23,
# whichever of its two passes wins the lock
rm -f "$mq/hold.started" "$mq/hold.go"
mqrun env MQ_PASS=hold "$script" pass 30 "Q1" none > "$tmp/pass-b.out" 2>&1 & pw=$!
for _ in $(seq 1 150); do [[ -e "$mq/hold.started" ]] && break; sleep 0.2; done
out="$(mqrun "$script" ron "queue task" --id Q6 --branch p1/q6 --checks typecheck 2>&1)"
grep -q '^RESULT #[0-9]* Q6: MERGED' <<<"$out" && [[ "$(cat "$plk/owner" 2>/dev/null)" == pass-30 && ! -e "$mq/.coord/locks/integ" ]] || fail "A86 (b): a run during a pass holding the pass lock did not merge and release integ (pass lock: $(cat "$plk/owner" 2>&1)): $out"
grep -q 'Q6: integ released after' "$mq/.coord/log.md" || fail "A86 (b): Q6 did not log its integ release"
touch "$mq/hold.go"; wait "$pw"
grep -q '^RESULT pass 30: done (exit 0; nothing to merge)' "$tmp/pass-b.out" || fail "A86 (b): the held pass did not end: $(cat "$tmp/pass-b.out")"; lock_cycle 30 "the held pass"
# (d) a busy lock: past its cap the pass is NOT RUN with no branch, worktree or pass number; a wait is logged once
(cd "$mq" && unset N62_LOCK_PID N62_COORD && tools/devlock.sh acquire pass owner-z 0 >/dev/null)
pc0="$(cat "$mq/.tasks/pass-counter")"; jc0="$(cat "$mq/.tasks/counter")"
r="$(N62_PASS_WAIT=2 mqpass none 40)"
grep -qE '^RESULT pass 40: NOT RUN \(pass lock busy for [0-9]+ s\)$' <<<"$r" || fail "A86 (d): a pass past its wait cap is not NOT RUN (pass lock busy ...): $(cat "$tmp/pass-none.out")"
[[ ! -e "$mq/.tasks/pass-40" && "$(cat "$mq/.tasks/pass-counter")" == "$pc0" && "$(cat "$mq/.tasks/counter")" == "$jc0" && ! -d "$mq/.claude/worktrees/pass-40" ]] && ! git -C "$mq" show-ref --verify --quiet refs/heads/p1/pass-40 || fail "A86 (d): a NOT RUN pass took a number, a branch or a worktree"
grep -qE 'Opus pass 40: NOT RUN \(pass lock busy for [0-9]+ s' "$mq/.coord/log.md" && [[ "$(cat "$plk/owner" 2>/dev/null)" == owner-z ]] || fail "A86 (d): the NOT RUN is not logged, or the holder's lock was touched"
mqpass none 41 > "$tmp/pass-41.res" & pw=$!
sleep 2; (cd "$mq" && unset N62_COORD && tools/devlock.sh release pass owner-z >/dev/null); wait "$pw"
grep -q '^RESULT pass 41: done (exit 0; nothing to merge)' "$tmp/pass-41.res" || fail "A86 (d): the pass that waited did not run: $(cat "$tmp/pass-none.out")"
[[ "$(grep -cE 'Opus pass 41: waited [0-9]+ s for the pass lock$' "$mq/.coord/log.md")" -eq 1 && "$(grep -cE 'Opus pass 41: (waiting for pass|pass taken after|pass still busy)' "$mq/.coord/log.md")" -eq 0 ]] || fail "A86 (d): the wait is not logged once: $(grep 'pass 41' "$mq/.coord/log.md")"
lock_cycle 41 "the pass that waited"
grep -qE 'Opus pass (1[5-9]|20|30): waited' "$mq/.coord/log.md" && fail "A86 (d): a pass that never waited logs a wait"
grep -q 'acquire integ' <<<"$(sed -n '/subcommand: pass/,/subcommand: device/p' "$here/pipeline.sh" | grep 'prompt=')" && fail "A47b: the pass prompt still takes integ"
out="$(mqrun "$script" pass 9 "Q1" none --dry-run 2>&1)"
grep -q "worktree $mq/.claude/worktrees/pass-9 on branch p1/pass-9 from phase-1" <<<"$out" || fail "A85: the pass dry run does not name its worktree and branch: $out"
# A86 (e): the dry run names the pass lock and takes nothing
grep -qF "tools/devlock.sh acquire pass pass-9 9000" <<<"$out" || fail "A86 (e): the pass dry run does not name the pass lock: $out"
[[ ! -e "$plk" && ! -e "$mq/.tasks/pass-9" ]] || fail "A86 (e): the pass dry run took the lock or a pass number"
out="$(mqrun "$script" report 2>&1)"
[[ "$(cat "$mq/report-owner" 2>/dev/null)" == report ]] && [[ ! -e "$mq/.coord/locks/integ" ]] || fail "A47b: the report does not hold integ for its run: $(cat "$mq/report-owner" 2>&1): $out"
# A286: the report writer is told every lane of NIGHT_LANES, [C] too, and to report every lane
grep -qF 'a line with [A], [B] or [C] after its time belongs to that night lane: report every lane' "$mq/report-args" 2>/dev/null || fail "A286: the report prompt does not name lane C ([C]) or every lane: $(grep -o 'a line with[^)]*' "$mq/report-args" 2>&1)"
grep -q 'acquire integ' <<<"$(sed -n '/subcommand: report/,/subcommand: selftest/p' "$here/pipeline.sh" | grep 'prompt=')" && fail "A47b: the report prompt still takes integ"
# A121: a report whose claude exits 1 with the CLI's limit text is a LIMIT (exit 75, integ released); other text keeps today's result
out="$(MQ_REPORT=limit mqrun "$script" report 2>/dev/null)"; rc=$?
[[ $rc -eq 75 && "$out" == "RESULT report: LIMIT" && ! -e "$mq/.coord/locks/integ" ]] || fail "A121: a report at a limit: rc $rc, out '$out'"
grep -q 'Shift report: LIMIT' "$mq/.coord/log.md" || fail "A121: a report at a limit logs no 'Shift report: LIMIT'"
out="$(MQ_REPORT=fail mqrun "$script" report 2>/dev/null)"; rc=$?
[[ $rc -eq 0 && "$out" == "RESULT report: something broke" ]] || fail "A121: a report failing with other text changed: rc $rc, out '$out'"
# A259: a pass and the report log the tokens of their call; their reply files hold the plain text; a limit in the JSON error result is still exit 75
grep -qE 'pipeline #[0-9]+ report: tokens 5k in, 1k out, \$0\.50 \(report sonnet 6k\)$' "$mq/.coord/log.md" || fail "A259: the report logs no tokens line: $(grep 'report:' "$mq/.coord/log.md" | head -n 3)"
rj="$(ls "$mq"/.tasks/report-*/reply.md.json 2>/dev/null | head -n1)"; [[ -n "$rj" ]] || fail "A259: the report's JSON is not kept beside its reply"
grep -qE 'pipeline #[0-9]+ pass-1[5-9]: tokens 5k in, 1k out, \$0\.50 \(sofia opus 6k\)$' "$mq/.coord/log.md" || fail "A259: a pass logs no tokens line: $(grep 'pass-' "$mq/.coord/log.md" | head -n 3)"
[[ "$(head -n1 "$mq/.tasks/pass-15/reply.md")" == "My preface." && -s "$mq/.tasks/pass-15/reply.md.json" ]] || fail "A259: the pass's reply.md is not the plain reply, or its JSON is not kept: $(head -c 120 "$mq/.tasks/pass-15/reply.md")"
# A262: a pass under model-cap sonnet runs sofia on sonnet without the Agent tool
mqrun env N62_MODEL_CAP=sonnet MQ_PASS=line "$script" pass 40 "Q1" none > "$tmp/pass-cap.out" 2>&1
grep -qE 'pipeline #[0-9]+ pass-[0-9]+: tokens .*\(sofia sonnet 6k\)$' "$mq/.coord/log.md" && grep -qE 'spawned sofia \(sonnet\)' "$mq/.coord/log.md" || fail "A262: a capped pass is not sonnet: $(grep -E 'pass-|spawned' "$mq/.coord/log.md" | tail -n 3)"
grep -q 'pass_tools=(--disallowedTools Agent)' "$here/pipeline.sh" && grep -q 'report_tools=(--disallowedTools Agent)' "$here/pipeline.sh" || fail "A262: a capped pass or report may start a subagent"
out="$(MQ_REPORT=limittext mqrun "$script" report 2>/dev/null)"; rc=$?
[[ $rc -eq 75 && "$out" == "RESULT report: LIMIT" ]] || fail "A259: a report whose limit text is plain (not JSON) is not LIMIT: rc $rc, out '$out'"
# the device step holds integ while it builds the APK and releases it before the device run
cat > "$mq/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in *get-state*) echo device;; *"dumpsys battery"*) echo "  level: 80";; *"dumpsys window"*) echo "  isKeyguardShowing=false";; esac
exit 0
STUB
printf '#!/bin/sh\nowner > "%s/build-owner"; mkdir -p dist; echo apk > dist/n62.apk\n' "$mq" > "$p1q/tools/device-build.sh"
printf '#!/bin/sh\nowner > "%s/core-owner"; echo "CORE DEVICE 3/3 (known 0, needs 0)"\n' "$mq" > "$p1q/tools/core-device.sh"
chmod +x "$mq/bin/adb" "$p1q/tools/device-build.sh" "$p1q/tools/core-device.sh"
git -C "$p1q" add tools/core-device.sh; gc "$p1q" "device runner stub"   # A56: the runner comes from the built sha's tree
out="$(mqrun env ANDROID_SERIAL=TESTSERIAL "$script" device 6 2>&1)"
[[ "$(cat "$mq/build-owner" 2>/dev/null)" == device-6 && "$(cat "$mq/core-owner" 2>/dev/null)" == free ]] || fail "A47b: the device step does not hold integ for the build only: build $(cat "$mq/build-owner" 2>&1), core $(cat "$mq/core-owner" 2>&1): $out"
# A47bf1: a start copies the phase-1 node_modules under nodemods only; a stale one takes integ, then nodemods, then host-cpu (npm ci);
# an npm ci of the phase-1 worktree (the queue's, the device build's) and a copy never overlap
node_modules_stale "$p1q/app" && fail "A47bf1: precondition: the phase-1 node_modules are stale after Q5"
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire integ owner-y 0 >/dev/null)
out="$(mqrun env N62_INTEG_WAIT=2 "$script" ron "queue task" --id N1 --branch p1/n1 --checks typecheck 2>&1)"
# grep without -q: under pipefail an early-exiting grep -q SIGPIPEs git log (rc 141) and a present commit read as missing
git -C "$mq" log p1/n1 --format=%s 2>/dev/null | grep '^work p1-n1$' >/dev/null || fail "A47bf1: a start with fresh phase-1 node_modules does not start its worker while integ is held: $out"
[[ -f "$mq/.claude/worktrees/pl-$(sed -n 's/^RESULT #\([0-9]*\) .*/\1/p' <<<"$out" | xargs printf '%03d')-n1/app/node_modules/newdep/package.json" ]] || fail "A47bf1: the fresh start did not copy phase-1's node_modules: $out"
grep -q 'N1: waiting for integ (owner-y)' "$mq/.coord/log.md" && ! grep -q 'NOT MERGED (integ lock busy for 7200 s (node_modules))' <<<"$out" || fail "A47bf1: the fresh start did not reach the queue: $out"
(cd "$mq" && tools/devlock.sh release integ owner-y >/dev/null)
grep -q 'N1: waiting for nodemods' "$mq/.coord/log.md" && fail "A47bf1: a free nodemods lock was waited for"
# nodemods held by another: a fresh start waits for it (logged) and copies nothing meanwhile
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire nodemods owner-z 0 >/dev/null)
out="$(mqrun env N62_NODEMODS_WAIT=2 "$script" ron "queue task" --id N2 --branch p1/n2 --checks typecheck 2>&1)"
git -C "$mq" log --all --format=%s | grep "^work p1-n2$" >/dev/null && fail "A47bf1: a start copied node_modules while another held nodemods: $out"
grep -q 'N2: waiting for nodemods (owner-z)' "$mq/.coord/log.md" && grep -q 'nodemods lock busy' <<<"$out" || fail "A47bf1: the nodemods wait is not logged or not named: $out"
(cd "$mq" && tools/devlock.sh release nodemods owner-z >/dev/null)
# the device step's build (build.sh runs npm ci in the phase-1 worktree) and a start's copy: one after the other
ev="$tmp/nm-events"; : > "$ev"; realcp="$(command -v cp)"
printf '#!/bin/sh\ncat "%s/.coord/locks/nodemods/owner" > "%s/build-nodemods" 2>/dev/null || echo free > "%s/build-nodemods"\necho ci-start >> "%s"; sleep 3; echo ci-end >> "%s"\nmkdir -p dist; echo apk > dist/n62.apk\n' "$mq" "$mq" "$mq" "$ev" "$ev" > "$p1q/tools/device-build.sh"
printf '#!/bin/sh\n[ "$1" = -al ] || exec "%s" "$@"\necho copy-start >> "%s"; "%s" "$@"; rc=$?; echo copy-end >> "%s"; exit $rc\n' "$realcp" "$ev" "$realcp" "$ev" > "$mq/bin/cp"; chmod +x "$mq/bin/cp"
mqrun env ANDROID_SERIAL=TESTSERIAL "$script" device 7 > "$tmp/d7.out" 2>&1 & d7=$!
for _ in $(seq 1 150); do grep -q ci-start "$ev" && break; sleep 0.2; done
mqrun "$script" ron "queue task" --id N3 --branch p1/n3 --checks typecheck > "$tmp/n3.out" 2>&1
wait "$d7"; rm -f "$mq/bin/cp"
# A56: the device step's own copy (its runner's tree) follows its npm ci under the same nodemods hold, then the start's copy
[[ "$(paste -sd' ' "$ev")" == "ci-start ci-end copy-start copy-end copy-start copy-end" ]] || fail "A47bf1: the device build's npm ci and a start's copy overlap: $(paste -sd' ' "$ev"): $(cat "$tmp/d7.out" "$tmp/n3.out")"
[[ "$(cat "$mq/build-nodemods" 2>/dev/null)" == device-7 ]] || fail "A47bf1: the device build runs without nodemods: $(cat "$mq/build-nodemods" 2>&1)"
grep -q '^RESULT #[0-9]* N3: MERGED' "$tmp/n3.out" || fail "A47bf1: the start that waited for the device build did not merge: $(cat "$tmp/n3.out")"
# stale phase-1 node_modules: the start waits for integ (the npm ci path), not just nodemods
rm -f "$p1q/app/node_modules/.package-lock.json"
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire integ owner-y 0 >/dev/null)
n0="$(wc -l < "$mq/npmci-owner")"
out="$(mqrun env N62_INTEG_WAIT=2 "$script" ron "queue task" --id N4 --branch p1/n4 --checks typecheck 2>&1)"
git -C "$mq" log --all --format=%s | grep "^work p1-n4$" >/dev/null && fail "A47bf1: a start with stale phase-1 node_modules started its worker without integ: $out"
grep -q 'N4: waiting for integ (owner-y)' "$mq/.coord/log.md" && grep -q 'integ lock busy' <<<"$out" || fail "A47bf1: a stale start does not wait for integ: $out"
(cd "$mq" && tools/devlock.sh release integ owner-y >/dev/null)
[[ "$(wc -l < "$mq/npmci-owner")" -eq "$n0" ]] || fail "A47bf1: npm ci ran in the phase-1 worktree without integ"
# stale, integ free, nodemods held by a copy: the npm ci waits for nodemods; it never runs under another's copy
(cd "$mq" && unset N62_LOCK_PID && tools/devlock.sh acquire nodemods owner-z 0 >/dev/null)
out="$(mqrun env N62_NODEMODS_WAIT=2 "$script" ron "queue task" --id N5 --branch p1/n5 --checks typecheck 2>&1)"
[[ "$(wc -l < "$mq/npmci-owner")" -eq "$n0" ]] || fail "A47bf1: npm ci in the phase-1 worktree ran while another held nodemods: $out"
grep -q 'N5: waiting for nodemods (owner-z)' "$mq/.coord/log.md" && grep -q 'nodemods lock busy' <<<"$out" || fail "A47bf1: the npm ci path does not wait for nodemods: $out"
(cd "$mq" && tools/devlock.sh release nodemods owner-z >/dev/null)
[[ ! -e "$mq/.coord/locks/nodemods" && ! -e "$mq/.coord/locks/integ" ]] || fail "A47bf1: a run left nodemods or integ held"
# the copy checks for nodemods; the order is in the header and the dry run's setup line
grep -q 'copy_node_modules without the nodemods lock' "$here/pipeline.sh" || fail "A47bf1: copy_node_modules does not check for nodemods"
grep -q '^# Lock order: integ, then nodemods, then host-cpu' "$here/pipeline.sh" || fail "A47bf1: the header does not state the lock order integ, nodemods, host-cpu"
grep -q '^# Lock order: integ, then nodemods, then host-cpu, everywhere, all after the pass lock' "$here/pipeline.sh" || fail "A86: the header's lock order does not put the pass lock first"
grep -q '^setup: .*under nodemods.*integ, then nodemods, then host-cpu' <<<"$("$script" ron "$ron_pkg" --dry-run 2>&1)" || fail "A47bf1: the dry run's setup line does not state the nodemods lock and the order"
# the lock order is stated in the header; the serial time (queue entry to release) of each run is logged
grep -oE 'Q[1-4]: integ released after [0-9]+ s in the queue' "$mq/.coord/log.md" > "$tmp/serial" || true
[[ "$(wc -l < "$tmp/serial")" -eq 5 ]] || fail "A47b: not every queue entry logs its serial time: $(cat "$tmp/serial")"
echo "A47b serial times: $(sed 's/: integ released after / /; s/ s in the queue/ s/' "$tmp/serial" | paste -sd, - | sed 's/,/, /g')"

# A265: a node_modules self-link (app/node_modules/node_modules -> itself) never reaches a copy: copy_node_modules and device_tree
# unlink it in the source first and say so once in the run log; a real directory of that name inside a package is left alone
if ! declare -F nm_selflink_drop >/dev/null; then fail "A265: nm_selflink_drop is not defined in pipeline-lib.sh"; else
  sl="$tmp/selflink"; rm -rf "$sl"; mkdir -p "$sl/integ/app/node_modules/pkg/node_modules/inner" "$sl/wt/app"
  echo p > "$sl/integ/app/node_modules/pkg/package.json"; echo i > "$sl/integ/app/node_modules/pkg/node_modules/inner/package.json"
  ln -s "$sl/integ/app/node_modules" "$sl/integ/app/node_modules/node_modules"
  sl_log="$sl/run.log"; runlog() { echo "$*" >> "$sl_log"; }
  sl_die() { echo "die: $*" >&2; return 1; }
  # copy_node_modules is pipeline.sh's own function: taken from its text, with this test's integ, die and lock flag
  ( eval "$(sed -n '/^copy_node_modules() {/,/^}/p' "$here/pipeline.sh")"
    die() { sl_die "$@"; exit 1; }; integ="$sl/integ"; nodemods_held=1
    copy_node_modules "$sl/wt" ) || fail "A265: copy_node_modules failed on a tree holding a self-link"
  [[ -f "$sl/wt/app/node_modules/pkg/package.json" ]] || fail "A265: the copy lacks the package"
  [[ ! -e "$sl/wt/app/node_modules/node_modules" && ! -L "$sl/wt/app/node_modules/node_modules" ]] || fail "A265: the copy holds the self-link"
  [[ ! -L "$sl/integ/app/node_modules/node_modules" ]] || fail "A265: the source keeps the self-link"
  [[ "$(grep -c 'unlinked the self-link' "$sl_log" 2>/dev/null)" -eq 1 ]] || fail "A265: the run log has not one line about the unlink: $(cat "$sl_log" 2>/dev/null)"
  [[ -f "$sl/wt/app/node_modules/pkg/node_modules/inner/package.json" && -f "$sl/integ/app/node_modules/pkg/node_modules/inner/package.json" ]] || fail "A265: a real node_modules inside a package was touched"
  # device_tree, with the link back in the source
  ln -s "$sl/integ/app/node_modules" "$sl/integ/app/node_modules/node_modules"
  git -C "$sl/integ" init -q -b main; echo t > "$sl/integ/tracked"; git -C "$sl/integ" add tracked; gc "$sl/integ" init
  nodemods_held=1; : > "$sl_log"
  device_tree "$sl/integ" "$(git -C "$sl/integ" rev-parse HEAD)" "$sl/dev" >/dev/null 2>&1 || fail "A265: device_tree failed on a tree holding a self-link"
  [[ -f "$sl/dev/app/node_modules/pkg/package.json" && ! -L "$sl/dev/app/node_modules/node_modules" && ! -L "$sl/integ/app/node_modules/node_modules" ]] || fail "A265: device_tree copied the self-link or left it in the source"
  [[ -f "$sl/dev/app/node_modules/pkg/node_modules/inner/package.json" ]] || fail "A265: device_tree lost a real node_modules inside a package"
  [[ "$(grep -c 'unlinked the self-link' "$sl_log")" -eq 1 ]] || fail "A265: device_tree: the run log has not one line about the unlink"
  nodemods_held=0; unset -f runlog
fi
grep -q 'ln -sT "$wt/app/node_modules" "$scratch/app/node_modules"' "$here/pipeline-redfirst.sh" || fail "A265: red-first's scratch link is not made with ln -sT"

# A51: a timing rerun waits for a quiet host: 1-minute load under half of nproc, checked every 15 s, at most 600 s, then reruns anyway
declare -F quiet_wait >/dev/null || fail "A51: quiet_wait is not defined in pipeline-lib.sh"
if declare -F quiet_wait >/dev/null; then
  ql="$tmp/loadavg"; printf '9.50 8.00 7.00 3/900 12345\n' > "$ql"
  qenv() { N62_NPROC=16 N62_LOADAVG_FILE="$ql" N62_QUIET_EVERY=1 N62_QUIET_MAX="$1" "${@:2}"; }
  # already quiet: no wait, the load is logged
  printf '3.10 5.00 6.00 1/900 1\n' > "$ql"
  out="$(qenv 600 quiet_wait)"; rc=$?
  [[ $rc -eq 0 ]] && grep -q 'load 3.10' <<<"$out" && ! grep -q 'waiting' <<<"$out" || fail "A51: a quiet host (3.10 of 16) is waited for: $out"
  # exactly half is not under half
  printf '8.00 5.00 6.00 1/900 1\n' > "$ql"
  t0=$SECONDS; out="$(qenv 2 quiet_wait)"
  grep -q 'rerunning anyway' <<<"$out" && grep -q 'load 8.00' <<<"$out" || fail "A51: a load of exactly nproc/2 counts as quiet: $out"
  # busy at first, quiet after a moment: the wait ends early and logs the wait and the load
  printf '12.00 9.00 7.00 5/900 1\n' > "$ql"; ( sleep 2; printf '2.00 9.00 7.00 1/900 1\n' > "$ql" ) &
  t0=$SECONDS; out="$(qenv 30 quiet_wait)"; dt=$((SECONDS - t0)); wait
  [[ $dt -lt 15 ]] && grep -q 'load 12.00' <<<"$out" && grep -q 'quiet after' <<<"$out" && grep -q 'load 2.00' <<<"$out" || fail "A51: the wait did not end when the load fell (${dt} s): $out"
  # never quiet: gives up after the limit and reruns anyway
  printf '14.00 9.00 7.00 5/900 1\n' > "$ql"
  t0=$SECONDS; out="$(qenv 3 quiet_wait)"; rc=$?; dt=$((SECONDS - t0))
  [[ $rc -eq 0 && $dt -ge 3 && $dt -lt 15 ]] && grep -q 'rerunning anyway' <<<"$out" || fail "A51: a busy host is not given up after the limit (rc $rc, ${dt} s): $out"
  # an unreadable load file never blocks the rerun
  out="$(N62_NPROC=16 N62_LOADAVG_FILE="$tmp/none" N62_QUIET_EVERY=1 N62_QUIET_MAX=3 quiet_wait)"; rc=$?
  [[ $rc -eq 0 ]] || fail "A51: an unreadable load file fails quiet_wait: $out"
fi
# rerun_timing waits first (golden, vitest and e2e alike), and the wait goes to the run log
sed -n '/^rerun_timing() {/,/^}/p' "$here/pipeline.sh" | grep -q 'quiet_wait' || fail "A51: rerun_timing does not call quiet_wait"
grep -q 'runlog' <(sed -n '/^rerun_timing() {/,/^}/p' "$here/pipeline.sh") || fail "A51: rerun_timing does not log the wait to the run log"

# A56: the device runner reads its own tree (the built sha's files, node_modules hard-linked under nodemods), never the phase-1 worktree
out="$(ANDROID_SERIAL=TESTSERIAL "$script" device 7 --dry-run 2>&1)"
grep -qF 'cp -al '"$integ"'/app/node_modules ' <<<"$out" && grep -qE '\.tasks/device-7/tree/app/node_modules' <<<"$out" || fail "A56: the dry run does not name the run's own node_modules copy: $out"
grep -E 'core-device\.sh' <<<"$out" | grep -qE '\.tasks/device-7/tree/tools/core-device\.sh' || fail "A56: the dry run's runner is not the run's own tree: $out"
sb7="$tmp/sb7"; mkdir -p "$sb7/bin" "$sb7/tools" "$sb7/docs/shifts"; git init -q -b main "$sb7"
cp "$sb/tools/devlock.sh" "$sb7/tools/"; : > "$sb7/docs/shifts/brief.md"; printf 'node_modules/\ndist/\n' > "$sb7/.gitignore"
printf '#!/bin/sh\nmkdir -p app/node_modules/x dist && echo apk > dist/n62.apk\n' > "$sb7/tools/device-build.sh"
cat > "$sb7/tools/core-device.sh" <<'STUB'
#!/bin/sh
d="$(cd "$(dirname "$0")/.." && pwd)"; echo "$d" > "$SB7/runner-dir"
[ -d "$d/app/node_modules/x" ] || { echo "no node_modules in $d/app"; exit 1; }
[ -z "$SB7_FAIL" ] || exit 1
echo "CORE DEVICE 1/1 (known 0, needs 0)"
STUB
cat > "$sb7/bin/adb" <<'STUB'
#!/bin/sh
case "$*" in
  *get-state*) echo device;;
  *"dumpsys battery"*) echo "  level: 80";;
  *"dumpsys window"*) echo "  isKeyguardShowing=false";;
  *install*) rm -rf "$SB7/.claude/worktrees/phase-1/app/node_modules";;   # the other lane's npm ci, mid-step
esac
exit 0
STUB
chmod +x "$sb7/bin/adb" "$sb7/tools/"*; git -C "$sb7" add -A; gc "$sb7" init; git -C "$sb7" branch phase-1
sb7run() { (cd "$sb7" && env -u N62_COORD SB7="$sb7" ANDROID_SERIAL=TESTSERIAL PATH="$sb7/bin:$PATH" "$script" device "$@" 2>&1); }
out="$(sb7run 7)"
grep -q '^RESULT device 7: CORE DEVICE 1/1 ' <<<"$out" || fail "A56: node_modules removed from the phase-1 worktree after the build: the runner did not get its modules: $out"
[[ "$(cat "$sb7/runner-dir" 2>/dev/null)" == "$sb7/.tasks/device-7/tree" ]] || fail "A56: the runner ran from $(cat "$sb7/runner-dir" 2>/dev/null), not .tasks/device-7/tree"
[[ ! -e "$sb7/.tasks/device-7/tree" ]] || fail "A56: the runner's tree is left after a CORE DEVICE line"
out="$(SB7_FAIL=1 sb7run 8)"
grep -q 'DEVICE SKIPPED (runner gave no CORE DEVICE line' <<<"$out" && [[ -d "$sb7/.tasks/device-8/tree/app/node_modules/x" ]] || fail "A56: a failed runner does not keep its tree: $out"
# core-device.sh never downloads: npx --no-install, and a missing Playwright stops at once with a clear line
cd8="$tmp/cd8"; mkdir -p "$cd8/tools" "$cd8/app/node_modules/.bin" "$cd8/bin"; cp "$here/../tools/core-device.sh" "$cd8/tools/"
printf '#!/bin/sh\nexit 0\n' > "$cd8/tools/devlock.sh"; cp "$cd8/tools/devlock.sh" "$cd8/tools/stay-awake.sh"; cp "$cd8/tools/devlock.sh" "$cd8/app/node_modules/.bin/playwright"
cp "$sb7/bin/adb" "$cd8/bin/"; printf '#!/bin/sh\necho "$*" > "%s/npx-args"\necho "CORE DEVICE 1/1 (known 0, needs 0)"\n' "$cd8" > "$cd8/bin/npx"; printf '#!/bin/sh\nexit 0\n' > "$cd8/bin/python3"
chmod +x "$cd8/tools/"* "$cd8/bin/"* "$cd8/app/node_modules/.bin/playwright"
ANDROID_SERIAL=TESTSERIAL PATH="$cd8/bin:$PATH" "$cd8/tools/core-device.sh" >/dev/null 2>&1
grep -q '^--no-install playwright test ' "$cd8/npx-args" 2>/dev/null || fail "A56: core-device.sh calls npx without --no-install: $(cat "$cd8/npx-args" 2>/dev/null)"
rm -f "$cd8/npx-args" "$cd8/app/node_modules/.bin/playwright"
out="$(ANDROID_SERIAL=TESTSERIAL PATH="$cd8/bin:$PATH" "$cd8/tools/core-device.sh" 2>&1)"; rc=$?
[[ $rc -ne 0 && ! -e "$cd8/npx-args" ]] && grep -q 'no Playwright in .*app/node_modules' <<<"$out" || fail "A56: a missing Playwright does not stop core-device.sh at once (rc $rc): $out"

# A54: a HEAD that moves during a census run drops that run (it is neither clean nor flaky) and ends the census
rm -rf "$fk/.tasks"/flakes-*; echo 0 > "$fk/cnt"
out="$(FAKE_MOVE=1 fkrun "$fk/fakev.sh")"
grep -q 'FLAKES 7: ABORTED (HEAD moved during run 2' <<<"$out" || fail "A54: a census run during which HEAD moved is not dropped: $out"
grep -q 'vitest 1 of 5 runs clean, e2e 1 of 5' <<<"$out" || fail "A54: the dropped run is counted: $out"

# A54: the pipeline owns its children. A run killed (TERM, HUP, an outer timeout) during a check releases integ and host-cpu only
# after the check's child has exited, and leaves no child (the stub check starts `timeout 900 sleep`, which moves itself into its own
# process group, as the real checks do).
sbk="$tmp/sbk"; mkdir -p "$sbk/bin" "$sbk/tools" "$sbk/docs/shifts" "$sbk/app/node_modules/x"; git init -q -b main "$sbk"
cat > "$sbk/tools/devlock.sh" <<'STUB'
#!/bin/sh
echo "$1 $2 $3 started=$([ -e "$SBK/child.pid" ] && echo y || echo n) exited=$([ -e "$SBK/child-exited" ] && echo y || echo n)" >> "$SBK/locks.log"
exit 0
STUB
cat > "$sbk/bin/npm" <<'STUB'
#!/bin/sh
case "$*" in
  ci*) mkdir -p node_modules/x; exit 0;;
  *typecheck*) echo $$ > "$SBK/child.pid"; trap 'sleep 1; touch "$SBK/child-exited"; exit 0' TERM HUP INT; timeout 900 sleep 6001 & wait;;
esac
exit 0
STUB
cp "$sb/bin/claude" "$sbk/bin/"; chmod +x "$sbk/tools/devlock.sh" "$sbk/bin/"*; : > "$sbk/docs/shifts/brief.md"; echo t > "$sbk/app/keep"
git -C "$sbk" add -A; gc "$sbk" init; git -C "$sbk" branch phase-1
killcase() {  # <id> <TERM|HUP|timeout> [<sandbox> <sleep marker> <GIAC_OUT> <checks>]: the check case by default; K4-K6 kill an engine build
  local kid="$1" how="$2" sbk="${3:-$sbk}" mark="${4:-6001}" gout="${5-$sbk/engine}" chk="${6:-typecheck}" p i rc=0 bad
  rm -f "$sbk/child.pid" "$sbk/child-exited" "$sbk/locks.log"; : > "$sbk/locks.log"
  if [[ "$how" == timeout ]]; then
    (cd "$sbk" && PATH="$sbk/bin:$PATH" SBK="$sbk" GIAC_OUT="$gout" timeout -k 20 12 "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks "$chk" > "$sbk/out-$kid" 2>&1) & p=$!
  else
    (cd "$sbk" && PATH="$sbk/bin:$PATH" SBK="$sbk" GIAC_OUT="$gout" exec "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks "$chk" > "$sbk/out-$kid" 2>&1) & p=$!
    for i in $(seq 1 300); do [[ -e "$sbk/child.pid" ]] && break; sleep 0.1; done
    kill "-$how" "$p" 2>/dev/null
  fi
  wait "$p" || rc=$?
  [[ -e "$sbk/child.pid" ]] || fail "A54: $how: the stub check never started: $(tail -n 3 "$sbk/out-$kid" 2>/dev/null)"
  [[ "$how" != timeout || $rc -eq 124 ]] || fail "A54: the outer timeout did not end the run with 124 (rc $rc)"
  bad="$(grep -E '^release .* started=y exited=n' "$sbk/locks.log" || true)"
  [[ -z "$bad" ]] || fail "A54: $how: a lock was released while the check's child still ran: $(tr '\n' ';' <<<"$bad")"
  grep -q '^release host-cpu .* started=y exited=y' "$sbk/locks.log" || fail "A54: $how: host-cpu was not released after the child exited: $(tr '\n' ';' < "$sbk/locks.log")"
  grep -q '^release integ .* started=y exited=y' "$sbk/locks.log" || fail "A54: $how: integ was not released after the child exited: $(tr '\n' ';' < "$sbk/locks.log")"
  [[ "$(ps -eo args | grep -c "[s]leep $mark")" -eq 0 ]] || { fail "A54: $how: a child of the check is left"; pkill -f "sleep $mark" || true; }
}
killcase K1 TERM; killcase K2 HUP; killcase K3 timeout
# the engine build is such a child too (a managed engine: GIAC_OUT unset; the stub build-wasm.sh sleeps in a `timeout` group of its own);
# it runs in the main shell under host_cpu_take, so the signal is not held back and host-cpu is dropped after the build has exited
sbe="$tmp/sbe"; mkdir -p "$sbe/bin" "$sbe/tools" "$sbe/docs/shifts" "$sbe/app/node_modules/x" "$sbe/engine/giac/patches"; git init -q -b main "$sbe"
cp "$sbk/tools/devlock.sh" "$sbe/tools/"; cp "$sb/bin/claude" "$sb/bin/npm" "$sbe/bin/"; : > "$sbe/docs/shifts/brief.md"; echo t > "$sbe/app/keep"
printf '#!/bin/sh\necho $$ > "$SBK/child.pid"; trap '"'"'sleep 1; touch "$SBK/child-exited"; exit 0'"'"' TERM HUP INT; timeout 900 sleep 6002 & wait\n' > "$sbe/engine/giac/build-wasm.sh"
chmod +x "$sbe/engine/giac/build-wasm.sh" "$sbe/bin/"*; git -C "$sbe" add -A; gc "$sbe" init; git -C "$sbe" branch phase-1
killcase K4 TERM "$sbe" 6002 "" none; killcase K5 HUP "$sbe" 6002 "" none; killcase K6 timeout "$sbe" 6002 "" none

# A54f1: a TERM (or the outer timeout) during a lock wait ends the run at once: the trap is not held back by a foreground devlock
# acquire. The stub devlock holds integ and blocks host-cpu (its first try, wait 0, is busy; the waiting one sleeps 300 s).
sbw="$tmp/sbw"; mkdir -p "$sbw/bin" "$sbw/tools" "$sbw/docs/shifts" "$sbw/app/node_modules/x"; git init -q -b main "$sbw"
cat > "$sbw/tools/devlock.sh" <<'STUB'
#!/bin/sh
echo "$1 $2 $3" >> "$SBW/locks.log"
if [ "$1" = acquire ] && [ "$2" = host-cpu ]; then
  if [ "${4:-0}" = 0 ]; then exit 1; fi
  touch "$SBW/waiting"; exec sleep 6003
fi
exit 0
STUB
cp "$sbk/bin/claude" "$sbw/bin/"; printf '#!/bin/sh\n[ "$1" = ci ] && mkdir -p node_modules/x\nexit 0\n' > "$sbw/bin/npm"
chmod +x "$sbw/tools/devlock.sh" "$sbw/bin/"*; : > "$sbw/docs/shifts/brief.md"; echo t > "$sbw/app/keep"
git -C "$sbw" add -A; gc "$sbw" init; git -C "$sbw" branch phase-1
waitcase() {  # <id> <TERM|timeout>
  local kid="$1" how="$2" p i rc=0 t0=$SECONDS
  rm -f "$sbw/waiting" "$sbw/locks.log"; : > "$sbw/locks.log"
  if [[ "$how" == timeout ]]; then
    (cd "$sbw" && PATH="$sbw/bin:$PATH" SBW="$sbw" GIAC_OUT="$sbw/engine" timeout -k 20 8 "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks typecheck > "$sbw/out-$kid" 2>&1) & p=$!
  else
    (cd "$sbw" && PATH="$sbw/bin:$PATH" SBW="$sbw" GIAC_OUT="$sbw/engine" exec "$script" ron "sandbox task" --id "$kid" --branch "p1/${kid,,}" --checks typecheck > "$sbw/out-$kid" 2>&1) & p=$!
    for i in $(seq 1 300); do [[ -e "$sbw/waiting" ]] && break; sleep 0.1; done
    t0=$SECONDS; kill -TERM "$p" 2>/dev/null
  fi
  for i in $(seq 1 150); do kill -0 "$p" 2>/dev/null || break; sleep 0.2; done  # at most 30 s; a run still alive then is killed
  if kill -0 "$p" 2>/dev/null; then fail "A54f1: $how: the run is still alive 30 s after the signal"; pkill -KILL -P "$p" 2>/dev/null; kill -KILL "$p" 2>/dev/null; fi
  wait "$p" || rc=$?
  [[ -e "$sbw/waiting" ]] || fail "A54f1: $how: the run never blocked in the host-cpu wait: $(tail -n 3 "$sbw/out-$kid" 2>/dev/null)"
  (( SECONDS - t0 <= 30 )) || fail "A54f1: $how: the run took $((SECONDS - t0)) s to end during a lock wait"
  [[ "$how" != timeout || $rc -eq 124 ]] || fail "A54f1: the outer timeout did not end the run with 124 (rc $rc)"
  grep -q '^release integ ' "$sbw/locks.log" || fail "A54f1: $how: release integ was not logged: $(tr '\n' ';' < "$sbw/locks.log")"
  [[ "$(ps -eo args | grep -c "[s]leep 6003")" -eq 0 ]] || { fail "A54f1: $how: the waiting acquire is left"; pkill -f "sleep 6003" || true; }
}
waitcase W1 TERM; waitcase W2 timeout

# A54: the device step builds under host-cpu, taken after integ and nodemods, with build.sh's own lock off
sb9="$tmp/sb9"; mkdir -p "$sb9/bin" "$sb9/tools" "$sb9/docs/shifts"; git init -q -b main "$sb9"
cp "$sbk/tools/devlock.sh" "$sb9/tools/"; cp "$sb7/tools/core-device.sh" "$sb9/tools/"; cp "$sb7/bin/adb" "$sb9/bin/"
: > "$sb9/docs/shifts/brief.md"; printf 'node_modules/\ndist/\n' > "$sb9/.gitignore"
printf '#!/bin/sh\necho "BUILD NO_LOCK=${NO_LOCK:-}" >> "$SBK/locks.log"\nmkdir -p app/node_modules/x dist && echo apk > dist/n62.apk\n' > "$sb9/tools/device-build.sh"
sed -i '/install\*/d' "$sb9/bin/adb"; chmod +x "$sb9/bin/adb" "$sb9/tools/"*; git -C "$sb9" add -A; gc "$sb9" init; git -C "$sb9" branch phase-1
: > "$sbk/locks.log"; rm -f "$sbk/child.pid" "$sbk/child-exited"
out="$(cd "$sb9" && env -u N62_COORD SB7="$sb9" SBK="$sbk" ANDROID_SERIAL=TESTSERIAL PATH="$sb9/bin:$PATH" "$script" device 9 2>&1)"
got="$(grep -E '^(acquire|release) (integ|nodemods|host-cpu) device-9|^BUILD' "$sbk/locks.log" | sed -E 's/ started=.*//; s/ device-9//' | paste -sd, -)"
want='acquire integ,acquire nodemods,acquire host-cpu,BUILD NO_LOCK=1,release host-cpu,release nodemods,release integ'
[[ "$got" == "$want" ]] || fail "A54: the device build is not under host-cpu inside integ and nodemods with NO_LOCK=1: got '$got', want '$want'; $out"

# A55: a run with no package file stops before the worker; a worker that questions its own task stops before the audit; the two idle shell tests are run
nopkg() { env -u N62_ALLOW_UNPACKAGED_IDS "$script" "$@" 2>&1; }
# (a) A46's call shape: a task text, --id of a package's shape, no docs/shifts/packages/<ID>.md on phase-1
out="$(nopkg annabell "Annabell, A9998: some task text" --id A9998 --dry-run)"; rc=$?
grep -qE '^RESULT #[0-9]+ A9998: NOT MERGED \(no package file for A9998\)$' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: a task text with a package's id and no package file is not stopped (rc $rc): $out"
grep -q '^DRY RUN' <<<"$out" && fail "A55: the run with no package file got past the guard: $out"
out="$(nopkg annabell "x" --id A9998b --branch p1/annabell-x --dry-run)"; rc=$?
grep -qF 'NOT MERGED (no package file for A9998b)' <<<"$out" || fail "A55: an id with a letter suffix is not guarded: $out"
# (b) a pass's FIX line: the id ends in f<n>, the branch is the package's own
for fixid in R82f2 G112f1 A47bf1; do
  out="$(nopkg ron "FIX: the audit found x" --id "$fixid" --branch p1/ron-x --dry-run)"; rc=$?
  [[ $rc -eq 0 ]] && grep -q "DRY RUN: pipeline run [0-9]*, package $fixid," <<<"$out" || fail "A55: the FIX id $fixid is stopped (rc $rc): $out"
done
# (c) a task text with no --id; an id that is not a package's shape
out="$(nopkg ron "free text, no id" --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q 'package task,' <<<"$out" || fail "A55: a task text with no --id is stopped (rc $rc): $out"
out="$(nopkg ron "free text" --id probe-1 --dry-run)"; rc=$?
[[ $rc -eq 0 ]] || fail "A55: an id that is not a package's shape is stopped (rc $rc): $out"
# (d) a package id with its file: by the id alone, and a text run for an existing package
out="$(nopkg ron "$ron_pkg" --id "$ron_pkg" --dry-run)"; rc=$?
[[ $rc -eq 0 ]] && grep -q "package $ron_pkg," <<<"$out" || fail "A55: a package id with its file is stopped (rc $rc): $out"
out="$(nopkg ron "task text for an existing package" --id "$ron_pkg" --branch p1/ron-y --dry-run)"; rc=$?
[[ $rc -eq 0 ]] || fail "A55: a text run for a package that has its file is stopped (rc $rc): $out"
# the sandbox: the guard also stops a real (not dry) run, with a run number, a log line and no worker
sb10="$tmp/sb10"; mkdir -p "$sb10/bin" "$sb10/tools" "$sb10/docs/shifts" "$sb10/app/node_modules/x"; git init -q -b main "$sb10"
cp "$sb/tools/devlock.sh" "$sb10/tools/"; cp "$sb/bin/npm" "$sb10/bin/"; : > "$sb10/docs/shifts/brief.md"; echo t > "$sb10/app/keep"
cat > "$sb10/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"--agent sofia"*) echo audited >> "$SB10/audit-called"; echo APPROVED;;
  *) echo "worker called" >> "$SB10/worker-called"; echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; printf '%s\n' "$SB_REPLY"; [ -z "$SB_SLEEP" ] || sleep "$SB_SLEEP"; exit "${SB_EXIT:-0}";;
esac
STUB
chmod +x "$sb10/bin/claude"; git -C "$sb10" add -A; gc "$sb10" init; git -C "$sb10" branch phase-1
sb10run() { (cd "$sb10" && env -u N62_ALLOW_UNPACKAGED_IDS PATH="$sb10/bin:$PATH" SB10="$sb10" GIAC_OUT="$sb10/engine" "$script" "$@" 2>&1); }
out="$(sb10run annabell "task text" --id A46 --branch p1/annabell-a46 --checks none)"; rc=$?
grep -qE '^RESULT #1 A46: NOT MERGED \(no package file for A46\)$' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: the sandbox run with no package file is not stopped (rc $rc): $out"
[[ ! -e "$sb10/worker-called" ]] || fail "A55: the worker ran although the package file is missing"
grep -q 'pipeline #1 A46: NOT MERGED (no package file for A46)' "$sb10/.coord/log.md" || fail "A55: the stop is not logged"
# (e) the worker questions its own task (the text of .coord/log.md:4248)
rm -f "$sb10/worker-called"
export SB_REPLY='- **Open question:** please regenerate the bundle with the A46 block. Branch `p1/annabell-imestate` suggests an IME-state package.'
out="$(sb10run annabell "task text" --id probe-e1 --branch p1/annabell-e1 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e1: NOT MERGED \(the worker questioned its task' <<<"$out" && [[ $rc -eq 1 ]] || fail "A55: a worker that asks for the bundle to be regenerated is not stopped (rc $rc): $out"
[[ ! -e "$sb10/audit-called" ]] || fail "A55: the audit ran after the worker questioned its task"
export SB_REPLY=$'Last commit abc1234; done.\nOpen question: Needs the user: should Enter in Num refill the line? Default kept (decisions.md).'
out="$(sb10run annabell "task text" --id probe-e2 --branch p1/annabell-e2 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e2: APPROVED, not merged' <<<"$out" && [[ $rc -eq 0 ]] || fail "A55: an Open question that is a 'Needs the user' item stops the run (rc $rc): $out"
[[ -e "$sb10/audit-called" ]] || fail "A55: the audit did not run for a run whose open question is a Needs-the-user item"
# A146: a worker killed at its 4-hour limit (timeout's 124; 137 after its KILL) ends the run: it is not logged as done, and no audit
# and no fix round follow (run 951: 24 of 30 shards measured, "worker done", then a fix round that would have measured again)
rm -f "$sb10/audit-called"; export SB_REPLY='' SB_EXIT=124
out="$(sb10run annabell "task text" --id probe-e3 --branch p1/annabell-e3 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e3: NOT MERGED \(the worker reached the 4-hour limit; branch p1/annabell-e3, worktree ' <<<"$out" && [[ $rc -eq 1 ]] || fail "A146: a worker at its 4-hour limit does not end the run (rc $rc): $out"
[[ ! -e "$sb10/audit-called" ]] || fail "A146: the audit ran after the worker reached its limit"
grep -q 'probe-e3: NOT MERGED (the worker reached the 4-hour limit); branch p1/annabell-e3 kept at ' "$sb10/.coord/log.md" || fail "A146: the limit is not logged"
grep -q 'probe-e3: worker done' "$sb10/.coord/log.md" && fail "A146: a worker at its limit is logged as done"
git -C "$sb10" show-ref --verify --quiet refs/heads/p1/annabell-e3 || fail "A146: the branch of a worker at its limit is not kept"
export SB_EXIT=137
out="$(sb10run annabell "task text" --id probe-e4 --branch p1/annabell-e4 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e4: NOT MERGED \(the worker was killed \(claude exit 137\); branch ' <<<"$out" && [[ $rc -eq 1 ]] || fail "A146: a killed worker does not end the run (rc $rc): $out"
export SB_EXIT=1 SB_REPLY='Last commit abc1234; done.'  # any other exit goes on as before
out="$(sb10run annabell "task text" --id probe-e5 --branch p1/annabell-e5 --checks none --no-merge)"; rc=$?
grep -qE '^RESULT #[0-9]+ probe-e5: APPROVED, not merged' <<<"$out" && [[ $rc -eq 0 ]] || fail "A146: a worker with another exit code is stopped (rc $rc): $out"
unset SB_EXIT
grep -q 'agent_cut "worker of fix round $rounds"' "$here/pipeline.sh" || fail "A146: a fix round's worker at its limit is not checked"
[[ "$(grep -c '\$time_note \$no_wait Reply in at most five lines' "$here/pipeline.sh")" -eq 2 ]] || fail "A146: the worker and the fix prompt do not both name the 4-hour limit"
unset SB_REPLY
# A147: a long worker logs "worker alive" every N62_HEARTBEAT_SECONDS (default 1800), until it ends; the pipeline's own loop (kill -0), no pgrep
export SB_REPLY='Last commit abc1234; done.' SB_SLEEP=6 N62_HEARTBEAT_SECONDS=2
out="$(sb10run annabell "task text" --id probe-h1 --branch p1/annabell-h1 --checks none --no-merge)"; rc=$?
unset SB_SLEEP N62_HEARTBEAT_SECONDS
hb="$(grep -E 'pipeline #[0-9]+ probe-h1: worker alive ' "$sb10/.coord/log.md")"
[[ "$(wc -l <<<"$hb")" -ge 2 && -n "$hb" ]] || fail "A147: a worker running 6 s with a 2 s heartbeat logs fewer than 2 'worker alive' lines: $hb"
grep -qvE '^- [0-9:]+ (\[[ABC]\] )?pipeline #[0-9]+ probe-h1: worker alive [0-9]+ min; last commit ([0-9a-f]+ [0-9]+ min ago|none); reply [0-9]+ kB$' <<<"$hb" && fail "A147: a 'worker alive' line has the wrong form: $hb"
echo "$hb" | head -n1 | sed 's/^/    heartbeat line from the sandbox: /' >&2
ha="$(grep -n 'probe-h1: worker alive ' "$sb10/.coord/log.md" | tail -n1 | cut -d: -f1)"; hd="$(grep -n 'probe-h1: worker done' "$sb10/.coord/log.md" | cut -d: -f1)"
[[ -n "$ha" && -n "$hd" && "$ha" -lt "$hd" ]] || fail "A147: a 'worker alive' line comes after the worker ended ($ha, done $hd)"
grep -q 'probe-h1: worker alive' <<<"$(sed -n "$hd,\$p" "$sb10/.coord/log.md")" && fail "A147: the heartbeat goes on after the worker ended"
grep -qE '^RESULT #[0-9]+ probe-h1: APPROVED, not merged' <<<"$out" || fail "A147: a worker with a heartbeat does not finish as before (rc $rc): $out"
unset SB_REPLY
grep -q 'pgrep' <(sed -n '/^agent_end()/,/^}/p' "$here/pipeline.sh") && fail "A147: agent_end's heartbeat uses pgrep"
# the reply check itself
printf 'x\nOpen question: the package file is missing from the bundle\n' > "$tmp/q-a"; printf 'Open questions: Needs the user: use x or y?\n' > "$tmp/q-b"; printf 'done, no questions\n' > "$tmp/q-c"
printf -- '- Open question: the task text is empty, please resend the spec\n' > "$tmp/q-d"
task_questioned "$tmp/q-a" && task_questioned "$tmp/q-d" || fail "A55: task_questioned misses a worker that says its task is missing"
printf 'Open question: the spec says empty list → what should Ans show?\nOpen question: the task wants an empty state; which wording?\n' > "$tmp/q-e"
printf 'Last commit abc.\nOpen questions:\n- please regenerate the bundle with the A46 block\n\nOther text\n' > "$tmp/q-f"
printf 'Open questions:\n- Needs the user: use x or y?\n- the spec is fine\n\nplease regenerate the bundle (not a question)\n' > "$tmp/q-g"
task_questioned "$tmp/q-e" && fail "A55: task_questioned stops an Open question about a maths spec that says empty"
task_questioned "$tmp/q-f" || fail "A55: task_questioned misses a bullet under an Open questions heading"
task_questioned "$tmp/q-g" && fail "A55: task_questioned reads past the blank line after the heading, or stops a Needs-the-user bullet"
task_questioned "$tmp/q-b" && fail "A55: task_questioned stops a Needs-the-user question"
task_questioned "$tmp/q-c" && fail "A55: task_questioned stops a reply with no question"
# A64 (vg-5): an ordinary remark never fires; a request, a missing task or a "not done" status does (the review's probe at `fb1a252e`)
a64q() { printf '%s\n' "$@" > "$tmp/q-a64"; task_questioned "$tmp/q-a64"; }
a64q 'Last commit 1a2b3c4, done.' 'Open questions: the spec block is wrong about the cap (600 s; the code has 1200 s); I followed the code' && fail "A64: 'the spec block is wrong about Y; I followed Z' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: the package file is missing a test name for c63; I used core-c63' && fail "A64: 'the package file is missing a test name' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: none' 'Note: the task text was incomplete on the label wording; I took the brief'"'"'s' && fail "A64: a remark after 'Open questions: none' fires"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: none' '- the task text is missing (I used the brief)' && fail "A64: a line after 'Open questions: none' is read as an open question"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: x or y? (default x)' 'Note: the task text was incomplete on the label wording' && fail "A64: a Note: field after the open questions is read as one"
a64q 'Last commit 1a2b3c4; done. Not done: step 3 (lo-11 waits for the owner).' 'Open questions: none' && fail "A64: a 'Not done:' list fires as a not-done status"
a64q '**Not done:** none' 'Open questions: none' && fail "A64: '**Not done:** none' fires"
a64q 'Last commit 1a2b3c4, NOT done.' 'Open questions: my task block is missing (bundle has no A46 section)' || fail "A64: 'my task block is missing' does not fire"
a64q 'Last commit 1a2b3c4, done.' 'Open questions: my task block is missing' || fail "A64: 'my task block is missing' alone does not fire"
a64q 'Last commit 1a2b3c4.' 'Open questions: please resend the bundle' || fail "A64: 'please resend the bundle' does not fire"
a64q 'Last commit 1a2b3c4, not done.' 'Open questions: none' || fail "A64: a reply whose done field says not done does not fire"
a64q 'Last commit: 1a2b3c4' 'Done or not done: not done (the probe needs a device)' 'Open questions: none' || fail "A64: 'Done or not done: not done' does not fire"
a64q 'Last commit: 1a2b3c4' 'Done or not done: done' 'Open questions: none' && fail "A64: 'Done or not done: done' fires"
a64q 'Last commit abc. Not done in full: the Teal gallery shots are unchecked.' 'Open questions: none' && fail "A64f1: 'Not done in full: x' fires"
a64q 'Last commit abc.' '- **Not done** in full: x' 'Open questions: none' && fail "A64f1: '- **Not done** in full: x' fires"
a64q 'Last commit abc, NOT done' 'Open questions: none' || fail "A64f1: 'Last commit abc, NOT done' (end of line) does not fire"
# A131: a "Not done, …" list item (a colon later) is a list; "not done, step 2 needs a device" after the commit is the status
a64q 'Last commit abc.' 'Not done, same as phase-1: the gallery shots are out of scope.' 'Open questions: none' && fail "A131: 'Not done, same as phase-1: …' fires"
a64q 'Last commit abc.' '- **Not done, step 2:** the device probe needs the tablet.' 'Open questions: none' && fail "A131: '- **Not done, step 2:** …' fires"
a64q 'Last commit abc, not done, step 2 needs a device' 'Open questions: none' || fail "A131: 'Last commit abc, not done, step 2 needs a device' does not fire"
a64q 'Not done, step 2: x' 'Last commit abc, NOT done' 'Open questions: none' || fail "A131: a list item before a real not-done status hides it"
a64q 'Open questions: the bundle has no A64 section' || fail "A64: 'the bundle has no A64 section' does not fire"
[[ "$(task_question_line "$tmp/q-a64")" == 'Open questions: the bundle has no A64 section' ]] || fail "A64: task_question_line does not print the line that fired: $(task_question_line "$tmp/q-a64")"
grep -q 'task_question_line "$run/' "$here/pipeline.sh" || fail "A64: pipeline.sh does not name the line that fired with task_question_line"
# (f) the idle shell tests (A55; release-guard, A75) are in SELFTESTS (run by `pipeline.sh selftest` and the shell check) and in tools/README.md
for t in tools/manifest-backup.test.sh tools/release-gate.test.sh tools/release-guard.test.sh tools/uiwalk-device.test.sh; do
  printf '%s\n' "${SELFTESTS[@]}" | grep -qx "$t" || fail "A55: $t is not in SELFTESTS"
  [[ -x "$here/../$t" ]] || fail "A55: $t is not executable"
  grep -qF "$(basename "$t")" "$here/../tools/README.md" || fail "A55: tools/README.md does not name $t"
done
# --restore-real puts .orig.real back and leaves .orig (the night setting) untouched
sa="$tmp/sa"; mkdir -p "$sa/bin" "$sa/devices"; printf 'STAY_ON=7\nSCREEN_OFF=2147483647\n' > "$sa/devices/S1.orig"; printf 'STAY_ON=0\nSCREEN_OFF=60000\n' > "$sa/devices/S1.orig.real"
printf '#!/bin/sh\ncase "$*" in *get-state*) echo device;; *"settings put"*) echo "$*" >> "%s/puts";; esac\n' "$sa" > "$sa/bin/adb"; chmod +x "$sa/bin/adb"
PATH="$sa/bin:$PATH" N62_COORD="$sa" "$here/../tools/stay-awake.sh" S1 --restore-real >/dev/null 2>&1; r1=$?
[[ $r1 -eq 0 ]] && grep -q 'stay_on_while_plugged_in 0' "$sa/puts" && grep -q 'STAY_ON=7' "$sa/devices/S1.orig" && [[ -f "$sa/devices/S1.orig.real" ]] || fail "A55: --restore-real does not put .orig.real back and leave .orig alone"
grep -qF 'tools/stay-awake.sh <serial> --restore' "$here/../tools/README.md" && grep -q '\.orig\.real' "$here/../tools/README.md" && grep -q '\.orig\.real' "$here/../tools/stay-awake.sh" || fail "A55: stay-awake.sh and tools/README.md do not say what .orig and .orig.real hold"

# A83: the cheap checks fail first. (a) want_checks: docs, typecheck, size, redfirst, vitest, then golden (its stages follow), e2e, shell
eval "$(sed -n '/^want_checks() {/,/^}/p' "$here/pipeline.sh")"
checks=auto; spec_file="$tmp/spec-red"; changed() { printf '%s\n' app/src/engine/x.ts scripts/gc.sh; }
[[ "$(want_checks)" == docs,typecheck,size,redfirst,vitest,golden,e2e,shell ]] || fail "A83: want_checks is not cheap first: $(want_checks)"
spec_file="$tmp/spec-plain"; changed() { echo docs/x.md; }
[[ "$(want_checks)" == docs,typecheck,vitest ]] || fail "A83: want_checks for a docs diff: $(want_checks)"
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -q '^checks order (auto): docs, typecheck, size' <<<"$out" && grep -q '^pre-flight (auto' <<<"$out" || fail "A83: the dry run shows no order or pre-flight: $(grep -E '^(checks|pre-flight)' <<<"$out")"
# A280: e2e (and size) also run when a file outside app/ that the e2e specs or the app's build read changes. Each case is a diff of that
# one file through want_checks (checks auto, no red-first spec); a docs or engine-only diff plans no e2e, as before.
spec_file="$tmp/spec-plain"
want_for() { want_file="$1"; changed() { printf '%s\n' "$want_file"; }; want_checks; }  # (want_checks has its own local f)
for f in tests/core/core.yaml tests/core/MORNING.md tests/core/showcase.yaml tests/tasks/tasks.yaml tests/tasks/benchmark.yaml tests/fixtures/update-from-ef857a6.json \
         tools/probes/library/beams.txt tools/probes/find-cost.mjs tools/probes/unit-presses.mjs tools/trust/wording.mts tests/golden/entrysweep-known.yaml tools/probes/sweep/gen.ts; do
  [[ ",$(want_for "$f")," == *,e2e,* ]] || fail "A280: a diff of only $f does not plan e2e: $(want_for "$f")"
done
for f in spec/keyboard.yaml spec/unit-pad.yaml spec/units-menu.yaml spec/layout-lock.yaml; do
  w=",$(want_for "$f"),"; [[ "$w" == *,e2e,* && "$w" == *,size,* ]] || fail "A280: a diff of only $f does not plan e2e and size: $(want_for "$f")"
done
[[ "$(want_for tests/core/core.yaml)" == docs,typecheck,vitest,e2e ]] || fail "A280: the core list alone plans more than docs, typecheck, vitest, e2e: $(want_for tests/core/core.yaml)"
# what only the build reads (the About text, the golden files the worker and the About page import): size, no e2e
for f in THIRD_PARTY.md LICENSES/GPL-3.0-or-later.txt tools/third-party/parse.mts tests/golden/precision.yaml engine/giac/patches/0001-a.patch; do
  w=",$(want_for "$f"),"; [[ "$w" == *,size,* && "$w" != *,e2e,* ]] || fail "A280: a diff of only $f is not size without e2e: $(want_for "$f")"
done
# controls: docs plan none of them; the engine plans golden as it did; a change under app/ plans size and e2e as now
[[ "$(want_for docs/05-ui-plan.md)" == docs,typecheck,vitest ]] || fail "A280: a diff of only docs/05-ui-plan.md plans more than docs, typecheck, vitest: $(want_for docs/05-ui-plan.md)"
[[ "$(want_for engine/giac/patches/0001-a.patch)" == docs,trust,typecheck,size,vitest,golden ]] || fail "A280 (A279: the patch count is in trust's README block): a diff of only engine/giac/patches/ is not docs, trust, typecheck, size, vitest, golden: $(want_for engine/giac/patches/0001-a.patch)"
[[ "$(want_for app/src/ui/x.ts)" == docs,typecheck,size,vitest,e2e ]] || fail "A280: a change under app/ does not plan size and e2e: $(want_for app/src/ui/x.ts)"
[[ "$(want_for docs/backlog.md)" == docs,typecheck,vitest ]] || fail "A280: a diff of only docs/backlog.md plans more than docs, typecheck, vitest: $(want_for docs/backlog.md)"
# the list is read from the files: every path outside app/ that an e2e spec (app/test) or the app's build (app/src, app/vite*.ts) reads is selected
# by E2E_RE or BUILD_RE. docs/backlog.md is the one exemption: core.spec checks the `known:` ids against it, but every package ticks its line there.
repo="$(cd "$here/.." && pwd)"
outside_reads() {  # <e2e|build>: the repo paths read from a file at depth d under the repo, as "../" x d then the path
  local root="$repo" f rel d ups; local -a files
  if [[ "$1" == e2e ]]; then mapfile -t files < <(find "$root/app/test" -name '*.ts' -not -path '*/gallery/*')
  else mapfile -t files < <({ find "$root/app/src" -type f \( -name '*.ts' -o -name '*.svelte' \) -not -name '*.test.ts'; find "$root/app" -maxdepth 1 -name 'vite*.ts'; } | sort -u); fi  # the whole of app/src, subfolders too
  for f in "${files[@]}"; do
    rel="${f#"$root"/}"; d="$(tr -cd '/' <<<"$rel" | wc -c)"; ups="$(printf '../%.0s' $(seq 1 "$d"))"
    grep -hoE "[\"'\`]${ups//./\\.}(spec|tests|tools|docs|find|engine|THIRD_PARTY|LICENSES)[^\"'\`?\$]*" "$f" 2>/dev/null | sed -E "s|^.${ups//./\\.}||" | grep -vE '_out|_gen' || true
    grep -hoE "[\"'\`][^\"'\`?\$ ]*_gen/[^\"'\`?\$ ]*" "$f" 2>/dev/null | while IFS= read -r p; do  # A280f1: a generated file, inside app/ too, as gen:<its repo path>
      p="${p:1}"; [[ "$p" == app/* ]] || p="$(realpath -m --relative-to="$root" "$(dirname "$f")/$p")"; echo "gen:$p"
    done
  done | sort -u
}
for kind in e2e build; do
  reads="$(outside_reads "$kind")"; [[ $(wc -l <<<"$reads") -gt 5 ]] || fail "A280: the $kind scan found fewer than 6 paths outside app/: $reads"
  while IFS= read -r p; do
    [[ -n "$p" && "$p" != docs/backlog.md && "$p" != gen:* ]] || continue  # (a gen: line: gen_misses, below)
    if [[ "$kind" == e2e ]]; then printf '%s\n' "$p" | e2e_selected || fail "A280: an e2e spec reads $p, which E2E_RE does not select"
    else printf '%s\n' "$p" | build_selected || fail "A280: the app's build reads $p, which BUILD_RE does not select"; fi
  done <<<"$reads"
done
# A280f1: a generated file (a path with _gen/: gitignored, so in no diff) changes with its sources, which the scan dropped: the app imports the Find
# index (app/src/find/finder.ts) and the build holds it (size-check.ts "Find index asset"), yet a diff of find/ or tools/find-index/ planned
# neither e2e nor size (golden only). Each source alone plans both now.
for f in find/units.yaml find/factors.yaml find/functions.yaml tools/find-index/generate.mjs tools/find-index/units-items.mjs; do
  [[ "$(want_for "$f")" == docs,typecheck,size,vitest,golden,e2e ]] || fail "A280f1: a diff of only $f is not docs, typecheck, size, vitest, golden, e2e: $(want_for "$f")"
done
# gen_sources <repo path of a generated file>: the tracked paths it is generated from, one a line: its generator's folder (this table is the one
# place a generated file is mapped) and every repo path the generator's files read (loadYaml("..."), join(REPO, "...")), without the untracked
# caches (_downloads, _out, _gen). A generated file without a row fails.
gen_sources() {
  local tool
  case "$1" in
    app/src/find/_gen/*/*) return 1;;
    app/src/find/_gen/*) tool=tools/find-index;;  # R506f2: every file the Find index generator writes beside its OUT (find-index.json, leaf-labels.json); app/package.json "index": tools/find-index/generate.mjs
    *) return 1;;
  esac
  echo "$tool/"; grep -rhoE '(loadYaml\(|REPO, )"[^"]+"' "$repo/$tool" | sed -E 's/^[^"]*"//; s/"$//' | grep -vE '_downloads|_out|_gen' | sort -u
}
# R506f2: every file generate.mjs writes is app/src/find/_gen/<name> (OUT, or join(dirname(OUT), "<name>")) and has a gen_sources row: a third generated file
# without one fails here, not in a later branch's build scan. A writeFileSync that is neither is counted and fails the same way.
gen_js="$repo/tools/find-index/generate.mjs"
gen_names="$(grep -oE 'join\(dirname\(OUT\), "[^"]+"\)' "$gen_js" | sed -E 's/.*, "//; s/"\)$//'; grep -oE 'join\(REPO, "app/src/find/_gen/[^"]+"\)' "$gen_js" | sed -E 's|.*_gen/||; s/"\)$//')"
[[ -n "$gen_names" && "$(grep -c 'writeFileSync(' "$gen_js")" -eq $(( $(wc -l <<<"$gen_names") )) ]] || fail "R506f2: generate.mjs has $(grep -c 'writeFileSync(' "$gen_js") writeFileSync calls but $(wc -l <<<"$gen_names") are to a file beside OUT (join(dirname(OUT), \"name\") or the default OUT); map a new write to a name in app/src/find/_gen"
while IFS= read -r n; do
  [[ -n "$n" ]] || continue
  gen_sources "app/src/find/_gen/$n" >/dev/null || fail "R506f2: generate.mjs writes $n beside its OUT file but gen_sources has no row for app/src/find/_gen/$n"
done <<<"$gen_names"
gen_misses() {  # <e2e|build>: a line for each source of a generated file the kind's files read that E2E_RE (build: or BUILD_RE) does not select
  local p g s srcs
  while IFS= read -r p; do
    g="${p#gen:}"; srcs="$(gen_sources "$g")" && [[ $(wc -l <<<"$srcs") -gt 5 ]] || { echo "$g has no row in gen_sources, or fewer than 6 sources: $srcs"; continue; }
    while IFS= read -r s; do
      [[ "$s" != tests/golden ]] || continue  # generate.mjs reads it only to refuse a `golden:` id no file has: no byte of the index comes from it (every branch's vitest check runs npm run index)
      printf '%s\n' "$s" | e2e_selected || echo "$g is generated from $s, which E2E_RE does not select"
      [[ "$1" != build ]] || printf '%s\n' "$s" | build_selected || echo "the app's build holds $g, generated from $s, which BUILD_RE does not select"
    done <<<"$srcs"
  done < <(outside_reads "$1" | grep '^gen:')
}
grep -qxF 'gen:app/src/find/_gen/find-index.json' <<<"$(outside_reads build)" || fail "A280f1: the build scan does not see finder.ts's import of the Find index"
gen_sources app/src/x/_gen/y.json >/dev/null && fail "A280f1: gen_sources maps a generated file it has no row for"
for kind in e2e build; do out="$(gen_misses "$kind")"; [[ -z "$out" ]] || fail "A280f1 ($kind scan): $out"; done
# the scan has teeth: with A280's two lists it names find/ and the generator's folder, for e2e and for size
out="$(E2E_RE='^(app/|spec/|tests/(core|tasks|fixtures)/|tools/(trust/|probes/(library/|find-cost\.mjs$|unit-presses\.mjs$)))'; BUILD_RE='^(app/|spec/|tests/(golden|tasks)/|tools/(trust|third-party)/|THIRD_PARTY\.md$|LICENSES/|engine/giac/patches/)'; gen_misses build)"
for want in 'find/units.yaml, which E2E_RE' 'find/factors.yaml, which E2E_RE' 'tools/find-index/, which E2E_RE' 'find/units.yaml, which BUILD_RE' 'tools/find-index/, which BUILD_RE'; do
  grep -qF "generated from $want does not select" <<<"$out" || fail "A280f1: with A280's lists the scan does not say '$want': $out"
done
grep -qE 'spec/keyboard.yaml|app/src/i18n' <<<"$out" && fail "A280f1: with A280's lists the scan names a source they select: $out"
grep -qE 'oracle-counts|THIRD_PARTY\.md|LICENSES' "$repo/app/vite-plugin-about.ts" || fail "A280: the About plugin no longer reads the files BUILD_RE names; revisit BUILD_RE"
grep -q 'e2e_selected' "$here/pipeline.sh" && grep -q 'build_selected' "$here/pipeline.sh" || fail "A280: pipeline.sh does not use e2e_selected and build_selected"
# (b) the lint rules: a new patch without its README row, a branch without a report commit (brief section 2)
pl="$tmp/pl"; mkdir -p "$pl/engine/giac/patches"; git init -q -b phase-1 "$pl"
printf '| Patch | Why |\n|---|---|\n| `0001-a.patch` | x |\n' > "$pl/engine/giac/patches/README.md"; echo a > "$pl/engine/giac/patches/0001-a.patch"
git -C "$pl" add -A; gc "$pl" base; git -C "$pl" checkout -q -b p1/x
echo b > "$pl/engine/giac/patches/0002-b.patch"; echo a2 > "$pl/engine/giac/patches/0001-a.patch"; git -C "$pl" add -A; gc "$pl" "fix: a patch"
out="$(preflight_lint "$pl")" && fail "A83: preflight_lint passes a new patch without its row and no report"
grep -qx 'lint: engine/giac/patches/0002-b.patch has no row in engine/giac/patches/README.md' <<<"$out" && grep -q '^lint: no report commit' <<<"$out" || fail "A83: preflight_lint reasons: $out"
grep -q '0001-a' <<<"$out" && fail "A83: preflight_lint flags a changed patch that has its row: $out"
printf '| `0002-b.patch` | y |\n' >> "$pl/engine/giac/patches/README.md"; git -C "$pl" add -A
git -C "$pl" -c user.name=t -c user.email=t@t commit -q -m 'report(X): b' -m $'Done: b.\nTests: none.\nNot done: nothing.'
out="$(preflight_lint "$pl")" || fail "A83: preflight_lint refuses a branch with the row and a report: $out"
# the report in brief section 2's own form, a bullet list (`- **Done:** ...`, `- **Tests:** ...`), counts as a report (fix round 1 of run 729)
git -C "$pl" checkout -q -b p1/y phase-1; echo c > "$pl/c.txt"; git -C "$pl" add -A
git -C "$pl" -c user.name=t -c user.email=t@t commit -q -m 'report(Y): c' -m $'- **Done:** x.\n- **Tests:** typecheck 0.\n- **Not done:** nothing.'
out="$(preflight_lint "$pl")" || fail "A83: preflight_lint refuses a report written as brief section 2's bullet list: $out"
# A275: the Docs step's files. The bundle's task section names the docs files the package must change (a numbered `**Docs:**` line, or
# `Docs:` in a free-text task); each must be in the branch's diff against phase-1, or covered by a `Docs not changed: <path>: <why>` line
# of a report commit; backlog.md is never required; a name that resolves to no file is ignored.
dsd="$tmp/dsd"; mkdir -p "$dsd/docs/shifts/packages"; git init -q -b phase-1 "$dsd"
for f in docs/05-ui-plan.md docs/04-architecture.md docs/decisions.md docs/backlog.md docs/README.md; do echo base > "$dsd/$f"; done
echo base > "$dsd/src.txt"; git -C "$dsd" add -A; gc "$dsd" base; git -C "$dsd" checkout -q -b p1/d
dspec() { printf '# Pipeline run 1: X1 for ron on branch p1/d\n\n## Task\n%s\n\n## Files the task names (first 400 lines each; read more yourself if you need it)\nnone\n\n## Your report (brief section 2)\nDocs: docs/04 is in the report text, not the task\n' "$1" > "$tmp/dspec"; echo "$tmp/dspec"; }
dwork() { echo "$RANDOM" >> "$dsd/$1"; git -C "$dsd" add -A; gc "$dsd" "work $1"; }
dreport() { git -C "$dsd" -c user.name=t -c user.email=t@t commit -q --allow-empty -m 'report(X1): x' -m "$(printf -- '- **Done:** x.\n- **Tests:** none.\n%s' "$1")"; }
dwork src.txt; dreport ""
step3='1. Tests first.
2. The change.
3. **Docs:** docs/05:142 says what the line shows (plain) and when the note comes.
**Done when:** it works.'
out="$(docs_step_lint "$dsd" "$(dspec "$step3")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275: a Docs step naming docs/05 and a branch without it is not one lint line (rc $rc): $out"
dwork docs/05-ui-plan.md
out="$(docs_step_lint "$dsd" "$(dspec "$step3")")" || fail "A275: the same branch with docs/05 changed fails: $out"
# two files named, one changed: one line, for the other (docs/decisions.md by its bare name)
step2='3. **Docs:** docs/05 3.1 "Fill the screen" gets the row; decisions.md: R832'"'"'s line rewritten in place (owner, 2026-11-23).'
out="$(docs_step_lint "$dsd" "$(dspec "$step2")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/decisions.md and the branch does not change it' ]] || fail "A275: docs/05 changed, decisions.md named: not one line for docs/decisions.md (rc $rc): $out"
# the same step with the number-less form, the full file name, and an unchanged docs/04 named by its number and by its name
out="$(docs_step_lint "$dsd" "$(dspec '**Docs:** docs/04 2.6 and docs/README.md; docs/05-ui-plan.md: a clause.')")"
[[ "$(wc -l <<<"$out")" -eq 2 ]] && grep -qx 'lint: the Docs step names docs/04-architecture.md and the branch does not change it' <<<"$out" && grep -qx 'lint: the Docs step names docs/README.md and the branch does not change it' <<<"$out" || fail "A275: docs/04 by number and docs/README.md by path are not two lines: $out"
# nothing required: "none", no Docs step, an empty task
for t in '3. **Docs:** none.' '**Docs:** none' '3. **Docs:** none (docs/04 4.3 already says the line is the value).' 'Fix it. Docs: none (G642 changes docs/05).' 'No docs step here: change src.txt.'; do
  out="$(docs_step_lint "$dsd" "$(dspec "$t")")" || fail "A275: '$t' fails: $out"
done
docs_step_lint "$dsd" "$tmp/no-such-spec" >/dev/null || fail "A275: a missing bundle fails the lint"
# a free-text task (a FIX prompt): the sentence after `Docs:`, up to its end
free='While a name prompt is up, a tap on a history row picks the row. Make a tap outside the prompt'"'"'s line a dead press. Docs: one clause in docs/05 3.4 at Presets, that a tap outside the name line is the dead press (R918, R921f1). Tests: red first.'
git -C "$dsd" checkout -q -b p1/e phase-1; dwork src.txt; dreport ""
out="$(docs_step_lint "$dsd" "$(dspec "$free")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275: a free-text task with Docs: docs/05 and no docs change passes (rc $rc): $out"
free2='Docs: one clause in docs/05 3.4. The report names docs/04 too.'
out="$(docs_step_lint "$dsd" "$(dspec "$free2")")"
grep -q 'docs/04' <<<"$out" && fail "A275: a name after the Docs sentence's end is required: $out"
# A287: no way out: a report line 'Docs not changed: <path>: at its budget' covers no file, budgeted or not (a run's docs check only warns
# on a full file, so the run writes its fact in its doc)
git -C "$dsd" checkout -q -b p1/f phase-1; dwork docs/05-ui-plan.md
dreport 'Docs not changed: docs/decisions.md: at its budget (brief section 2).'
out="$(docs_step_lint "$dsd" "$(dspec "$step2")")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/decisions.md and the branch does not change it' ]] || fail "A287: 'Docs not changed: docs/decisions.md: at its budget' still covers decisions.md (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g2 phase-1; dwork docs/05-ui-plan.md
dreport 'Docs not changed: docs/04-architecture.md: at its budget'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1; docs/04 2.6.')")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/04-architecture.md and the branch does not change it' ]] || fail "A287: 'at its budget' still covers docs/04 (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g3 phase-1; dwork src.txt
dreport 'Docs not changed: docs/05-ui-plan.md: at its budget'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1.')")"; rc=$?
[[ $rc -ne 0 && "$out" == 'lint: the Docs step names docs/05-ui-plan.md and the branch does not change it' ]] || fail "A275f1: 'at its budget' covers docs/05, which has no docs-check budget (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g4 phase-1; dwork src.txt
dreport 'Docs not changed: docs/05-ui-plan.md: the prompt allows no other shared file'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/05 3.1.')")"; rc=$?
[[ $rc -ne 0 ]] || fail "A275f1: the old prompt's reason covers docs/05 (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g5 phase-1; dwork src.txt
dreport 'Docs not changed: docs/decisions.md: the prompt allows no other shared file'
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** decisions.md: a line.')")"; rc=$?
[[ $rc -ne 0 ]] || fail "A275f1: a reason that does not start 'at its budget' covers decisions.md (rc $rc): $out"
git -C "$dsd" checkout -q -b p1/g6 phase-1; dwork src.txt
dreport 'Docs not changed: docs/decisions.md: the file is at its budget'
docs_step_lint "$dsd" "$(dspec '3. **Docs:** decisions.md: a line.')" >/dev/null && fail "A275f1: 'the file is at its budget' (not starting at its budget) covers decisions.md"
# A275f1 (the prompts hold the backticks escaped, as source): the worker prompt and the fix round's prompt let the worker change the Docs step's files and ask for npm run size
for pv in worker_prompt fix_prompt; do
  pl="$(grep -m1 "^ *$pv=" "$here/pipeline.sh")"
  grep -qF "the docs files your package's Docs step names" <<<"$pl" || fail "A275f1: the $pv does not allow the Docs step's files"
  grep -qF 'When app/ changed, run \`npm run size\` from app/ before your report; a size failure is yours to fix, or to bring the pin'"'"'s cut for.' <<<"$pl" || fail "A275f1: the $pv does not ask for npm run size when app/ changed"
done
grep -m1 '^worker_prompt=' "$here/pipeline.sh" | grep -qF 'change no other shared file.' && fail "A275f1: the worker prompt still says 'change no other shared file.'"
out="$("$script" ron "$ron_pkg" --dry-run 2>&1)"
grep -qF 'at its budget' <<<"$(grep '^pre-flight' <<<"$out")" && fail "A287: the dry run's pre-flight line still offers the 'at its budget' way out"
grep -qF 'docs (--budgets warn' <<<"$(grep '^pre-flight' <<<"$out")" && grep -qF 'node tools/docs-check.mjs --budgets warn &&' "$here/pipeline.sh" || fail "A287: the run's docs check (pre-flight and queue) does not pass --budgets warn"
# backlog.md is never required; a name that is no file is ignored; a file named with a :line or 's
git -C "$dsd" checkout -q -b p1/h phase-1; dwork src.txt; dreport ""
out="$(docs_step_lint "$dsd" "$(dspec '3. **Docs:** docs/backlog.md: tick the line; backlog.md again; docs/99 and docs/nothing.md do not exist.')")" || fail "A275: backlog.md or a name that is no file is required: $out"
# A124: a round that failed only on this lint is free, as a docs failure is
printf '## docsstep failed (full log: /x/preflight-0-docsstep.log)\n1:lint: the Docs step names docs/05-ui-plan.md and the branch does not change it\n' > "$tmp/ds.fail"
round_free "$tmp/ds.fail" 0 0 || fail "A275: a round that failed only on the Docs step is not free"
round_free "$tmp/ds.fail" 1 0 && fail "A275: a Docs step round with an audit FIX is free"
round_free "$tmp/ds.fail" 0 2 && fail "A275: a third free round is free"
printf '## docsstep failed (x)\n## typecheck failed (x)\n' > "$tmp/ds2.fail"; round_free "$tmp/ds2.fail" 0 0 && fail "A275: docsstep with typecheck is free"
printf '## lint failed (x)\n' > "$tmp/ds3.fail"; round_free "$tmp/ds3.fail" 0 0 && fail "A275: the report/patch lint became free"
grep -qF 'docsstep) docs_step_lint "$wt" "$bundle"' "$here/pipeline.sh" && grep -qF 'for name in lint docsstep docs trust typecheck size' "$here/pipeline.sh" || fail "A275: pipeline.sh does not run docs_step_lint in the pre-flight"
grep -qF 'the Docs step' "$here/pipeline.sh" || fail "A275: the dry run's pre-flight line does not name the Docs step"
# (c) the log line names the excerpt's first failing line (120 characters); the excerpt finds docs-check's and the lint's lines
eval "$(sed -n '/^excerpt() {/,/^}/p' "$here/pipeline.sh")"
printf 'warning (untracked, not counted): x\nbudget: docs/backlog.md is 20.1 kB, over 20 kB\ndocs FAILED (1): 3 links\n' > "$tmp/dl.log"
[[ "$(excerpt "$tmp/dl.log" | head -n1)" == '2:budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A83: the excerpt misses docs-check's failure line: $(excerpt "$tmp/dl.log" | head -n2)"
{ echo '## docs failed (full log: /x/check-0-docs.log)'; excerpt "$tmp/dl.log"; } > "$tmp/ff1"
[[ "$(first_failing_line "$tmp/ff1")" == 'budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A83: first_failing_line: $(first_failing_line "$tmp/ff1")"
printf 'checks failed: red-first (x)\n## redfirst failed (full log: y)\n--- tail ---\n\n  red-first: every new test passes\n' > "$tmp/ff2"
[[ "$(first_failing_line "$tmp/ff2")" == 'red-first: every new test passes' ]] || fail "A83: first_failing_line after the tail mark: $(first_failing_line "$tmp/ff2")"
printf '## e2e failed (full log: z)\n12:  %s\n' "$(printf 'x%.0s' $(seq 1 200))" > "$tmp/ff3"
[[ "$(first_failing_line "$tmp/ff3")" == "$(printf 'x%.0s' $(seq 1 120))" ]] || fail "A83: first_failing_line is not cut to 120 characters"
# A83f1: a passing Playwright line whose title holds the multiplication sign (a check mark, "2×2 matrix") is no failure: the excerpt drops it,
# so first_failing_line names the real failing line, and 200 passing lines do not use up the 150-line cap
{ for i in $(seq 1 200); do printf '  ✓  %s [chromium] › bksp-array.spec.ts:%s › 2×2 matrix (1.2s)\n' "$i" "$i"; done
  printf '  ✘  201 [chromium] › solve.spec.ts:9 › solves x (2.0s)\n'; } > "$tmp/pw.log"
{ echo '## e2e failed (full log: /x/check-0-e2e.log)'; excerpt "$tmp/pw.log"; } > "$tmp/ff4"
[[ "$(first_failing_line "$tmp/ff4")" == '✘  201 [chromium] › solve.spec.ts:9 › solves x (2.0s)' ]] || fail "A83f1: first_failing_line names a passing line: $(first_failing_line "$tmp/ff4")"
grep -qE '^[0-9]+[:-] *✓' "$tmp/ff4" && fail "A83f1: the excerpt keeps a passing (check mark) line"
# A130: a skipped Playwright line (a dash) that holds × and a golden stage line that starts with PASS are no failure either; the log line
# takes its text from pipeline-logs.ts names (<N> failing: <first title>, then one line of every failing test), golden's from its first FAIL line
wt="$(cd "$here/.." && pwd)"
pwl() { printf '  -  1 [chromium-phone] › test/showcase.spec.ts:64:5 › E 72.25 kg × g₀\n  ✘  2 [chromium] › units.spec.ts:10:5 › two × two (1.0s)\n  ✘  3 [chromium] › solve.spec.ts:20:5 › solves x (2.0s)\n\n  1) [chromium] › units.spec.ts:10:5 › two × two ──────\n     Error: x\n  2) [chromium] › solve.spec.ts:20:5 › solves x ──────\n     Error: y\n\n  2 failed\n  1 skipped\n'; }
pwl > "$tmp/pw2.log"
{ echo '## e2e failed (full log: /x/check-0-e2e.log)'; excerpt "$tmp/pw2.log"; echo; } > "$tmp/ff5"
sed '/^--- tail ---$/,$d' "$tmp/ff5" | grep -q 'kg × g₀' && fail "A130: the excerpt keeps a skipped Playwright line"
fail_names e2e "$tmp/pw2.log" "$tmp/ff5.names"
[[ "$(fail_line "$tmp/ff5" "$tmp/ff5.names" | head -n1)" == '## e2e failed (full log: /x/check-0-e2e.log): 2 failing: two × two' ]] || fail "A130: the e2e log line does not name the first real failure: $(fail_line "$tmp/ff5" "$tmp/ff5.names" | head -n1)"
[[ "$(fail_line "$tmp/ff5" "$tmp/ff5.names" | sed -n 2p)" == '    units.spec.ts › two × two; solve.spec.ts › solves x' ]] || fail "A130: the e2e continuation line does not name both failing tests: $(fail_line "$tmp/ff5" "$tmp/ff5.names" | sed -n 2p)"
printf ' FAIL  src/a.test.ts > suite > one × two\n FAIL  src/b.test.ts > other\n Test Files  2 failed (2)\n' > "$tmp/vt.log"
{ echo '## vitest failed (full log: /x/check-0-vitest.log)'; excerpt "$tmp/vt.log"; } > "$tmp/ff6"; fail_names vitest "$tmp/vt.log" "$tmp/ff6.names"
[[ "$(fail_line "$tmp/ff6" "$tmp/ff6.names")" == $'## vitest failed (full log: /x/check-0-vitest.log): 2 failing: suite > one × two\n    src/a.test.ts › suite > one × two; src/b.test.ts › other' ]] || fail "A130: the vitest log line: $(fail_line "$tmp/ff6" "$tmp/ff6.names")"
printf 'PASS steps: PASS step-budget-test: … clock ×1 and ×8\nFAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)\nFAIL interrupt: timed out\nGOLDEN GATE FAILED\n' > "$tmp/gd.log"
{ echo '## golden failed (full log: /x/check-0-golden.log)'; excerpt "$tmp/gd.log"; } > "$tmp/ff7"; fail_names golden "$tmp/gd.log" "$tmp/ff7.names"
grep -qE '^[0-9]+[:-] *PASS ' "$tmp/ff7" && fail "A130: the excerpt keeps a golden PASS stage line"
[[ "$(fail_line "$tmp/ff7" "$tmp/ff7.names" | head -n1)" == '## golden failed (full log: /x/check-0-golden.log): FAIL invariants: 3 known failures, 0 new, 0 now passing; 87.9 s (< 60)' ]] || fail "A130: the golden log line does not name the FAIL stage: $(fail_line "$tmp/ff7" "$tmp/ff7.names" | head -n1)"
# a check with no parsed items (docs, size, typecheck) logs as today, with no continuation line
fail_names docs "$tmp/dl.log" "$tmp/ff1.names"; [[ ! -s "$tmp/ff1.names" ]] || fail "A130: a docs log gave failing-test names"
[[ "$(fail_line "$tmp/ff1" "$tmp/ff1.names")" == '## docs failed (full log: /x/check-0-docs.log): budget: docs/backlog.md is 20.1 kB, over 20 kB' ]] || fail "A130: a docs failure no longer logs as before: $(fail_line "$tmp/ff1" "$tmp/ff1.names")"
[[ "$(fail_line "$tmp/ff1")" == "$(fail_line "$tmp/ff1" "$tmp/ff1.names")" ]] || fail "A130: fail_line without a names file differs"
grep -q 'checks failed (round 0): ## stages failed (full log: [^)]*): sweep NOW PASSING g1' "$s5/.coord/log.md" || fail "A83: the checks-failed line lacks the first failing line: $(grep 'checks failed' "$s5/.coord/log.md")"
# (b), (c) behaviour: --checks auto in a sandbox; a failing pre-flight is a fix round, never enters the queue, never takes integ
pf="$tmp/pf"; mkdir -p "$pf/bin" "$pf/tools" "$pf/docs/shifts" "$pf/app" "$pf/engine/giac/patches"; git init -q -b main "$pf"
printf '#!/bin/sh\necho "$*" >> "%s/locks"\nexit 0\n' "$pf" > "$pf/tools/devlock.sh"
echo 'process.exit(0);' > "$pf/tools/docs-check.mjs"; cp "$pf/tools/docs-check.mjs" "$pf/tools/docs-check.test.mjs"
printf '| Patch | Why |\n|---|---|\n' > "$pf/engine/giac/patches/README.md"; : > "$pf/docs/shifts/brief.md"; echo t > "$pf/app/keep"; echo node_modules/ > "$pf/.gitignore"
printf '#!/bin/sh\ncase "$*" in\n  ci*) mkdir -p node_modules/x;;\n  *"run -s build"*) echo "FAIL start chunk 99.00 kB gzip, over its pin 61.00 kB"; exit 1;;\nesac\nexit 0\n' > "$pf/bin/npm"
cat > "$pf/bin/claude" <<STUB
#!/bin/sh
c() { git add -A; git -c user.name=t -c user.email=t@t commit -q "\$@"; }
case "\$*" in
  *"fix round"*) echo fix >> "$pf/fixes-\$PF_WORK"; echo f >> fix.txt; c -m fix; echo fixed;;
  *) : > "$pf/locks"
     if [ "\$PF_WORK" = patch ]; then echo p > engine/giac/patches/0099-x.patch; c -m "fix: a patch"
     else echo w > app/w.txt; c -m "report: w" -m "Done: w.
Tests: none."; fi; echo done;;
esac
STUB
chmod +x "$pf/bin/"* "$pf/tools/devlock.sh"; git -C "$pf" add -A; gc "$pf" init; git -C "$pf" branch phase-1
pfrun() { (cd "$pf" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$pf/bin:$PATH" GIAC_OUT="$pf/engine" "$@"); }
out="$(PF_WORK=patch pfrun "$script" annabell "pf task" --id F1 --branch p1/f1 2>&1)"
grep -q '^RESULT #[0-9]* F1: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A83: a lint failure in every round does not end as NOT MERGED after two fix rounds: $out"
grep -q 'F1: pre-flight failed (round 0): ## lint failed (full log: [^)]*): lint: engine/giac/patches/0099-x.patch has no row' "$pf/.coord/log.md" || fail "A83: the pre-flight's lint failure is not logged: $(grep F1 "$pf/.coord/log.md")"
grep -q 'F1: in the queue' "$pf/.coord/log.md" && fail "A83: a branch failing the pre-flight entered the queue"
grep -qs 'lint: no report commit' "$pf"/.tasks/*-f1/fix-1.in || fail "A83: the fix round's input lacks the lint reasons"
[[ "$(wc -l < "$pf/fixes-patch" 2>/dev/null)" -eq 2 ]] || fail "A83: the pre-flight failures did not count as the two fix rounds"
grep -qE '^acquire integ' "$pf/locks" && fail "A83: integ taken after the worker (lint): $(cat "$pf/locks")"
out="$(PF_WORK=size pfrun "$script" annabell "pf task" --id F2 --branch p1/f2 2>&1)"
grep -q '^RESULT #[0-9]* F2: NOT MERGED (the pre-flight failed twice' <<<"$out" || fail "A83: a size failure does not end as NOT MERGED after two fix rounds: $out"
grep -q 'F2: pre-flight failed (round 0): ## size failed (full log: [^)]*): FAIL start chunk 99.00 kB' "$pf/.coord/log.md" || fail "A83: the size pre-flight failure is not logged: $(grep F2 "$pf/.coord/log.md")"
grep -qE '^acquire host-cpu' "$pf/locks" || fail "A83: the size pre-flight ran without host-cpu: $(cat "$pf/locks")"
grep -qE '^acquire integ' "$pf/locks" && fail "A83: a failing size pre-flight took integ: $(cat "$pf/locks")"
grep -q 'F2: in the queue' "$pf/.coord/log.md" && fail "A83: a branch failing the size pre-flight entered the queue"
# A124: the size failures are free for two rounds (see the FR cases below), so F2 ended after four fix rounds, not two
[[ "$(wc -l < "$pf/fixes-size" 2>/dev/null)" -eq 4 ]] || fail "A124: a size failure in every round: expected 2 free and 2 counted fix rounds, got $(wc -l < "$pf/fixes-size" 2>/dev/null)"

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
grep '^worker_prompt=' "$here/pipeline.sh" | grep -qF 'npm run trust:refresh' && grep '^worker_prompt=' "$here/pipeline.sh" | grep -qF 'from app/ and commit what it rewrites' || fail "A279: the worker prompt does not name npm run trust:refresh from app/"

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
  *"run -s test:e2e"*) : > "$ab/e2e-running"; echo "e2e \$(git rev-parse HEAD)" >> "$ab/seen"
     ! w "$ab/audit-on" || echo "e2e beside the audit" >> "$ab/seen"; w "$ab/audit-saw-e2e"
     if [ -n "\$AB_E2E_HANG" ] && { [ "\$AB_E2E_HANG" = always ] || [ ! -e "$ab/hung-once" ]; }; then  # A276: a dev server child on PW_PORT, then a long wait (once, or every round)
       : > "$ab/hung-once"; node -e "require('net').createServer().listen(+process.env.PW_PORT)" & echo \$! > "$ab/vite.pid"; echo "\$PW_PORT" >> "$ab/pwport"; sleep 120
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
abrun() { rm -f "$ab/seen" "$ab/locks" "$ab"/audit-* "$ab/e2e-running" "$ab/fixed-once" "$ab/vite.pid" "$ab/pwport" "$ab/hung-once"
  (cd "$ab" && unset N62_COORD PW_PORT N62_LOCK_PID && PATH="$ab/bin:$PATH" GIAC_OUT="$ab/engine" N62_BEHAVIOUR_TOOL="$ab/behaviour.mjs" "$@"); }
out="$(abrun "$script" annabell "ab task" --id B1 --branch p1/b1 --checks docs,typecheck,golden,e2e 2>&1)"
grep -q '^RESULT #[0-9]* B1: MERGED' <<<"$out" || fail "A84: a passing round with APPROVED does not merge: $out"
grep -qx 'golden beside the audit' "$ab/seen" && grep -qx 'e2e beside the audit' "$ab/seen" && grep -qx 'audit beside e2e' "$ab/seen" || fail "A84 (a): the audit does not run beside golden and e2e: $(cat "$ab/seen")"
heads="$(grep -E '^(audit|golden|e2e) [0-9a-f]{40}$' "$ab/seen" | cut -d' ' -f2 | sort -u)"; mp="$(git -C "$ab" log -1 --format=%P phase-1 | cut -d' ' -f2)"
[[ "$(wc -l <<<"$heads")" -eq 1 && "$heads" == "$mp" ]] || fail "A84 (a, c): the audit, the checks and the merge read different commits: $(cat "$ab/seen"); merged $mp"
[[ "$(grep -nx behaviour "$ab/seen" | head -n1 | cut -d: -f1)" -lt "$(grep -nE '^golden [0-9a-f]{40}$' "$ab/seen" | head -n1 | cut -d: -f1)" ]] 2>/dev/null || fail "A84: the behaviour diff does not run before the long checks: $(cat "$ab/seen")"
[[ "$(grep -E '^(acquire|release) host-cpu|^behaviour$' "$ab/locks" | grep -B1 -x behaviour | head -n1)" == "acquire host-cpu"* ]] || fail "A84: the behaviour diff runs without host-cpu: $(cat "$ab/locks")"
grep -q '^audit beside the checks (A84): ' <<<"$("$script" ron "$ron_pkg" --dry-run 2>&1)" || fail "A84: the dry run does not show the audit beside the checks"
grep -q 'the checks run meanwhile; judge the diff' "$here/pipeline.sh" && ! grep -q 'the deterministic checks passed' "$here/pipeline.sh" || fail "A84: the audit prompt still says the checks passed"
# A259: a run's end logs its tokens (the worker's and the audit's counts of the JSON replies), each reply file holds the plain text, the JSON is beside it
tl="$(grep -E 'pipeline #[0-9]+ B1: tokens' "$ab/.coord/log.md")"
grep -qE 'pipeline #[0-9]+ B1: tokens 9k in, 2k out, \$1\.00 \(annabell sonnet 6k, audit opus 6k\); waits [0-9]+ s$' <<<"$tl" && [[ "$(wc -l <<<"$tl")" -eq 1 ]] || fail "A259: the run's tokens line is not 'tokens 9k in, 2k out, \$1.00 (annabell sonnet 6k, audit opus 6k)', once: $tl"
b1d="$(ls -d "$ab"/.tasks/*-b1 | head -n1)"
[[ "$(cat "$b1d/worker-0.log" 2>/dev/null)" == done && "$(cat "$b1d/audit-0.log" 2>/dev/null)" == APPROVED ]] || fail "A259: a reply file does not hold the plain reply text: $(head -c 200 "$b1d/worker-0.log")"
jq -e '.usage.output_tokens == 1200 and .result == "done"' "$b1d/worker-0.log.json" >/dev/null 2>&1 && [[ -s "$b1d/audit-0.log.json" ]] || fail "A259: the JSON is not kept beside the reply (<reply>.json)"
grep -rq -- '--output-format text' "$here/pipeline.sh" "$here/night.sh" && fail "A259: pipeline.sh or night.sh still asks for --output-format text"
grep -q -- 'claude_common=(--permission-mode auto --output-format json' "$here/pipeline.sh" || fail "A259: claude_common is not --output-format json"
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
source "$here/pipeline-auditin.test-part.sh"  # A295: a huge file is a stat line in the audit input and the bundle
source "$here/pipeline-lockwaits.test-part.sh"  # A301: lock waits do not count against the work cap; no hold and wait in the queue
source "$here/pipeline-devicewaits.test-part.sh"  # A303: no hold and wait on host-cpu in the device step, a start or the promotion
source "$here/pipeline-lockheal.test-part.sh"  # A311: a worker's host-cpu dies with the worker; no trading integ and host-cpu in a loop
source "$here/pipeline-idonce.test-part.sh"  # A288: a run refuses an id that a merge on phase-1 already carries
source "$here/pipeline-e2efirst.test-part.sh"  # A309: a fix round after an e2e red runs the failed specs first
[[ $fails -eq 0 ]] || { echo "pipeline.test.sh: $fails failure(s) in $count packages" >&2; exit 1; }
echo "pipeline.test.sh: ok ($count packages)"

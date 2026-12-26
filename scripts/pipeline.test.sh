#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for scripts/pipeline.sh (A10): no agent is started, every call is a --dry-run or fails before a run.
# For every file of docs/shifts/packages/ in the phase-1 worktree (first line "### <agent>, <ID>: ... branch `B`"), the dry run
# exits 0 and names B; a made-up ID exits 2 and names the ID; the tarball dir is printed even when unset.
#   scripts/pipeline.test.sh [path/to/pipeline.sh]      (default: the script next to this test)
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${1:-$here/pipeline.sh}"
# A290: pipeline.sh and the files split out of it, as one text: what the cases that grep or sed the source read
pipeline_src="$(mktemp)"; cat "$here/pipeline.sh" "$here/pipeline-jobs.sh" "$here/pipeline-rounds.sh" > "$pipeline_src"
trap 'rm -f "$pipeline_src"' EXIT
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
grep -q 'mismatch' "$pipeline_src" || fail "pipeline.sh does not compare the e2e count with Playwright's summary"
# point 4: no reused dev server
grep -qE 'reuseExistingServer: *false' "$here/../app/playwright.config.ts" || fail "playwright.config.ts reuses an existing server"
# point 3: a stale dist fails with a message
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp" "$pipeline_src"' EXIT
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
source "$here/pipeline-lib.sh"; source "$here/pipeline-redfirst.sh"; source "$here/pipeline-pwa.sh"  # A274: red_first moved to its own file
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
grep -q 'merge --no-ff --signoff -m "[^"]*" "$audited"' "$pipeline_src" || fail "pipeline.sh does not merge the audited sha"
grep -q 'NOT MERGED (the branch is not the audited HEAD' "$pipeline_src" || fail "pipeline.sh has no NOT MERGED (the branch is not the audited HEAD)"
grep -q 'audited="$(git -C "$wt" rev-parse HEAD)"' "$pipeline_src" || fail "pipeline.sh does not record the audited HEAD"
# point 3: a pass reply is logged from its OPUS PASS line on
printf 'Here is my reply.\n\nOPUS PASS 9\nVERDICT ok\n' > "$tmp/reply.md"
[[ "$(from_opus_pass "$tmp/reply.md" | head -n1)" == "OPUS PASS 9" ]] || fail "from_opus_pass keeps the line before OPUS PASS"
printf 'no form\nat all\n' > "$tmp/reply2.md"
[[ "$(from_opus_pass "$tmp/reply2.md")" == $'no form\nat all' ]] || fail "from_opus_pass drops a reply without OPUS PASS"
grep -q 'from_opus_pass "$run/reply.md" | sed' "$pipeline_src" || fail "pipeline.sh logs the pass reply whole"
# A85 (e): a reply with three OPUS PASS blocks (pass 91's reply.md) is printed once, from its last block
printf 'OPUS PASS 91\nVERDICT: a\n\nOPUS PASS 91\nVERDICT: b\nOPUS PASS 91\nVERDICT: c\nNOTES: n\n' > "$tmp/reply3.md"
[[ "$(from_opus_pass "$tmp/reply3.md")" == $'OPUS PASS 91\nVERDICT: c\nNOTES: n' ]] || fail "A85 (e): from_opus_pass does not print the last block only: $(from_opus_pass "$tmp/reply3.md")"
# G820: casback's nightly line with the time budget's words beside its counts still parses (runs, known = failed - new, new, seed)
printf 'CASBACK NIGHTLY: 1200 questions and 780 laws (seed 20789): 700 checked, 90 skipped as not checkable, 3 failed, total 905.2 s; stopped at the time budget after 811 of 1980; 1 new\n' > "$tmp/cb.out"
[[ "$(nightly_counts "$tmp/cb.out")" == "700 2 1 20789" ]] || fail "G820: nightly_counts does not parse casback's budget line: $(nightly_counts "$tmp/cb.out")"
# point 4: no stray waits in the worker prompt
grep -q 'no_wait="Never start a background loop that waits on a process: pgrep -f' "$pipeline_src" && grep -q '$no_wait Reply in at most five lines: last commit, done' "$pipeline_src" || fail "the worker prompt does not forbid a background wait loop"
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
grep -q 'ln -s "$main/app/node_modules"' "$pipeline_src" && fail "A24: pipeline.sh still links the shared node_modules"
printf 'sh: 1: svelte-check: command not found\n' > "$tmp/m1.log"; printf 'Error: Cannot find module vitest\nnode_modules missing\n' > "$tmp/m2.log"; printf 'error TS2322: x\n' > "$tmp/m3.log"
machine_failure "$tmp/m1.log" >/dev/null || fail "A24: 'command not found' is not a machine failure"
machine_failure "$tmp/m2.log" >/dev/null || fail "A24: 'node_modules missing' is not a machine failure"
printf 'Error: Cannot find module ./foo\nERR_MODULE_NOT_FOUND\n' > "$tmp/m4.log"
machine_failure "$tmp/m4.log" >/dev/null && fail "A24: the worker's own 'Cannot find module ./foo' is a machine failure"
machine_failure "$tmp/m3.log" >/dev/null && fail "A24: a type error is a machine failure"
grep -q 'NOT MERGED (machine: ' "$pipeline_src" || fail "A24: pipeline.sh has no NOT MERGED (machine: ...)"
grep -q 'NOT MERGED (phase-1 worktree not clean)' "$pipeline_src" || fail "A24: pipeline.sh has no NOT MERGED (phase-1 worktree not clean)"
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
grep -q 'node_modules.tmp' "$pipeline_src" || fail "A24: setup_node_modules copies in place (not atomic)"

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
grep -q 'engine_build' "$pipeline_src" && grep -q 'gsl.prev' "$here/pipeline-lib.sh" || fail "A28: pipeline.sh/-lib.sh lack the engine build or the gsl.prev promotion"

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
grep -qE 'HA24BZ2Y|4d42e62f' "$pipeline_src" && fail "A33: pipeline.sh writes a device serial"
grep -q 'DEVICE SKIPPED' "$pipeline_src" || fail "A33: pipeline.sh has no DEVICE SKIPPED"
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
grep -q 'timeout -k 60 1200 tools/device-build.sh' "$pipeline_src" || fail "A35: the device build has no timeout -k 60 1200"
# every timeout of the three scripts (run_agent, pass, report, device, night) escalates to KILL; the adb probes use -k 5, the install -k 30
grep -qE 'timeout [0-9]+ (claude|tools/|"\$integ|adb)' "$pipeline_src" && fail "A35: pipeline.sh has an agent/device timeout without -k"
grep -qE 'timeout [0-9]' "$here/night.sh" && fail "A35: night.sh has a timeout without -k"
for pat in 'timeout -k 60 14400 claude' 'timeout -k 60 7200 claude' 'timeout -k 60 1800 claude'; do  # A147: the worker 4 h, the Opus pass 2 h
  grep -qF "$pat" "$pipeline_src" || fail "A35: no '$pat' in pipeline.sh"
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
grep -q 'golden_selected' "$pipeline_src" || fail "A25: pipeline.sh does not use golden_selected for the golden check"
# A136: every module the golden gate runs (the value-import closure of app/scripts/golden.ts) is selected; a file outside it is not
clo="$(node "$here/../tools/golden-closure.mjs")"  # (A277: one walk; golden_selected reads it from GOLDEN_CLOSURE_LIST)
miss="$(GOLDEN_CLOSURE_LIST="$clo" golden_closure_missing | paste -sd' ' -)"  # A285: the function the golden check runs on a branch
[[ -z "$miss" ]] || fail "A136: modules the golden gate runs are not in GOLDEN_RE: $miss"
[[ "$(GOLDEN_CLOSURE_LIST=$'app/src/x/new.ts\napp/scripts/golden.ts' golden_closure_missing)" == app/src/x/new.ts ]] || fail "A285: golden_closure_missing does not print only the closure file GOLDEN_RE misses (app/src/x/new.ts)"
[[ -z "$(golden_closure_missing)" ]] || fail "A285: golden_closure_missing on the real closure prints: $(golden_closure_missing | paste -sd' ' -)"
grep -qF 'golden_missing_in' "$pipeline_src" && grep -qF 'A136: modules the golden gate runs are not in GOLDEN_RE: ' "$pipeline_src" || fail "A285: the golden check of pipeline.sh does not run golden_closure_missing and fail with the A136 line"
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
ft="$tmp/fakelib"; mkdir -p "$ft/scripts" "$ft/tools"; cp "$here/pipeline-lib.sh" "$here/pipeline-ports.sh" "$ft/scripts/"; echo 'process.exit(3);' > "$ft/tools/golden-closure.mjs"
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
grep -q 'head_is "$integ" "$sha"' "$pipeline_src" || fail "A37: pipeline.sh does not check HEAD between runs"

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
if (process.env["NT_ENTRY"] === "failed") { console.log("> n62-app@0.1.0 engine:copy"); console.log("some npm noise"); console.log("ENTRYSWEEP FAILED: no dev server"); process.exit(1); }
if (process.env["NT_ENTRY"] === "failed-timeout") { console.log("> n62-app@0.1.0 engine:copy"); await new Promise((r) => setTimeout(r, 60_000)); }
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
# A305: the reason is the last line that starts with WORD FAILED or Error, not the first line (npm's echo); a tool with no such line keeps its first line; a timeout keeps "timed out after"
rm -f "$nt/.coord/log.md"; out="$(ntrun env NT_ENTRY=failed)"
grep -qF 'NIGHTLY 7 entrysweep: FAILED (ENTRYSWEEP FAILED: no dev server)' "$nt/.coord/log.md" || fail "A305: a FAILED entrysweep does not name its own FAILED line: $(cat "$nt/.coord/log.md")"
rm -f "$nt/.coord/log.md"; out="$(ntrun env NT_ENTRY=failed-timeout N62_NIGHTLY_TIMEOUT=2)"
grep -qE 'NIGHTLY 7 entrysweep: FAILED \(> n62-app@0.1.0 engine:copy; timed out after 2 s\)' "$nt/.coord/log.md" || fail "A305: a timed-out tool without a FAILED line loses its first line or 'timed out after': $(cat "$nt/.coord/log.md")"
# A291: host-cpu is got once, then busy past the wait: the entry sweep has run and logged before the SKIPPED line
printf '#!/bin/sh\n[ "$1" = acquire ] || exit 0\n[ ! -e "%s/taken" ] || exit 1\n: > "%s/taken"\n' "$nt" "$nt" > "$nt/tools/devlock.sh"
rm -f "$nt/.coord/log.md" "$nt/calls"; out="$(ntrun env)"; rc=$?
got="$(grep -oE 'NIGHTLY 7( [a-z]+)?: (SKIPPED|[0-9]+ runs)' "$nt/.coord/log.md" | paste -sd'|' -)"
[[ $rc -eq 0 && "$got" == 'NIGHTLY 7 entrysweep: 480 runs|NIGHTLY 7: SKIPPED' ]] || fail "A291: a host-cpu wait that fails before the second tool does not leave entrysweep's line, then SKIPPED (rc $rc): $(cat "$nt/.coord/log.md")"
printf '#!/bin/sh\nexit 1\n' > "$nt/tools/devlock.sh"   # every acquire fails: host-cpu is busy past the wait
rm -f "$nt/.coord/log.md" "$nt/calls"; out="$(ntrun env)"; rc=$?
grep -qF 'NIGHTLY 7: SKIPPED (host-cpu)' "$nt/.coord/log.md" && [[ $rc -eq 0 && ! -e "$nt/calls" ]] || fail "A273: a busy host-cpu is not SKIPPED (rc $rc, calls $(cat "$nt/calls" 2>/dev/null)): $(cat "$nt/.coord/log.md")"
grep -qF 'N62_NIGHTLY_TIMEOUT:-1200' "$pipeline_src" && grep -qF 'timeout -k 60 "$2" node "$3" --nightly' "$pipeline_src" || fail "A273: the tools have no 20-minute timeout -k 60"
grep -q '^NIGHTLY_TOOLS=(entrysweep:scripts/entrysweep.ts sweep:scripts/sweep.ts casback:scripts/casback.ts' "$here/pipeline-lib.sh" || fail "A273: pipeline-lib.sh lacks the NIGHTLY_TOOLS list"
# night.sh: the nightly step follows the device step of each pass (the A41 test's sequence holds it too)
out="$(N62_NIGHT_REPLIES="$tmp/replies" N62_NIGHT_NOW=22:00 "$here/night.sh" --dry-run --max-steps 20 2>&1)"
seq="$(grep -E '^[0-9:]+ run: ' <<<"$out" | sed -E 's/^[0-9:]+ run: //')"
want=$'scripts/pipeline.sh pass 7 "A1" "none"\nscripts/pipeline.sh device 7\nscripts/pipeline.sh nightly 7\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh pass 8 "A2" "none"\nscripts/pipeline.sh device 8\nscripts/pipeline.sh nightly 8\nscripts/pipeline.sh ron "R1" --model sonnet --audit-model auto'
[[ "$seq" == "$want" ]] || fail "A273: the run sequence is not pass, device, nightly per pass: $seq"

# A306: a change to the service worker's files plans the pwa check (npm run test:pwa), a change elsewhere does not; its port is the job's own
for f in app/src/pwa.ts app/vite-plugin-pwa-lite.ts app/vite.config.ts app/test-pwa/harden.spec.ts app/test-pwa/offline.spec.ts app/playwright.pwa.config.ts app/pwa/sw.js app/pwa/kill/sw.js app/vite-plugin-csp.ts; do
  printf '%s\n' "$f" | pwa_selected || fail "A306: a diff touching only $f does not plan the pwa check"
done
for f in app/src/ui/Key.svelte app/src/state/updateOffer.svelte.ts app/playwright.config.ts app/test/core.spec.ts docs/backlog.md scripts/pipeline.sh; do
  printf '%s\n' "$f" | pwa_selected && fail "A306: a diff touching only $f plans the pwa check"
done
printf '%s\n' docs/backlog.md app/src/pwa.ts | pwa_selected || fail "A306: a mixed diff with app/src/pwa.ts does not plan the pwa check"
[[ "$(pwa_port 5234)" == 5334 && "$(pwa_port 5200)" == 5300 ]] || fail "A306: pwa_port is not the job's PW_PORT + 100: $(pwa_port 5234)"
grep -q 'pwa_selected <<<"$f"' "$pipeline_src" && grep -q '^      pwa)  ' "$pipeline_src" && grep -qE 'long_check\(\) \{ case "\$1" in golden\|stages\|e2e\|pwa' "$pipeline_src" || fail "A306: pipeline.sh does not plan pwa (pwa_selected), run it (a pwa) case) or count it a long check"
grep -q 'PW_PWA_PORT="$2" timeout 1800 npm run -s test:pwa' "$pipeline_src" || fail "A306: the pwa check does not take PW_PWA_PORT from the run's PW_PORT"
grep '^checks: ' <<<"$("$script" ron "$ron_pkg" --dry-run 2>&1)" | grep -q 'pwa' || fail "A306: the dry run's checks line does not say when pwa runs"

# A297: id_merged answers as before (merge_subject_of beside it is gc's): a FIX id, a plain id, a package id with no file
im="$tmp/im"; mkdir -p "$im/docs/shifts/packages"; git init -q -b main "$im"; for p in R1 R2 R4; do echo x > "$im/docs/shifts/packages/$p.md"; done
git -C "$im" add -A; gc "$im" init; gc "$im" 'Merge p1/a: R1f1 (pipeline run 1)'; gc "$im" 'Merge p1/b: R2 (pipeline run 2)'; gc "$im" 'Merge p1/c: R4 research (R4 and more)'
( builtin cd "$im" || exit 1
  id_merged R1f1 main && id_merged R1 main && id_merged R2 main && id_merged R3 main && ! id_merged R4 main && ! id_merged R3f1 main && ! id_merged -x R1 main ) \
  || fail "A297: id_merged does not answer as before for a FIX id, a plain id and a no-file id"
source "$here/pipeline-queue.test.sh"  # A290
source "$here/pipeline-children.test.sh"  # A290
source "$here/pipeline-rounds.test.sh"  # A290
source "$here/pipeline-ports.test-part.sh"  # A316: a stopped check leaves no dev server behind
source "$here/pipeline-auditin.test-part.sh"  # A295: a huge file is a stat line in the audit input and the bundle
source "$here/pipeline-lockwaits.test-part.sh"  # A301: lock waits do not count against the work cap; no hold and wait in the queue
source "$here/pipeline-devicewaits.test-part.sh"  # A303: no hold and wait on host-cpu in the device step, a start or the promotion
source "$here/pipeline-lockheal.test-part.sh"  # A311: a worker's host-cpu dies with the worker; no trading integ and host-cpu in a loop
source "$here/pipeline-idonce.test-part.sh"  # A288: a run refuses an id that a merge on phase-1 already carries
source "$here/pipeline-e2efirst.test-part.sh"  # A309: a fix round after an e2e red runs the failed specs first
source "$here/pipeline-giacsrc.test-part.sh"  # A315: a patch package reads the patched Giac source in .tasks/giac-src
source "$here/pipeline-emulator.test-part.sh"  # A317: the emulator as a night device
source "$here/pipeline-weight.test-part.sh"  # A250: a heavy branch is refused at the merge sites
source "$here/pipeline-keptwip.test-part.sh"  # A321: a kept worktree left dirty by a cut round is committed first
[[ $fails -eq 0 ]] || { echo "pipeline.test.sh: $fails failure(s) in $count packages" >&2; exit 1; }
echo "pipeline.test.sh: ok ($count packages)"

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A295 (scripts/pipeline-auditin.sh): a huge file reaches the auditor and the worker's bundle as one stat line. Sourced at the end of
# scripts/pipeline.test.sh, never run alone: it uses its fail, tmp, here, script and the A256 sandbox $sy with sy_in.
if [[ -f "$here/pipeline-auditin.sh" ]]; then
  source "$here/pipeline-auditin.sh"
else fail "A295: no scripts/pipeline-auditin.sh"; fi

# the trim alone: a 3 MB one-line JSON file between two small source files
at="$tmp/at"; mkdir -p "$at"; git init -q -b main "$at"
atc() { git -C "$at" add -A; git -C "$at" -c user.name=t -c user.email=t@t commit -q -m "$1"; }
printf 'const a = 1;\n' > "$at/a.ts"; printf '{}\n' > "$at/map.json"; printf 'const z = 1;\n' > "$at/z.ts"; seq 1 3 > "$at/long.txt"; atc base
printf 'const a = 2;\n' > "$at/a.ts"; printf 'const z = 2;\n' > "$at/z.ts"
{ printf '["'; head -c 3000000 /dev/zero | tr '\0' x; printf '"]\n'; } > "$at/map.json"; atc change
atd() { git -C "$at" diff -U5 HEAD~1 HEAD -- "$@"; }
note() { printf '(not shown: %s lines, %s bytes; the auditor may Read the file)\n' "$(wc -l < "$1")" "$(wc -c < "$1")"; }  # <section file>
atd map.json > "$tmp/at.map"; atd > "$tmp/at.diff"
{ atd a.ts; echo 'diff --git a/map.json b/map.json'; note "$tmp/at.map"; atd z.ts; } > "$tmp/at.want"
audit_diff_trim < "$tmp/at.diff" > "$tmp/at.got" 2>/dev/null
cmp -s "$tmp/at.want" "$tmp/at.got" || fail "A295: the huge one-line section is not a stat line between two unchanged sections ($(wc -c < "$tmp/at.got") bytes)"
# control: the huge file as the only change still gets its stat line
[[ "$(audit_diff_trim < "$tmp/at.map" 2>/dev/null)" == "diff --git a/map.json b/map.json"$'\n'"$(note "$tmp/at.map")" ]] || fail "A295: a huge file that is the only change gets no stat line"
# control: no file over a cap: unchanged
atd a.ts z.ts > "$tmp/at.small"; audit_diff_trim < "$tmp/at.small" 2>/dev/null | cmp -s - "$tmp/at.small" || fail "A295: a diff with no file over the caps is changed"
# the byte cap alone (many short lines, over 200 kB), and the end of a section at a header of the sync diff
seq 1 60000 > "$at/long.txt"; atc long; atd long.txt > "$tmp/at.long"
out="$({ cat "$tmp/at.long"; echo '### commit abc next'; echo ' kept'; } | audit_diff_trim 2>/dev/null)"
[[ "$out" == "diff --git a/long.txt b/long.txt"$'\n'"$(note "$tmp/at.long")"$'\n'"### commit abc next"$'\n'" kept" ]] || fail "A295: a section over 200 kB of short lines, or the header after it: $(head -c 300 <<<"$out")"

# through pipeline.sh: both audit inputs and the bundle, in the A256 sandbox, with a huge one-line file on phase-1
ap="$(git -C "$sy" worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/phase-1$/{print w}')"
if [[ -z "$ap" ]]; then git -C "$sy" checkout -q phase-1; ap="$sy"; fi
cp "$at/map.json" "$ap/map.json"; git -C "$ap" add map.json; git -C "$ap" -c user.name=t -c user.email=t@t commit -qm "huge file"
[[ "$ap" != "$sy" ]] || git -C "$sy" checkout -q main
huge_branch() {  # <branch> <merge a side branch: 0|1>: from phase-1, changes the huge file
  git -C "$sy" checkout -q -b "$1" phase-1
  if [[ $2 -eq 1 ]]; then
    git -C "$sy" checkout -q -b "$1-side" main; echo side > "$sy/${1#p1/}.side"; git -C "$sy" add -A; syc -m side
    git -C "$sy" checkout -q "$1"; git -C "$sy" merge -q --no-ff -m "Merge side" "$1-side" >/dev/null 2>&1
  fi
  sed -i 's/^\["x/["y/' "$sy/map.json"; echo SMALLCHANGE > "$sy/small-${2}.txt"; git -C "$sy" add -A; syc -m huge; git -C "$sy" checkout -q main
}
for s in 0 1; do
  huge_branch "p1/at$s" "$s"
  sync_arg=(); [[ $s -eq 0 ]] || sync_arg=(--sync)
  rm -f "$sy/audit.stdin"
  o="$(syrun "$script" ron "see map.json" --id "AT$s" --branch "p1/at$s" --no-worker --checks none --no-merge "${sync_arg[@]}" 2>&1)"
  [[ -s "$sy/audit.stdin" ]] || { fail "A295: AT$s did not reach the audit: $(tail -n 3 <<<"$o")"; continue; }
  [[ "$(wc -c < "$sy/audit.stdin")" -lt 100000 ]] || fail "A295: AT$s: the audit input is $(wc -c < "$sy/audit.stdin") bytes"
  grep -qE '^\(not shown: [0-9]+ lines, [0-9]+ bytes; the auditor may Read the file\)$' "$sy/audit.stdin" && grep -q '^+SMALLCHANGE' "$sy/audit.stdin" || fail "A295: AT$s: the audit input lacks the stat line or the small file"
  if [[ $s -eq 0 ]]; then
    lines="$(git -C "$sy" diff -U5 phase-1...p1/at0 | wc -l)"
    grep -q "^## Diff (git diff -U5 .*, $lines lines)" "$sy/audit.stdin" || fail "A295: the diff header's line count is not the full diff's ($lines)"
  fi
  spec="$(ls -d "$sy"/.tasks/*-at"$s"*/spec.md 2>/dev/null | head -n1)"
  [[ -n "$spec" && "$(wc -c < "$spec")" -lt 100000 ]] || fail "A295: AT$s: the bundle naming a 3 MB one-line file is not under 100 kB (${spec:-no spec.md})"
  grep -qx "### map.json (not shown: 1 lines, $(wc -c < "$at/map.json") bytes; Read it yourself)" "${spec:-/dev/null}" || fail "A295: AT$s: the bundle lacks the stat line of map.json"
done

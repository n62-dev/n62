#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# scripts/pipeline-books.sh (A287): the shared docs keep their books on phase-1. A run's branch never deletes its package file nor
# edits its queue row (A75 did, and 29 of 35 resolve rounds in 11-25..12-03 were brief.md lines two branches had both changed); the
# merge's tree stays the audited tree, and the next commit on phase-1, under integ, is the books: the package file goes, the links to
# it become text, its brief 0c row goes. Also the resolve brief and prompt that a run's resolve round and an Opus pass's share, and
# the pass's two rounds before NOT MERGED (a resolve round on a conflict, a room round on a failing docs check).
# Sourced by scripts/pipeline.sh and the shell tests after scripts/pipeline-lib.sh (NIGHT_LANES, package_shaped, package_link_strip,
# own_sh); not by gc.sh or night.sh.

# fix_shaped <id>: succeeds for a FIX id (<id>f<k>: G112f1, A47bf1).
fix_shaped() { [[ "$1" =~ ^[A-Z][0-9]+[a-z0-9]*f[0-9]+$ ]]; }
# books_rows_drop <brief file> <id> <branch>: deletes, in place, every row of a lane table of brief 0c (the tables after_ids reads)
# whose What cell names <id> first, bare or as a link (for <id>f<k> the base id too), and whose Branch cell is `<branch>`; prints how
# many it deleted (0: the file is untouched).
books_rows_drop() {
  local f="$1" id="$2" br="$3" base="$2" tmp k
  ! fix_shaped "$id" || base="${id%f*}"
  tmp="$(mktemp)"
  awk -F'|' -v id="$id" -v base="$base" -v br="\`$3\`" -v tables="^### (Lane [$NIGHT_LANES] queue|The queue)" '
    /^###? / { lane = ($0 ~ tables) }
    lane && /^\|/ && NF >= 6 {
      w = $3; gsub(/^[ \t]+|[ \t]+$/, "", w); b = $(NF - 2); gsub(/^[ \t]+|[ \t]+$/, "", b)
      if (b == br && (w ~ ("^\\[?" id "([]) ]|$)") || w ~ ("^\\[?" base "([]) ]|$)"))) next
    }
    { print }' "$f" > "$tmp" || { rm -f "$tmp"; return 1; }
  k=$(( $(wc -l < "$f") - $(wc -l < "$tmp") ))
  if [[ $k -gt 0 ]]; then cat "$tmp" > "$f"; fi
  rm -f "$tmp"; echo "$k"
}
# books_after_merge <phase-1 worktree> <merge commit> <id> <branch> <package file or empty>: the books commit on phase-1, right after a
# run's MERGED, under integ, before the engine promotion. A package's run (<package file> = its docs/shifts/packages/<ID>.md, A75's
# pkg_drop) deletes that file and its brief 0c row (books_rows_drop) when it has one; a FIX id deletes the row of its base id on its
# branch with the base's package file (A293: the FIX merged the base) and its own package file when there is one; a FIX id with no row
# and a task text keep nothing (no commit). Every link to a deleted file in tracked Markdown that stays becomes its text (package_link_strip). One commit, `chore(<id>): books after the merge
# (A287)`, checked by `node tools/docs-check.mjs --budgets warn`. Sets books_note (what it did, or why not) and fails when the books
# were not kept: then the worktree is reset to the merge commit. Never changes the run's result (the caller only logs).
books_note=""
books_after_merge() {
  local p1="$1" mc="$2" id="$3" br="$4" pkg="$5" rows=0 brows=0 base="" f g del=() edit=() unl=0 out
  books_note=""
  [[ -n "$pkg" ]] || fix_shaped "$id" || { books_note="none (a task text)"; return 0; }
  books_fail() { books_note="$1"; git -C "$p1" reset -q --hard "$mc" >/dev/null 2>&1 || books_note+="; reset to ${mc:0:9} failed"; return 1; }
  if [[ -f "$p1/docs/shifts/brief.md" ]]; then
    if fix_shaped "$id"; then  # the base's rows first, counted by themselves: only they take the base's file
      base="${id%f*}"
      brows="$(books_rows_drop "$p1/docs/shifts/brief.md" "$base" "$br")" || { books_fail "the brief's rows could not be read"; return 1; }
    fi
    rows="$(books_rows_drop "$p1/docs/shifts/brief.md" "$id" "$br")" || { books_fail "the brief's rows could not be read"; return 1; }
    rows=$((rows + brows))
  fi
  [[ "$rows" -eq 0 ]] || edit+=(docs/shifts/brief.md)
  if [[ -n "$pkg" ]]; then [[ ! -f "$p1/$pkg" ]] || del+=("$pkg")
  elif [[ "$rows" -gt 0 ]]; then
    [[ "$brows" -eq 0 || ! -f "$p1/docs/shifts/packages/$base.md" ]] || del+=("docs/shifts/packages/$base.md")
    [[ ! -f "$p1/docs/shifts/packages/$id.md" ]] || del+=("docs/shifts/packages/$id.md")
  fi
  if [[ ${#del[@]} -eq 0 && "$rows" -eq 0 ]]; then books_note="nothing to keep (no package file, no row of $id on \`$br\`)"; return 0; fi
  for g in "${del[@]}"; do
    while IFS= read -r f; do
      [[ -n "$f" && " ${del[*]} " != *" $f "* ]] || continue  # git rm refuses a file edited here
      package_link_strip "$p1/$f" "$f" "$g" >/dev/null && { edit+=("$f"); unl=$((unl + 1)); }
    done < <(git -C "$p1" grep -lF "$(basename "$g")" -- '*.md' 2>/dev/null || true)
  done
  out="$(mktemp)"
  if ! { { [[ ${#del[@]} -eq 0 ]] || git -C "$p1" rm -q -- "${del[@]}"; } && { [[ ${#edit[@]} -eq 0 ]] || git -C "$p1" add -- "${edit[@]}"; } &&
         git -C "$p1" commit -q -s -m "chore($id): books after the merge (A287)"; } > "$out" 2>&1; then
    books_fail "commit failed: $(tail -n 1 "$out" | cut -c1-160)"; rm -f "$out"; return 1
  fi
  if ! (cd "$p1" && timeout -k 10 300 node tools/docs-check.mjs --budgets warn) > "$out" 2>&1 < /dev/null; then
    books_fail "docs check failed: $(grep -m1 -vE '^(warning|[[:space:]]*$)' "$out" | cut -c1-160)"; rm -f "$out"; return 1
  fi
  rm -f "$out"
  books_note="$(git -C "$p1" rev-parse --short HEAD): ${del[*]:-no package file} deleted, $rows row(s) of $id on \`$br\` deleted, the links to it unlinked in $unl file(s)"
}
# books_dry <id> <branch> <package file or empty> <phase-1 worktree>: the dry run's line for the books step.
books_dry() {
  if [[ -z "$3" ]] && ! fix_shaped "$1"; then echo "books (A287): none (a task text: no package file or row is touched)"; return 0; fi
  local what="$3 deleted, the links to it unlinked in every tracked Markdown file, and the brief 0c row whose What names $1 first and whose Branch is \`$2\`"
  [[ -n "$3" ]] || what="the brief 0c row whose What names ${1%f*} or $1 first and whose Branch is \`$2\` deleted, with docs/shifts/packages/${1%f*}.md when the row is ${1%f*}'s and docs/shifts/packages/$1.md when there is one, the links to them unlinked (a FIX id with no row: nothing)"
  echo "books (A287): after MERGED, under integ in $4, before the engine promotion: one commit on phase-1, chore($1): books after the merge (A287): $what; checked by node tools/docs-check.mjs --budgets warn; a failure logs WARN books not kept: <why> and resets $4 to the merge commit (the RESULT stays MERGED). The branch itself deletes nothing (the merge's tree is the audited tree)"
}

# resolve_brief <worktree> <branch> <conflicting files, one a line>: a resolve round's stdin: the files and their conflict markers.
resolve_brief() {
  local f marks
  echo "## merging phase-1 into $2 conflicts in:"; echo "$3"; echo  # a file without markers (modify/delete) makes grep exit 1: never the run's end
  while IFS= read -r f; do echo "### $f"; marks="$(grep -nE '^(<<<<<<<|=======|>>>>>>>)' "$1/$f" 2>/dev/null | head -n 40 || true)"; echo "${marks:-no conflict markers: a modify/delete conflict (one side deleted the file, the other changed it); keep the file (git add) or delete it (git rm)}"; done <<<"$3"
}
# resolve_prompt <agent> <branch> <package>: the resolve round's prompt, one text for a run and a pass.
resolve_prompt() {
  echo "You are $1 on branch $2 in your own worktree, a merge of phase-1 is in progress with conflicts (files and conflict markers on stdin) for package $3. Resolve every conflict keeping both sides' intent, git add the files and finish the merge with git commit -s (and your model's trailer). Run the typecheck. Reply in at most three lines."
}
# merge_unfinished <worktree>: succeeds while a merge is still in progress or a file is still unmerged.
merge_unfinished() { git -C "$1" rev-parse -q --verify MERGE_HEAD >/dev/null || [[ -n "$(git -C "$1" diff --name-only --diff-filter=U)" ]]; }

# ---- the Opus pass's rounds before NOT MERGED (A287); main shell only, in the pass block of pipeline.sh (wt, run, n, pbranch, pass_model,
# pass_tools, claude_common, coord) ----
# pass_round <name> <stdin file> <prompt>: one fresh sofia in the pass's worktree, 30 minutes at most; her reply in $run/<name>.md.
# shellcheck disable=SC2154  # wt, run, n, pass_model, pass_tools, claude_common: the pass block of pipeline.sh
pass_round() {
  own_sh 'export N62_LOCK_PID=$$; cd "$1" && shift && timeout -k 60 1800 claude "$@"' "$wt" -p --agent sofia --model "$pass_model" --effort high "${claude_common[@]}" ${pass_tools[@]+"${pass_tools[@]}"} -n "pass-$n-$1" "$3" < "$2" > "$run/$1.md" 2> "$run/$1.err" || true
  claude_unwrap "$run/$1.md" sofia "$run/tokens.tsv"
}
# pass_resolve <conflicting files>: one resolve round (the runs' brief and prompt) on the pass's merge of phase-1; succeeds when the merge
# is finished and nothing is left uncommitted.
# shellcheck disable=SC2154  # pbranch: the pass block of pipeline.sh
pass_resolve() {
  resolve_brief "$wt" "$pbranch" "$1" > "$run/resolve.txt"
  log "Opus pass $n: conflict merging phase-1 into $pbranch ($(paste -sd' ' - <<<"$1")): one resolve round (sofia)"
  pass_round resolve "$run/resolve.txt" "$(resolve_prompt sofia "$pbranch" "pass-$n")"
  ! merge_unfinished "$wt" && integ_clean "$wt"
}
# pass_room <docs-check log>: one room round: the failing lines, decisions.md "The docs budgets stay" and the archive rules (rules
# section 10) on stdin; succeeds when she committed everything (the caller runs the docs check again).
pass_room() {
  { echo "## node tools/docs-check.mjs fails on $pbranch after phase-1 was merged in"; grep -vE '^[[:space:]]*$' "$1" | head -n 40; echo
    echo "## docs/decisions.md: The docs budgets stay"; awk '/^- \*\*The docs budgets stay/ { on = 1; print; next } on && /^  / { print; next } { on = 0 }' "$wt/docs/decisions.md" 2>/dev/null; echo
    echo "## The archive rules (docs/shifts/rules.md section 10)"; awk '/^## 10\./ { on = 1 } /^## / && !/^## 10\./ { on = 0 } on' "$wt/docs/shifts/rules.md" 2>/dev/null; } > "$run/room.txt"
  log "Opus pass $n: docs check failed after merging phase-1: one room round (sofia)"
  pass_round room "$run/room.txt" "Room round for pass-$n on branch $pbranch in your own worktree $wt: after phase-1 was merged into the branch, node tools/docs-check.mjs fails (its lines on stdin, then the budget rule and the archive rules). Make it pass: make room as the rules on stdin say (move settled entries' full texts to the archive, keeping a short line and every rule still in force; never cut an open line or a text you cannot place), mend a broken link or index line. Run node tools/docs-check.mjs until it passes, commit with git commit -s and the Opus trailer, leave nothing uncommitted, switch no branch, take no lock. Reply in at most three lines."
  integ_clean "$wt"
}

# id_once (A288): a run whose own id a merge on phase-1 already carries ends here, before its branch lock and any worker (G622f2 named two
# merges). Only an id of an id's shape: free text runs as "task". A dry run notes it and goes on (a FIX id's package file stays). Reads
# pipeline.sh's id, dry and tasks; main shell only.
id_once() {
  local h why
  [[ "$id" =~ ^[A-Z][0-9]+[a-z0-9]*$ ]] || return 0
  h="$(id_merged -x "$id" phase-1)" || return 0
  why="the id $id is already merged as $h: mint a new id"
  if [[ $dry -eq 1 ]]; then echo "id: $why (a real run stops here: exit 1)"; return 0; fi
  n="$(take_number "$tasks")" || die "the counter lock is busy"
  runno="$n"; log "pipeline #$n $id: NOT MERGED ($why)"
  echo "RESULT #$n $id: NOT MERGED ($why)"; exit 1
}

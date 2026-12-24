#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A315 (engine/giac/src-view.sh, scripts/pipeline.sh): a patch package's worker reads Giac's source, patched, in .tasks/giac-src (the deny
# rules of .claude/settings.json keep it out of engine/giac/_build and _downloads). Sourced at the end of scripts/pipeline.test.sh, never run
# alone: it uses its fail, tmp, here, script, gc and JOUT. A fake tarball (the pinned name, one file src/a.cc) and fake patches.
gs="$tmp/giacsrc"; mkdir -p "$gs/engine/giac/patches" "$gs/dl" "$gs/mk/giac-2.1.0/src" "$gs/o/a/src" "$gs/o/b/src"
cp "$here/../engine/giac/build-wasm.sh" "$gs/engine/giac/"; cp "$here/../engine/giac/src-view.sh" "$gs/engine/giac/" 2>/dev/null
printf 'one\ntwo\nthree\n' > "$gs/mk/giac-2.1.0/src/a.cc"
tar -czf "$gs/dl/giac_2.1.0-1.tar.gz" -C "$gs/mk" giac-2.1.0
gs_patch() {  # <file name> <from> <to>: a patch of src/a.cc turning the line <from> into <to>
  local d="$gs/o"; printf 'one\ntwo\nthree\n' > "$d/a/src/a.cc"; sed "s/^$2\$/$3/" "$d/a/src/a.cc" > "$d/b/src/a.cc"
  (cd "$d" && diff -u a/src/a.cc b/src/a.cc | sed '1s/\t.*//; 2s/\t.*//') > "$gs/engine/giac/patches/$1" || true
}
gs_patch 0001-first.patch one ONE
# the second patch applies on top of the first: its context is the first's result
printf 'ONE\ntwo\nthree\n' > "$gs/o/a/src/a.cc"; printf 'ONE\nTWO\nthree\n' > "$gs/o/b/src/a.cc"
(cd "$gs/o" && diff -u a/src/a.cc b/src/a.cc | sed '1s/\t.*//; 2s/\t.*//') > "$gs/engine/giac/patches/0002-second.patch" || true
sv() { N62_DL_DIR="$gs/dl" "$gs/engine/giac/src-view.sh" "$@"; }
sv_out="$gs/out"
if [[ ! -x "$gs/engine/giac/src-view.sh" ]]; then fail "A315: engine/giac/src-view.sh is missing or not executable"
else
  p="$(sv "$sv_out" 2>"$gs/err")"; rc=$?
  [[ $rc -eq 0 && "$p" == "$sv_out/giac-2.1.0-p0002" ]] || fail "A315: src-view.sh with two patches does not print <out>/giac-2.1.0-p0002 (rc $rc): $p $(cat "$gs/err")"
  [[ "$(cat "$p/src/a.cc" 2>/dev/null)" == $'ONE\nTWO\nthree' ]] || fail "A315: src-view.sh does not apply both patches in order: $(cat "$p/src/a.cc" 2>&1)"
  [[ "$(sv --path "$gs/nowhere")" == "$gs/nowhere/giac-2.1.0-p0002" && ! -e "$gs/nowhere" ]] || fail "A315: src-view.sh --path makes something or prints another path"
  echo mark > "$p/mark"; p2="$(sv "$sv_out" 2>&1)"
  [[ "$p2" == "$p" && -f "$p/mark" ]] || fail "A315: a second call with the same patches does not leave the directory alone (stamp): $p2"
  # a new patch: a fresh directory, the old one dropped
  printf 'ONE\nTWO\nthree\n' > "$gs/o/a/src/a.cc"; printf 'ONE\nTWO\nTHREE\n' > "$gs/o/b/src/a.cc"
  (cd "$gs/o" && diff -u a/src/a.cc b/src/a.cc | sed '1s/\t.*//; 2s/\t.*//') > "$gs/engine/giac/patches/0003-third.patch" || true
  p3="$(sv "$sv_out" 2>"$gs/err")"; rc=$?
  [[ $rc -eq 0 && "$p3" == "$sv_out/giac-2.1.0-p0003" && "$(cat "$p3/src/a.cc")" == $'ONE\nTWO\nTHREE' && ! -e "$p3/mark" ]] || fail "A315: a new patch does not give a fresh giac-2.1.0-p0003 (rc $rc): $p3 $(cat "$gs/err")"
  [[ ! -e "$p" ]] || fail "A315: the old directory $p stays after a new patch"
  [[ "$(ls -A "$sv_out" | grep -v '^\.' | paste -sd' ')" == giac-2.1.0-p0003 ]] || fail "A315: $sv_out holds more than the one directory: $(ls -A "$sv_out" | paste -sd' ')"
  # a patch that does not apply: non-zero, named, and nothing half made
  printf 'x\ny\nz\n' > "$gs/o/a/src/a.cc"; printf 'x\nY\nz\n' > "$gs/o/b/src/a.cc"
  (cd "$gs/o" && diff -u a/src/a.cc b/src/a.cc | sed '1s/\t.*//; 2s/\t.*//') > "$gs/engine/giac/patches/0004-bad.patch" || true
  out="$(sv "$sv_out" 2>&1)"; rc=$?
  [[ $rc -ne 0 ]] && grep -q '0004-bad.patch' <<<"$out" || fail "A315: a patch that does not apply does not exit non-zero naming it (rc $rc): $out"
  [[ ! -e "$sv_out/giac-2.1.0-p0004" ]] || fail "A315: a failed patch leaves a giac-2.1.0-p0004"
fi
grep -q 'src-view.sh' "$here/../tools/README.md" && grep -q 'src-view.sh' "$here/../engine/giac/patches/README.md" || fail "A315: tools/README.md and engine/giac/patches/README.md do not name src-view.sh"

# The bundle: a gorge package naming engine/giac/patches gets the line "Giac source, patched: <path>"; any other package does not
out="$("$script" gorge "Write a patch: see engine/giac/patches and the cause in sym2poly.cc" --id G9 --dry-run 2>&1)"
grep -qE '^Giac source, patched: .*/\.tasks/giac-src/giac-2\.1\.0-p[0-9]{4}( .*)?$' <<<"$out" || fail "A315: a gorge bundle for a package naming engine/giac/patches has no 'Giac source, patched: <path>' line: $(grep -c . <<<"$out") lines"
out="$("$script" gorge "A package that names engine/giac/wasm only" --id G9 --dry-run 2>&1)"
grep -q 'Giac source, patched' <<<"$out" && fail "A315: a gorge bundle without engine/giac/patches has the Giac source line"
out="$("$script" ron "Write a patch: see engine/giac/patches" --id R9 --dry-run 2>&1)"
grep -q 'Giac source, patched' <<<"$out" && fail "A315: a ron bundle has the Giac source line (gorge only)"
# a real run: the pipeline makes the path before the worker, the worker's stdin holds the line (sandbox repo with the real scripts, a stub claude)
gr="$tmp/giacrun"; mkdir -p "$gr/bin" "$gr/tools" "$gr/docs/shifts" "$gr/app/node_modules/x" "$gr/engine/giac"; git init -q -b main "$gr"
cp "$here/../tools/devlock.sh" "$gr/tools/"; cp -a "$gs/engine/giac/patches" "$gr/engine/giac/"; rm -f "$gr/engine/giac/patches/0004-bad.patch"
cp "$gs/engine/giac/build-wasm.sh" "$gs/engine/giac/src-view.sh" "$gr/engine/giac/" 2>/dev/null; : > "$gr/docs/shifts/brief.md"; echo t > "$gr/app/keep"
cat > "$gr/bin/claude" <<'STUB'
#!/bin/sh
. "$JOUT"
if [ -e "$GR_STDIN" ]; then cat > /dev/null; else cat > "$GR_STDIN"; fi; echo w >> w.txt; git add w.txt; git -c user.name=t -c user.email=t@t commit -qm work; jout "$*" done
STUB
cp "$sb/bin/npm" "$gr/bin/"; chmod +x "$gr/bin/"*; git -C "$gr" add -A; gc "$gr" init; git -C "$gr" branch phase-1
(cd "$gr" && GR_STDIN="$gr/stdin.txt" N62_DL_DIR="$gs/dl" PATH="$gr/bin:$PATH" GIAC_OUT="$gr/engine-out" "$script" gorge "Write a patch, see engine/giac/patches" --id T9 --branch p1/t9 --checks none --no-merge >/dev/null 2>&1) || true
line="$(grep '^Giac source, patched: ' "$gr/stdin.txt" 2>/dev/null)"
[[ -n "$line" && "$line" == "Giac source, patched: $gr/.tasks/giac-src/giac-2.1.0-p0003"* ]] || fail "A315: the worker's stdin has no 'Giac source, patched: <path>' line (got: ${line:-none})"
[[ "$(cat "$gr/.tasks/giac-src/giac-2.1.0-p0003/src/a.cc" 2>/dev/null)" == $'ONE\nTWO\nTHREE' ]] || fail "A315: the pipeline did not make the patched source before the worker"
git -C "$gr" worktree remove --force "$gr"/.claude/worktrees/pl-001-t9 2>/dev/null
# A315 fix round 1: a kept branch (G906's rerun) cut before src-view.sh and the last patch were on phase-1: the view is made after the
# branch got phase-1. p1/old has a commit of its own; phase-1 gains both afterwards.
gk="$tmp/giackept"; cp -a "$gr" "$gk"; rm -rf "$gk/.tasks" "$gk/.coord" "$gk/.claude" "$gk/stdin.txt" "$gk/.git/worktrees"
git -C "$gk" config user.name t; git -C "$gk" config user.email t@t; git -C "$gk" branch -D p1/t9 >/dev/null 2>&1
git -C "$gk" checkout -q phase-1; git -C "$gk" rm -q engine/giac/src-view.sh engine/giac/patches/0003-third.patch; gc "$gk" before
git -C "$gk" checkout -q -b p1/old; echo k > "$gk/kept.txt"; git -C "$gk" add kept.txt; gc "$gk" kept; git -C "$gk" branch p1/nw
git -C "$gk" checkout -q phase-1; cp "$gr/engine/giac/src-view.sh" "$gk/engine/giac/"; cp "$gr/engine/giac/patches/0003-third.patch" "$gk/engine/giac/patches/"
git -C "$gk" add engine; gc "$gk" after; git -C "$gk" checkout -q main
mkdir -p "$gk/bin"; cp "$gr/bin/npm" "$gk/bin/"
cat > "$gk/bin/claude" <<'STUB'
#!/bin/sh
# sofia: FIX once when GR_FIX exists, else APPROVED; a worker keeps its first stdin in GR_STDIN and commits
. "$JOUT"
case "$*" in
  *"--agent sofia"*) cat > /dev/null; if [ -e "$GR_FIX" ]; then rm "$GR_FIX"; jout "$*" FIX; else jout "$*" APPROVED; fi;;
  *) cat > "$GR_STDIN"; echo f >> f.txt; git add f.txt; git commit -qm work; jout "$*" done;;
esac
STUB
chmod +x "$gk/bin/claude"
(cd "$gk" && GR_STDIN="$gk/stdin.txt" N62_DL_DIR="$gs/dl" PATH="$gk/bin:$PATH" GIAC_OUT="$gk/engine-out" "$script" gorge "Write a patch, see engine/giac/patches" --id T10 --branch p1/old --checks none --no-merge >"$gk/out" 2>&1) || true
line="$(grep '^Giac source, patched: ' "$gk/stdin.txt" 2>/dev/null)"
[[ "$line" == "Giac source, patched: $gk/.tasks/giac-src/giac-2.1.0-p0003"* && -d "$gk/.tasks/giac-src/giac-2.1.0-p0003" ]] || fail "A315: a kept branch cut before src-view.sh and phase-1's last patch: the worker's stdin does not name .tasks/giac-src/giac-2.1.0-p0003 (got: ${line:-none}) $(tail -n 1 "$gk/out")"
# --no-worker: the fix round's stdin (the audit asks once for a fix) names the view made after the queue's merge
rm -rf "$gk/.tasks/giac-src"; : > "$gk/fix-first"
(cd "$gk" && GR_FIX="$gk/fix-first" GR_STDIN="$gk/fix-stdin.txt" N62_DL_DIR="$gs/dl" PATH="$gk/bin:$PATH" GIAC_OUT="$gk/engine-out" "$script" gorge "Write a patch, see engine/giac/patches" --id T11 --branch p1/nw --no-worker --checks none --no-merge >"$gk/out" 2>&1) || true
line="$(grep '^Giac source, patched: ' "$gk/fix-stdin.txt" 2>/dev/null)"
[[ "$line" == "Giac source, patched: $gk/.tasks/giac-src/giac-2.1.0-p0003"* && -d "$gk/.tasks/giac-src/giac-2.1.0-p0003" ]] || fail "A315: a --no-worker fix round does not name .tasks/giac-src/giac-2.1.0-p0003 (got: ${line:-none}) $(tail -n 1 "$gk/out")"
git -C "$gk" worktree list --porcelain | awk -v r="$gk/.claude/" '/^worktree /{if (index($2, r) == 1) print $2}' | while read -r w; do git -C "$gk" worktree remove --force "$w" 2>/dev/null; done

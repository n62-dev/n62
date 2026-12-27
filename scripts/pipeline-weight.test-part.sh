#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Part of scripts/pipeline.test.sh (A250): the branch weight guard: tools/repo-weight.sh, the allow-list, the pipeline's merge sites.
# Sourced: uses $tmp, $here, $script, $sb (stub npm), $JOUT, fail and gc.

wr="$tmp/wr"; mkdir -p "$wr/bin" "$wr/tools" "$wr/docs/shifts/packages" "$wr/app"; git init -q -b main "$wr"
printf '#!/bin/sh\nexit 0\n' > "$wr/tools/devlock.sh"; chmod +x "$wr/tools/devlock.sh"
echo 'process.exit(0);' > "$wr/tools/docs-check.mjs"
cp "$here/../tools/weight-allow.txt" "$wr/tools/"; cp "$sb/bin/npm" "$wr/bin/"
cat > "$wr/bin/claude" <<'STUB'
#!/bin/sh
case "$*" in
  *"Opus pass "*) { printf '\000'; head -c 2097152 /dev/urandom; } > pass.png; git add pass.png; git -c user.name=t -c user.email=t@t commit -qm pass; . "$JOUT"; jout "$*" "OPUS PASS 1";;
  *) . "$JOUT"; jout "$*" APPROVED;;
esac
STUB
chmod +x "$wr/bin/claude"
: > "$wr/docs/shifts/brief.md"; echo t > "$wr/app/keep"; printf '%s\n' .claude/ .tasks/ .coord/ engine/ node_modules > "$wr/.gitignore"
echo '### ron, W2: heavy, branch `p1/w2`' > "$wr/docs/shifts/packages/W2.md"
printf '### ron, W3: owner, branch `p1/w3`\n**Weight:** 3 MB, owner 2026-12-24\n' > "$wr/docs/shifts/packages/W3.md"
git -C "$wr" add -A; gc "$wr" init; git -C "$wr" branch phase-1

wgit() { git -C "$wr" -c user.name=t -c user.email=t@t "$@"; }
wbranch() { wgit checkout -q -b "$1" "${2:-phase-1}"; }
wcommit() { wgit add -A; wgit commit -qm "$1"; }
wbin() { mkdir -p "$(dirname "$wr/$1")"; { printf '\000'; head -c "$2" /dev/urandom; } > "$wr/$1"; }
rw() { (cd "$wr" && "$here/../tools/repo-weight.sh" "$@" 2>&1); }

wbranch t/big; wbin shot.png 2097152; wcommit big
out="$(rw t/big phase-1)"; rc=$?
[[ $rc -eq 1 ]] && grep -qE '^WEIGHT [0-9]+ kB over phase-1: refused$' <<<"$out" || fail "A250: a 2 MB random PNG is not refused (rc $rc): $out"
grep -q 'shot\.png' <<<"$out" || fail "A250: the refused PNG is not named: $out"
# added and deleted: history counts, not the tip
wbranch t/gone; wbin shot.png 2097152; wcommit add; rm "$wr/shot.png"; wcommit del
out="$(rw t/gone phase-1)"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'refused' <<<"$out" || fail "A250: a PNG added and deleted later passes (rc $rc): $out"
wbranch t/jpg; wbin docs/a.jpg 81920; wcommit add; rm "$wr/docs/a.jpg"; wcommit del
out="$(rw t/jpg phase-1)"; rc=$?
[[ $rc -eq 1 ]] && grep -qF 'docs/a.jpg' <<<"$out" || fail "A250: an 80 kB JPG added and deleted outside the allow-list passes (rc $rc): $out"
wbranch t/logo; wbin logo/x/big.png 307200; wcommit logo
out="$(rw t/logo phase-1)"; rc=$?
[[ $rc -eq 0 ]] && grep -qE '^WEIGHT [0-9]+ kB over phase-1: ok$' <<<"$out" || fail "A250: 300 kB under logo/ does not pass (rc $rc): $out"
# a text file over 1 MB raw is flagged though it packs small; a moved binary is not new
wbranch t/text; seq 1 200000 > "$wr/dump.txt"; wcommit text
out="$(rw t/text phase-1)"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'dump\.txt.*over 1 MB raw' <<<"$out" || fail "A250: a text file over 1 MB raw passes (rc $rc): $out"
wbranch t/base2 t/logo; wgit mv logo/x/big.png moved.png; wcommit mv
out="$(rw t/base2 t/logo)"; rc=$?
[[ $rc -eq 0 ]] || fail "A250: a moved binary counts as new (rc $rc): $out"
# an unknown base exits 2 (never measures 0); two bases are both subtracted
out="$(rw t/big nosuchref)"; rc=$?
[[ $rc -eq 2 ]] || fail "A250: an unknown base: exit $rc, expected 2: $out"
out="$(rw t/big phase-1 nosuchref)"; rc=$?
[[ $rc -eq 2 ]] || fail "A250: one unknown base of two: exit $rc, expected 2: $out"
out="$(rw --remotes=nosuch t/big)"; rc=$?
[[ $rc -eq 2 ]] || fail "A250: --remotes with no ref: exit $rc, expected 2: $out"
out="$(rw t/big --remotes=nosuch)"; rc=$?
[[ $rc -eq 2 ]] || fail "A250: a base --remotes=nosuch: exit $rc, expected 2: $out"
wbranch t/b1; wbin one.bin 1572864; wcommit one
wbranch t/b2; wbin two.bin 1572864; wcommit two
wbranch t/both t/b1; wgit merge -q --no-edit t/b2
out="$(rw t/both t/b1)"; rc=$?
[[ $rc -eq 1 ]] || fail "A250: with one of two bases the other side is not measured (rc $rc): $out"
out="$(rw t/both t/b1 t/b2)"; rc=$?
[[ $rc -eq 0 ]] || fail "A250: two bases are not both subtracted (rc $rc): $out"
wgit update-ref refs/remotes/fake/b1 t/b1; wgit update-ref refs/remotes/fake/b2 t/b2
out="$(rw t/both --remotes=fake)"; rc=$?
[[ $rc -eq 0 ]] || fail "A250: --remotes=fake does not subtract the remote's refs (rc $rc): $out"
wgit checkout -q main

# the pipeline's merge sites
wrun() { (cd "$wr" && PATH="$wr/bin:$PATH" GIAC_OUT="$wr/engine" "$script" "$@" 2>&1); }
p1tip() { git -C "$wr" rev-parse phase-1; }
# the branch's own Weight line and allow glob do not let it through (both are read from phase-1)
wbranch p1/w2; wbin shot.png 2097152
printf '**Weight:** 9 MB, owner 2026-12-24\n' >> "$wr/docs/shifts/packages/W2.md"; echo '*.png  # mine' >> "$wr/tools/weight-allow.txt"; wcommit heavy
wgit checkout -q main; before="$(p1tip)"
out="$(wrun ron W2 --no-worker --checks none)"
grep -qE '^RESULT #[0-9]+ W2: NOT MERGED \(WEIGHT [0-9]+ kB over phase-1: refused' <<<"$out" || fail "A250: a heavy branch with its own Weight line and allow glob is not refused: $out"
[[ "$(p1tip)" == "$before" ]] && git -C "$wr" rev-parse -q --verify p1/w2 >/dev/null || fail "A250: a refused branch changed phase-1 or lost its branch"
grep -q 'W2: NOT MERGED (WEIGHT ' "$wr/.coord/log.md" || fail "A250: the log has no WEIGHT line: $(cat "$wr/.coord/log.md")"
# the --no-merge hint prints the weight
wbranch p1/w4; echo small > "$wr/small.txt"; wcommit small; wgit checkout -q main
out="$(wrun ron "weight hint" --id probe-weight --branch p1/w4 --no-worker --checks none --no-merge)"
grep -qE 'APPROVED, not merged \(--no-merge\); merge: .*\(WEIGHT [0-9]+ kB over phase-1: ok\)$' <<<"$out" || fail "A250: the --no-merge hint does not print the weight: $out"
# the owner's Weight line in phase-1's package file lets a 2.5 MB branch through
wbranch p1/w3; wbin shot.png 2621440; wcommit owner; wgit checkout -q main
out="$(wrun ron W3 --no-worker --checks none)"
grep -qE '^RESULT #[0-9]+ W3: MERGED ' <<<"$out" || fail "A250: the owner's Weight line in phase-1 does not let a 2.5 MB branch through: $out"
# the pass's merge site
before="$(p1tip)"
out="$(wrun pass 1 "W9")"
grep -qE '^RESULT pass 1: done \(exit 0; NOT MERGED \(WEIGHT [0-9]+ kB over phase-1: refused' <<<"$out" || fail "A250: a heavy pass branch is not refused: $(tail -n 3 <<<"$out")"
[[ "$(p1tip)" == "$before" ]] && git -C "$wr" rev-parse -q --verify p1/pass-1 >/dev/null || fail "A250: a refused pass changed phase-1 or lost its branch"

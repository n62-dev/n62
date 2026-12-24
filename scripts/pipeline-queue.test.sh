#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Part of scripts/pipeline.test.sh (A290): red-first (A36, A67), a resumed branch, the behaviour diff (A18), jobs apart (A47a), the merge queue, the pass and the report (A47b, A85, A86).
# Sourced by it in order, never run alone: it uses that file's fail, tmp, here, script, gc, JOUT, pipeline_src and the sandboxes of the
# earlier parts.
[[ "${BASH_SOURCE[0]}" != "$0" ]] || { echo "a part of scripts/pipeline.test.sh: run that" >&2; exit 2; }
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
[[ "$(red_first_stage tests/golden/solve-units.yaml)" == solveunits && "$(red_first_stage tests/golden/solve.yaml)" == solve && -z "$(red_first_stage tests/golden/g2.yaml)" ]] || fail "G522: red_first_stage does not map solve-units.yaml to the stage solveunits"
red_first_wanted "$tmp/spec-red" && ! red_first_wanted "$tmp/spec-plain" || fail "A36: red_first_wanted"
# want_checks: redfirst only when the spec says so (the real function, extracted)
eval "$(sed -n '/^want_checks() {/,/^}/p' "$pipeline_src")"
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
grep -q 'stock_engine_ensure' "$pipeline_src" || fail "A71: pipeline.sh does not build the stock engine"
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
grep -q "red-first: skipped (no new unit test" "$pipeline_src" || fail "A67: pipeline.sh does not log the e2e skip in .coord/log.md"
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
grep -q 'behaviour_section "$integ" "$wt"' "$pipeline_src" || fail "A18: pipeline.sh does not run the stage"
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
grep -q 'behaviour_section "$integ" "$wt" "$run/behaviour-$rounds.md" "$b_p1" "$GIAC_OUT"' "$pipeline_src" || fail "A53: pipeline.sh does not pass phase-1's and the branch's engines"
grep -q 'b_p1="$engine_root/key-$p1key"' "$pipeline_src" || fail "A53: the managed phase-1 engine is not key-<phase-1 key>"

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
grep -qE 'acquire host-cpu [^ ]+ 1800' "$pipeline_src" "$here/pipeline-lib.sh" && fail "A47a: a host-cpu wait of 1800 s is left"
# effort: high for the worker, fix rounds, audit, pass and report; henri stays medium
grep -q 'effort="high"' "$pipeline_src" && grep -q 'sofia "$(resolve_audit_model)" high' "$pipeline_src" && grep -q 'agent sofia --model "$pass_model" --effort high' "$pipeline_src" && grep -q 'model sonnet --effort high "${claude_common\[@\]}" ${report_tools\[@\]+"${report_tools\[@\]}"} -n report' "$pipeline_src" || fail "A47a: an effort is not high"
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
eval "$(sed -n '/^want_checks() {/,/^}/p' "$pipeline_src")"
changed() { echo scripts/gc.sh; }; checks=auto; spec_file="$tmp/spec-plain"
[[ ",$(want_checks)," == *,shell,* ]] || fail "A47a: want_checks lacks shell for a scripts/ diff"
changed() { echo docs/x.md; }; [[ ",$(want_checks)," != *,shell,* ]] || fail "A47a: want_checks has shell for a docs diff"
grep -qF '[[ "$name" != shell ]] && machine_failure "$out"' "$pipeline_src" || fail "A47a: a shell check quoting 'command not found' counts as a machine failure"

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
grep -q 'acquire integ' <<<"$(sed -n '/subcommand: pass/,/subcommand: device/p' "$pipeline_src" | grep 'prompt=')" && fail "A47b: the pass prompt still takes integ"
out="$(mqrun "$script" pass 9 "Q1" none --dry-run 2>&1)"
grep -q "worktree $mq/.claude/worktrees/pass-9 on branch p1/pass-9 from phase-1" <<<"$out" || fail "A85: the pass dry run does not name its worktree and branch: $out"
# A86 (e): the dry run names the pass lock and takes nothing
grep -qF "tools/devlock.sh acquire pass pass-9 9000" <<<"$out" || fail "A86 (e): the pass dry run does not name the pass lock: $out"
[[ ! -e "$plk" && ! -e "$mq/.tasks/pass-9" ]] || fail "A86 (e): the pass dry run took the lock or a pass number"
out="$(mqrun "$script" report 2>&1)"
[[ "$(cat "$mq/report-owner" 2>/dev/null)" == report ]] && [[ ! -e "$mq/.coord/locks/integ" ]] || fail "A47b: the report does not hold integ for its run: $(cat "$mq/report-owner" 2>&1): $out"
# A286: the report writer is told every lane of NIGHT_LANES, [C] too, and to report every lane
grep -qF 'a line with [A], [B] or [C] after its time belongs to that night lane: report every lane' "$mq/report-args" 2>/dev/null || fail "A286: the report prompt does not name lane C ([C]) or every lane: $(grep -o 'a line with[^)]*' "$mq/report-args" 2>&1)"
grep -q 'acquire integ' <<<"$(sed -n '/subcommand: report/,/subcommand: selftest/p' "$pipeline_src" | grep 'prompt=')" && fail "A47b: the report prompt still takes integ"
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
grep -q 'pass_tools=(--disallowedTools Agent)' "$pipeline_src" && grep -q 'report_tools=(--disallowedTools Agent)' "$pipeline_src" || fail "A262: a capped pass or report may start a subagent"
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

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Test for tools/uiwalk-device.sh (A240): --dry-run prints the commands it would run; no ANDROID_SERIAL is refused; a walk whose summary
# line says fewer edges as mapped than the map holds exits 1, and the UIWALK line and .coord/uiwalk-<date>.json are written. The device,
# adb and node are fakes in a temp dir; the real devlock.sh and stay-awake.sh run on a temp N62_COORD. Run: tools/uiwalk-device.test.sh
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/uiwalk-device.sh"
fails=0; fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }
[[ -x "$script" ]] || { echo "FAIL: no executable $script" >&2; exit 1; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# 1. no ANDROID_SERIAL: refused, nothing run
out="$(env -u ANDROID_SERIAL "$script" --profile tablet 2>&1)"; rc=$?
[[ $rc -eq 2 ]] && grep -q 'ANDROID_SERIAL' <<<"$out" || fail "no ANDROID_SERIAL: exit $rc: $out"

# 2. --dry-run: the lock, stay-awake, the self-test, the walk with its serial and profile, the report, in this order; nothing started
out="$(ANDROID_SERIAL=S123 N62_COORD="$tmp/dry" "$script" --dry-run --profile tablet 2>&1)"; rc=$?
[[ $rc -eq 0 ]] || fail "--dry-run: exit $rc: $out"
prev=0
for pat in 'devlock.sh acquire S123' 'stay-awake.sh S123' 'ANDROID_SERIAL=S123 node test-device/uiwalk.selftest.ts --profile tablet' \
           'ANDROID_SERIAL=S123 node test-device/uiwalk.ts --mode walk --profile tablet' 'REPORT:.*uiwalk-.*\.json' 'devlock.sh release S123'; do
  ln="$(grep -n -- "$pat" <<<"$out" | head -n1 | cut -d: -f1)"
  [[ -n "$ln" ]] || { fail "--dry-run: no line matching '$pat': $out"; continue; }
  (( ln > prev )) || fail "--dry-run: '$pat' is out of order"; prev=$ln
done
[[ ! -e "$tmp/dry/locks" && ! -e "$tmp/dry/devices" ]] || fail "--dry-run touched the coord dir"
out="$(ANDROID_SERIAL=S123 "$script" --dry-run --profile tablet --roots home 2>&1)"
grep -q 'uiwalk.ts --mode walk --profile tablet .*--roots home' <<<"$out" || fail "--dry-run --roots home: the walk line has no --roots: $out"

# 3. fakes: adb (a device that is awake and unlocked), node (the self-test and the walk print what $FAKE_* say)
mkdir -p "$tmp/bin" "$tmp/coord" "$tmp/out"
cat > "$tmp/bin/adb" <<'EOS'
#!/bin/sh
case "$*" in *get-state*) echo device;; *"dumpsys window"*) echo "isKeyguardShowing=false";; *"wm size"*) echo "Physical size: 800x1340";; *"wm density"*) echo "Physical density: 180";; esac
exit 0
EOS
cat > "$tmp/bin/node" <<'EOS'
#!/bin/sh
case "$*" in
  *uiwalk.selftest.ts*) echo "SELFTEST uiwalk: $FAKE_SELFTEST"; [ "$FAKE_SELFTEST" = ok ] ;;
  *uiwalk.ts*) echo "$FAKE_WALK"; if [ -n "$FAKE_RESULTS" ]; then r=""; while [ $# -gt 0 ]; do [ "$1" = --results ] && r="$2"; shift; done; [ -z "$r" ] || printf '%s\n' "$FAKE_RESULTS" > "$r"; fi ;;
  *) exec /usr/local/bin/node "$@" ;;
esac
EOS
# timeout: notes the limit it was given for the walk, then the real one
cat > "$tmp/bin/timeout" <<EOS
#!/bin/sh
case "\$*" in *uiwalk.ts*) echo "\$1" > "$tmp/limit" ;; esac
exec $(command -v timeout) "\$@"
EOS
chmod +x "$tmp/bin/adb" "$tmp/bin/node" "$tmp/bin/timeout"
# a map of three edges in two roots, and a state each
cat > "$tmp/out/ui-map.json" <<'EOS'
{"profiles":{"tablet":{"states":[{"id":"t001","root":"home","path":[]},{"id":"t002","root":"home","path":[]},{"id":"t003","root":"tips","path":[]}],
"edges":[{"from":"t001","to":"t002"},{"from":"t002","to":"t001"},{"from":"t003","to":"t003"}]}}}
EOS
run() {  # <selftest> <walk line> [args]: the script with the fakes; prints the output, returns its exit code
  local st="$1" walk="$2"; shift 2
  FAKE_SELFTEST="$st" FAKE_WALK="$walk" FAKE_RESULTS='[]' PATH="$tmp/bin:$PATH" ANDROID_SERIAL=S123 N62_COORD="$tmp/coord" N62_UIWALK_OUT="$tmp/out" \
    "$script" --profile tablet "$@" 2>&1
}

# 4. every edge as mapped: exit 0, the UIWALK line, the day's JSON
out="$(run ok 'WALK tablet: 3/3 edges as mapped, back 0, names 0, targets 0')"; rc=$?
[[ $rc -eq 0 ]] || fail "3/3: exit $rc: $out"
grep -qx 'UIWALK tablet 3/3, back 0, names 0, targets 0' <<<"$out" || fail "3/3: no UIWALK line: $out"
j="$tmp/coord/uiwalk-$(date +%F).json"
[[ -f "$j" ]] && [[ "$(jq -r '.runs[0].mapped' "$j")" == 3 && "$(jq -r '.runs[0].edges' "$j")" == 3 ]] || fail "3/3: $j missing or wrong: $(cat "$j" 2>/dev/null)"
[[ ! -e "$tmp/coord/locks/S123" && -z "$(ls "$tmp/coord"/locks 2>/dev/null)" ]] || fail "3/3: the device lock is still held: $(ls "$tmp/coord"/locks)"

# 5. fewer edges as mapped than the map holds: exit 1
out="$(run ok 'WALK tablet: 2/3 edges as mapped, back 0, names 0, targets 0')"; rc=$?
[[ $rc -eq 1 ]] || fail "2/3: exit $rc: $out"
grep -qx 'UIWALK tablet 2/3, back 0, names 0, targets 0' <<<"$out" || fail "2/3: no UIWALK line: $out"
# the walk ran fewer edges than the map holds (a root dropped): also red
out="$(run ok 'WALK tablet: 2/2 edges as mapped, back 0, names 0, targets 0')"; rc=$?
[[ $rc -eq 1 ]] || fail "2/2 of 3: exit $rc: $out"
# a back, a name or a target that changed: red, with the counts in the line
out="$(run ok 'WALK tablet: 3/3 edges as mapped, back 1, names 0, targets 2')"; rc=$?
[[ $rc -eq 1 ]] && grep -qx 'UIWALK tablet 3/3, back 1, names 0, targets 2' <<<"$out" || fail "back 1, targets 2: exit $rc: $out"
# one root: the map's edges of that root only (tips holds one)
out="$(run ok 'WALK tablet: 1/1 edges as mapped, back 0, names 0, targets 0' --roots tips)"; rc=$?
[[ $rc -eq 0 ]] || fail "--roots tips 1/1: exit $rc: $out"
# no summary line (the walk died): red
out="$(run ok 'node crashed')"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'no WALK summary' <<<"$out" || fail "no WALK line: exit $rc: $out"
# a broken self-test is not read as a broken app: exit 1 before the walk, no UIWALK edge line
out="$(run 'FAILED (edge 3 passed)' 'WALK tablet: 3/3 edges as mapped, back 0, names 0, targets 0')"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'self-test failed' <<<"$out" && ! grep -q '^UIWALK tablet 3/3' <<<"$out" || fail "self-test failed: exit $rc: $out"
# one part of a root: the map's edges of that part only (home holds two: part 1/2 is one edge)
out="$(run ok 'WALK tablet: 1/1 edges as mapped, back 0, names 0, targets 0' --roots home --part 1/2)"; rc=$?
[[ $rc -eq 0 ]] || fail "--roots home --part 1/2, 1/1: exit $rc: $out"
out="$(run ok 'WALK tablet: 2/2 edges as mapped, back 0, names 0, targets 0' --roots home --part 1/2)"; rc=$?
[[ $rc -eq 1 ]] || fail "--roots home --part 1/2 with a walk of 2 edges: exit $rc: $out"
out="$(run ok 'x' --part 1/2)"; rc=$?
[[ $rc -eq 2 ]] || fail "--part with no single root: exit $rc: $out"
# the walk's time limit: a whole map the size of the tablet's (741 edges, 3 to 4 s each) is not cut off at one slice's 560 s
mkdir -p "$tmp/big"
jq -n '{profiles: {tablet: {states: [{id: "t001", root: "home", path: []}], edges: [range(741) | {from: "t001", to: "t001"}]}}}' > "$tmp/big/ui-map.json"
biggest() { FAKE_SELFTEST=ok FAKE_WALK="WALK tablet: $1/$1 edges as mapped, back 0, names 0, targets 0" FAKE_RESULTS='[]' PATH="$tmp/bin:$PATH" ANDROID_SERIAL=S123 N62_COORD="$tmp/coord" N62_UIWALK_OUT="$tmp/big" "$script" --profile tablet "${@:2}" 2>&1; }
out="$(biggest 741)"; rc=$?
[[ $rc -eq 0 && "$(cat "$tmp/limit")" -ge $((741 * 4)) ]] || fail "741 edges without --part: exit $rc, walk limit $(cat "$tmp/limit") s: $out"
out="$(biggest 123 --roots home --part 1/6)"; rc=$?
[[ $rc -eq 0 && "$(cat "$tmp/limit")" -eq 560 ]] || fail "--part: exit $rc, walk limit $(cat "$tmp/limit") s, 560 expected: $out"

# stderr in a file (the weekly night's slice loop, >> night.log 2>&1): a second run keeps the first one's lines
for n in 1 2; do FAKE_SELFTEST=ok FAKE_WALK='WALK tablet: 3/3 edges as mapped, back 0, names 0, targets 0' FAKE_RESULTS='[]' PATH="$tmp/bin:$PATH" ANDROID_SERIAL=S123 N62_COORD="$tmp/coord" N62_UIWALK_OUT="$tmp/out" \
  "$script" --profile tablet >> "$tmp/night.log" 2>&1 || fail "run $n into night.log: exit $?"; done
[[ "$(grep -c '^UIWALK tablet 3/3' "$tmp/night.log")" == 2 && "$(grep -c '^SELFTEST uiwalk: ok' "$tmp/night.log")" == 2 ]] || fail "night.log lost lines: $(cat "$tmp/night.log")"

# the walk's judgement of an edge's errors (uiwalk-checks.ts newErrors): only what the map does not hold, "after Back: " included
got="$(node --input-type=module -e 'const { newErrors } = await import(process.argv[1]); console.log(JSON.stringify(newErrors(["pageerror: a", "console: b", "console: c"], ["pageerror: a", "after Back: console: b"])))' "$here/../app/test-device/uiwalk-checks.ts" 2>&1)"
[[ "$got" == '["console: c"]' ]] || fail "newErrors: $got"

# --list-slices: a line per slice; --per 1: home (2 edges) in two, tips (1) in one
out="$(PATH="$tmp/bin:$PATH" N62_UIWALK_OUT="$tmp/out" "$script" --profile tablet --list-slices --per 1 2>&1)"
[[ "$out" == $'home 1/2\nhome 2/2\ntips 1/1' ]] || fail "--list-slices --per 1: '$out'"
out="$(PATH="$tmp/bin:$PATH" N62_UIWALK_OUT="$tmp/out" "$script" --profile tablet --list-slices 2>&1)"
[[ "$out" == $'home 1/1\ntips 1/1' ]] || fail "--list-slices: '$out'"
# --list-roots: the map's roots
out="$(PATH="$tmp/bin:$PATH" N62_UIWALK_OUT="$tmp/out" "$script" --profile tablet --list-roots 2>&1)"
[[ "$out" == $'home\ntips' ]] || fail "--list-roots: '$out'"

# --map-next (A300): the next piece of the map. --dry-run names it (no device); the real run keeps the map only when it finished
ORDER=(home-rows home-line cas function function-num solve units folded)
# on the committed map: the first root of the list it lacks, or home's unexpanded states
out="$(ANDROID_SERIAL=S123 "$script" --map-next --dry-run 2>&1)"; rc=$?
have="$("$script" --profile tablet --list-roots)"; want=""
for r in "${ORDER[@]}"; do grep -qx -- "$r" <<<"$have" || { want="$r"; break; }; done
if [[ -n "$want" ]]; then grep -q "^would map next (fresh) on tablet: root $want, depth 1, part 1/1" <<<"$out" || fail "--map-next --dry-run on the committed map: want root $want: $out"
else grep -Eq '^would map next \(unexpanded\) on tablet: root home|^UIMAP tablet: nothing left' <<<"$out" || fail "--map-next --dry-run on the committed map, all roots in: $out"; fi
[[ $rc -eq 0 ]] || fail "--map-next --dry-run: exit $rc: $out"
# a small map: home and tips only → home-rows; with the first four roots in → function-num
out="$(ANDROID_SERIAL=S123 N62_UIWALK_OUT="$tmp/out" "$script" --map-next --dry-run 2>&1)"
grep -q 'root home-rows, depth 1, part 1/1, at most 3600 s' <<<"$out" && grep -q 'uiwalk.ts --mode map --profile tablet --out .* --roots home-rows --append --depth 1 --part 1/1$' <<<"$out" || fail "--map-next --dry-run, small map: $out"
mkdir -p "$tmp/mn"
jq -c '.profiles.tablet.states += [{id:"t010",root:"home-rows",path:[]},{id:"t011",root:"home-line",path:[]},{id:"t012",root:"cas",path:[]},{id:"t013",root:"function",path:[]}]' "$tmp/out/ui-map.json" > "$tmp/mn/ui-map.json"
out="$(ANDROID_SERIAL=S123 N62_UIWALK_OUT="$tmp/mn" "$script" --map-next --dry-run 2>&1)"
grep -q 'root function-num, depth 1' <<<"$out" || fail "--map-next --dry-run, four roots in: $out"
# every root in: home's states with no edge out of them, 12 to a slice (25 of them: 1/3), the depth 1 first
jq -c '.profiles.tablet.states += [{id:"t010",root:"home-rows",path:[]},{id:"t011",root:"home-line",path:[]},{id:"t012",root:"cas",path:[]},{id:"t013",root:"function",path:[]},{id:"t014",root:"function-num",path:[]},{id:"t015",root:"solve",path:[]},{id:"t016",root:"units",path:[]},{id:"t017",root:"folded",path:[]}]
  | .profiles.tablet.states += [range(25) | {id:"u\(.)",root:"home",path:[{k:"back"}],sig:{sheets:["menu:X\(.)"],ov:[],layer:""}}]
  | .profiles.tablet.states += [{id:"v1",root:"home",path:[{k:"back"},{k:"back"}],sig:{sheets:["menu:Deep"],ov:[],layer:""}}]' "$tmp/out/ui-map.json" > "$tmp/mn/ui-map.json"
out="$(ANDROID_SERIAL=S123 N62_UIWALK_OUT="$tmp/mn" "$script" --map-next --dry-run 2>&1)"
grep -q 'unexpanded) on tablet: root home, depth 1, part 1/3' <<<"$out" && grep -q -- '--roots home --append --depth 1 --part 1/3 --unexpanded$' <<<"$out" || fail "--map-next --dry-run, home's unexpanded states: $out"
# one that has an edge out of it, a variant and a foreign state are not unexpanded: 25 - 2 = 23 → 2 slices; the depth-2 state waits for depth 2
jq -c '.profiles.tablet.edges += [{from:"u0",to:"u1"}] | (.profiles.tablet.states[] | select(.id == "u2")) += {variant:"u1"} | (.profiles.tablet.states[] | select(.id == "u3")) += {foreign:"x/.Y"}' "$tmp/mn/ui-map.json" > "$tmp/mn/m2.json" && mv "$tmp/mn/m2.json" "$tmp/mn/ui-map.json"
out="$(ANDROID_SERIAL=S123 N62_UIWALK_OUT="$tmp/mn" "$script" --map-next --dry-run 2>&1)"
grep -q 'root home, depth 1, part 1/2' <<<"$out" || fail "--map-next --dry-run, 22 left: $out"
out="$(ANDROID_SERIAL=S123 N62_UIWALK_OUT="$tmp/mn" "$script" --map-next --dry-run --root cas --part 2/3 --depth 2 2>&1)"
grep -q '(fresh) on tablet: root cas, depth 2, part 2/3' <<<"$out" || fail "--map-next --root cas --part 2/3: $out"
# the real run, with a fake walker: it finished (the map it left stays, UIMAP counts what it added) / it ran out of time (the map as it was)
cat > "$tmp/bin/node" <<'EOS'
#!/bin/sh
case "$*" in
  *"uiwalk.ts --mode map"*)
    out=""; while [ $# -gt 0 ]; do [ "$1" = --out ] && out="$2"; shift; done
    [ -z "$FAKE_SLEEP" ] || sleep "$FAKE_SLEEP"
    printf '%s\n' "$FAKE_MAPJSON" > "$out/ui-map.json"; echo "$FAKE_MAPLINE" ;;
  *) exec /usr/local/bin/node "$@" ;;
esac
EOS
mkdir -p "$tmp/run"; cp "$tmp/out/ui-map.json" "$tmp/run/ui-map.json"
newmap='{"profiles":{"tablet":{"states":[{"id":"t001","root":"home","path":[]},{"id":"t002","root":"home","path":[]},{"id":"t003","root":"tips","path":[]},{"id":"t004","root":"home-rows","path":[]},{"id":"t005","root":"home-rows","path":[]},{"id":"t006","root":"home-rows","path":[]}],"edges":[{"from":"t001","to":"t002"},{"from":"t002","to":"t001"},{"from":"t003","to":"t003"},{"from":"t004","to":"t005"},{"from":"t005","to":"t006"},{"from":"t006","to":"t004"},{"from":"t004","to":"t006"}]}}}'
mnrun() { FAKE_MAPJSON="$newmap" FAKE_MAPLINE="$1" FAKE_SLEEP="${2:-}" N62_MAPNEXT_LIMIT="${3:-60}" PATH="$tmp/bin:$PATH" ANDROID_SERIAL=S123 N62_COORD="$tmp/coord" N62_UIWALK_OUT="$tmp/run" "$script" --map-next 2>&1; }
out="$(mnrun 'MAP tablet: 6 states, 7 edges')"; rc=$?
[[ $rc -eq 0 ]] && grep -qx 'UIMAP tablet home-rows: 3 states, 4 edges' <<<"$out" || fail "--map-next, finished: exit $rc: $out"
[[ "$(jq '.profiles.tablet.states | length' "$tmp/run/ui-map.json")" == 6 ]] || fail "--map-next, finished: the new map is not kept"
[[ -z "$(ls "$tmp/coord"/locks 2>/dev/null)" ]] || fail "--map-next: the device lock is still held: $(ls "$tmp/coord"/locks)"
cp "$tmp/out/ui-map.json" "$tmp/run/ui-map.json"
out="$(mnrun 'MAP tablet: 6 states, 7 edges' 5 1)"; rc=$?
[[ $rc -eq 1 ]] && grep -q 'UIMAP tablet home-rows: did not finish in 1 s, the map is as it was; split it: .*--map-next --root home-rows --part 1/2' <<<"$out" || fail "--map-next, too slow: exit $rc: $out"
cmp -s "$tmp/out/ui-map.json" "$tmp/run/ui-map.json" || fail "--map-next, too slow: the map was changed"
out="$(mnrun 'root home-rows stopped: x')"; rc=$?
[[ $rc -eq 1 ]] && cmp -s "$tmp/out/ui-map.json" "$tmp/run/ui-map.json" || fail "--map-next, no MAP line: exit $rc: $out"

[[ $fails -eq 0 ]] || { echo "uiwalk-device.test.sh: $fails failure(s)" >&2; exit 1; }
echo "uiwalk-device.test.sh: ok"

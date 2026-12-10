#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A240: the UI walk (app/test-device/uiwalk.ts, T5) as a device test: every edge of the committed map (tests/ui-walk/ui-map.json) replayed
# on the night's device. Needs the test build installed (tools/device-build.sh --test --install).
#   ANDROID_SERIAL=<s> tools/uiwalk-device.sh [--profile phone|tablet] [--roots a,b] [--part k/n] [--dry-run]
#   tools/uiwalk-device.sh --profile tablet --list-slices [--per N]   # "<root> <k>/<n>", one line per 10-minute slice (the weekly night's loop)
#   tools/uiwalk-device.sh --profile tablet --list-roots             # the map's roots, one per line
# Holds the device's lock and keeps it awake (as core-device.sh), runs the self-test of the walker (uiwalk.selftest.ts: three edges pass,
# one with a wrong `to` and one with a new page error fail), then the walk. A console or page error the map does not hold for an edge fails
# it (an edge's Back: counted as a bad back). Prints `UIWALK <profile> <as mapped>/<edges>, back <bad>, names <bad>, targets <new>` and adds the
# run to .coord/uiwalk-<date>.json; a failed edge's screenshot goes to .coord/uiwalk-fails-<date>/. Exit 0 when every edge of the map (of the
# roots run) is as mapped and no Back, name or target changed; 1 otherwise (a self-test that fails, a walk with no summary line included).
# --profile: default by the device's smallest width (600 dp and up: tablet). A UI changed on purpose regenerates the map first
# (uiwalk.ts --mode map, then uiwalk-merge.ts) and commits ui-map.json only. N62_UIWALK_OUT: the map's directory (default tests/ui-walk).
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="" ROOTS="" PART="1/1" PER=100 DRY=0 LIST=0
while (( $# )); do case "$1" in
  --profile) PROFILE="${2:-}"; shift 2 ;; --roots) ROOTS="${2:-}"; shift 2 ;; --dry-run) DRY=1; shift ;; --list-roots) LIST=1; shift ;;
  --part) PART="${2:-}"; shift 2 ;; --list-slices) LIST=2; shift ;; --per) PER="${2:-}"; shift 2 ;;
  *) echo "unknown option $1 (usage: uiwalk-device.sh [--profile phone|tablet] [--roots a,b] [--part k/n] [--dry-run] [--list-roots|--list-slices [--per N]])" >&2; exit 2 ;; esac; done
[[ "$PART" =~ ^([1-9][0-9]*)/([1-9][0-9]*)$ ]] && (( BASH_REMATCH[1] <= BASH_REMATCH[2] )) || { echo "--part takes k/n with 1 <= k <= n" >&2; exit 2; }
PART_K="${BASH_REMATCH[1]}"; PART_N="${BASH_REMATCH[2]}"
[[ "$PER" =~ ^[1-9][0-9]*$ ]] || { echo "--per takes a number" >&2; exit 2; }
[[ "$PART" == 1/1 || "$ROOTS" != *,* && -n "$ROOTS" ]] || { echo "--part needs one root (--roots <root>)" >&2; exit 2; }
[[ -z "$PROFILE" || "$PROFILE" =~ ^(phone|tablet)$ ]] || { echo "--profile takes phone or tablet" >&2; exit 2; }
OUTDIR="${N62_UIWALK_OUT:-$REPO/tests/ui-walk}"
MAP="$OUTDIR/ui-map.json"

# --list-roots: the map's roots (no device)
if (( LIST )); then
  [[ -n "$PROFILE" ]] || { echo "--list-roots and --list-slices need --profile" >&2; exit 2; }
  if (( LIST == 1 )); then jq -r --arg p "$PROFILE" '.profiles[$p].states | map(.root) | unique[]' "$MAP"; exit $?; fi
  # one line per slice: a root's edges in runs of at most $PER (the walk takes 3 to 4 s an edge, so 100 fit a 10-minute slice with room)
  jq -r --arg p "$PROFILE" --argjson per "$PER" '.profiles[$p] as $m | ($m.states | map({key: .id, value: .root}) | from_entries) as $r
    | [$m.edges[] | $r[.from]] | group_by(.) | map({root: .[0], n: length}) | .[] | select(.root != null) | . as $g
    | range(0; (($g.n + $per - 1) / $per | floor)) as $k | "\($g.root) \($k + 1)/\(($g.n + $per - 1) / $per | floor)"' "$MAP"; exit $?
fi

SERIAL="${ANDROID_SERIAL:-}"
[[ -n "$SERIAL" ]] || { echo "set ANDROID_SERIAL to the device" >&2; exit 2; }
COMMON="$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir)"
COORD="${N62_COORD:-$(dirname "$COMMON")/.coord}"
DATE="$(date +%F)"
OWNER="uiwalk-device-$$"
if [[ -z "$PROFILE" ]]; then
  if (( DRY )); then PROFILE="<phone|tablet by the device's smallest width>"
  else
    size="$(adb -s "$SERIAL" shell wm size 2>/dev/null | tr -d '\r' | grep -oE '[0-9]+x[0-9]+' | tail -n1)"
    dens="$(adb -s "$SERIAL" shell wm density 2>/dev/null | tr -d '\r' | grep -oE '[0-9]+' | tail -n1)"
    [[ "$dens" =~ ^[0-9]+$ && "$size" =~ ^([0-9]+)x([0-9]+)$ ]] || { echo "cannot read the device's size and density: give --profile" >&2; exit 4; }
    w=${BASH_REMATCH[1]}; h=${BASH_REMATCH[2]}; (( w < h )) || w=$h   # the smaller side, in dp below
    if (( w * 160 / dens >= 600 )); then PROFILE=tablet; else PROFILE=phone; fi
  fi
fi
FAILS="$COORD/uiwalk-fails-$DATE"
TAG="${ROOTS:-all}"; TAG="${TAG//,/+}"; [[ "$PART" == 1/1 ]] || TAG="$TAG-${PART/\//of}"
RESULTS="$COORD/uiwalk-walk-$PROFILE-$TAG.json"
ROOTARG=(); [[ -z "$ROOTS" ]] || ROOTARG=(--roots "$ROOTS"); [[ "$PART" == 1/1 ]] || ROOTARG+=(--part "$PART")
OUTARG=(); [[ -z "${N62_UIWALK_OUT:-}" ]] || OUTARG=(--out "$OUTDIR")

if (( DRY )); then
  echo "would run (from $REPO, device $SERIAL, profile $PROFILE):"
  echo "  tools/devlock.sh acquire $SERIAL $OWNER 600"
  echo "  tools/stay-awake.sh $SERIAL"
  echo "  adb -s $SERIAL shell dumpsys window   # refuses a locked device"
  echo "  cd app && ANDROID_SERIAL=$SERIAL node test-device/uiwalk.selftest.ts --profile $PROFILE ${OUTARG[*]}"
  echo "  cd app && ANDROID_SERIAL=$SERIAL node test-device/uiwalk.ts --mode walk --profile $PROFILE ${OUTARG[*]} ${ROOTARG[*]} --results $RESULTS --fails $FAILS"
  echo "  REPORT: the UIWALK line, and the run added to $COORD/uiwalk-$DATE.json"
  echo "  tools/stay-awake.sh $SERIAL --restore"
  echo "  tools/devlock.sh release $SERIAL $OWNER"
  exit 0
fi

[[ -f "$MAP" ]] || { echo "no map at $MAP" >&2; exit 5; }
jq -e --arg p "$PROFILE" '.profiles[$p].edges' "$MAP" >/dev/null 2>&1 || { echo "no $PROFILE map in $MAP" >&2; exit 5; }
# the edges the walk must replay: the map's edges out of the roots run (all roots: all edges)
WANT="$(jq -r --arg p "$PROFILE" --arg roots "$ROOTS" --argjson k "$PART_K" --argjson n "$PART_N" '.profiles[$p] as $m | ($m.states | map({key: .id, value: .root}) | from_entries) as $r
  | ($roots | split(",") | map(select(. != ""))) as $only | [$m.edges[] | . as $e | select(($only | length) == 0 or ($only | index($r[$e.from])))] as $es
  | if $k == 1 and $n == 1 then ($es | length) else ($es | length) as $len | ($es[(($len * ($k - 1) / $n) | floor):(($len * $k / $n) | floor)] | length) end' "$MAP")"
[[ "$WANT" =~ ^[0-9]+$ ]] || { echo "cannot count the map's edges: $WANT" >&2; exit 5; }

"$REPO/tools/devlock.sh" acquire "$SERIAL" "$OWNER" 600 || { echo "device $SERIAL busy" >&2; exit 3; }
cleanup() { "$REPO/tools/stay-awake.sh" "$SERIAL" --restore >&2 || true; "$REPO/tools/devlock.sh" release "$SERIAL" "$OWNER" >&2 || true; }
trap cleanup EXIT
trap "exit 143" TERM INT   # the device is let go (stay-awake restored, lock released) on a stop, too
"$REPO/tools/stay-awake.sh" "$SERIAL" >&2 || exit 4
sleep 1
win="$(adb -s "$SERIAL" shell dumpsys window 2>/dev/null | tr -d '\r' || true)"
if grep -q 'isKeyguardShowing=true' <<<"$win"; then
  echo "the device is locked: unlock it, and for a night keep its screen on while charging (brief 0c rule 2); never remove its PIN" >&2; exit 4
fi
mkdir -p "$COORD" "$FAILS"
t0=$SECONDS
st="$(cd "$REPO/app" && ANDROID_SERIAL="$SERIAL" timeout 120 node test-device/uiwalk.selftest.ts --profile "$PROFILE" "${OUTARG[@]}" 2>&1)"
printf '%s\n' "$st" >&2   # not tee /dev/stderr: it reopens a stderr that is a file and truncates what is there
st="$(tail -n1 <<<"$st")"
if ! grep -q 'SELFTEST uiwalk.*: ok' <<<"$st"; then
  echo "UIWALK $PROFILE: the walker's self-test failed, so the walk was not run (the walker is broken, not the app): ${st:-no output}"; exit 1
fi
t1=$SECONDS
log="$(mktemp)"
# a --part is one 10-minute slice of the weekly night; a whole root or map gets 6 s an edge (3 to 4 s measured) and 2 minutes
LIMIT=560; [[ "$PART" != 1/1 ]] || (( WANT * 6 + 120 <= LIMIT )) || LIMIT=$(( WANT * 6 + 120 ))
(cd "$REPO/app" && ANDROID_SERIAL="$SERIAL" timeout "$LIMIT" node test-device/uiwalk.ts --mode walk --profile "$PROFILE" "${OUTARG[@]}" "${ROOTARG[@]}" --results "$RESULTS" --fails "$FAILS") 2>&1 | tee "$log" >&2
wline="$(grep -E '^WALK ' "$log" | tail -n1)"; rm -f "$log"
t2=$SECONDS
re='^WALK [a-z]+: ([0-9]+)/([0-9]+) edges as mapped, back ([0-9]+), names ([0-9]+), targets ([0-9]+)$'
if [[ ! "$wline" =~ $re ]]; then echo "UIWALK $PROFILE: no WALK summary line (the walk died or timed out; self-test $((t1 - t0)) s, walk $((t2 - t1)) s)"; exit 1; fi
mapped=${BASH_REMATCH[1]} edges=${BASH_REMATCH[2]} back=${BASH_REMATCH[3]} names=${BASH_REMATCH[4]} targets=${BASH_REMATCH[5]}
line="UIWALK $PROFILE $mapped/$edges, back $back, names $names, targets $targets"
echo "$line"
echo "uiwalk-device: roots ${ROOTS:-all}: self-test $((t1 - t0)) s, walk $((t2 - t1)) s (the map holds $WANT edges of them)" >&2
rc=0
(( mapped == edges && edges == WANT && back == 0 && names == 0 && targets == 0 )) || rc=1
if (( edges != WANT )); then echo "the walk ran $edges edges, the map holds $WANT" >&2; fi
# the day's file: this run added to the runs of the day; the failed edges from the walk's results
J="$COORD/uiwalk-$DATE.json"
failed='[]'; [[ ! -s "$RESULTS" ]] || failed="$(jq -c '[.[] | select((.ok | not) or (.back and (.back.ok | not)) or .names or .targets) | {edge, from, action, expect, got, errors, back, names, targets}]' "$RESULTS" 2>/dev/null || echo '[]')"
run="$(jq -n --arg roots "${ROOTS:-all}" --arg line "$line" --argjson mapped "$mapped" --argjson edges "$edges" --argjson want "$WANT" --argjson back "$back" --argjson names "$names" --argjson targets "$targets" \
  --argjson selftest "$((t1 - t0))" --argjson walk "$((t2 - t1))" --argjson failed "$failed" --arg at "$(date -Iseconds)" --arg fails "$FAILS" \
  '{at: $at, roots: $roots, line: $line, mapped: $mapped, edges: $edges, map_edges: $want, back: $back, names: $names, targets: $targets, selftest_s: $selftest, walk_s: $walk, failed: $failed, screenshots: $fails}')"
old='{"runs":[]}'; [[ ! -s "$J" ]] || old="$(cat "$J")"
jq --arg date "$DATE" --arg serial "$SERIAL" --arg profile "$PROFILE" --argjson run "$run" '{date: $date, serial: $serial, profile: $profile, runs: ((.runs // []) + [$run])}' <<<"$old" > "$J.tmp" && mv "$J.tmp" "$J" || { echo "cannot write $J" >&2; rc=1; }
exit $rc

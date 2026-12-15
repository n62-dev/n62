#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# A32: replay the core list (tests/core/core.yaml) on a device's WebView over adb. Needs the test build installed:
#   tools/device-build.sh --test --install
#   tools/core-device.sh [--only c05,c07]     # $ANDROID_SERIAL is the device; holds its lock, keeps it awake, restores after
#   tools/core-device.sh --checks             # A202: the dash and key-click readings instead of the list (checks.device.spec.ts);
#                                             # needs device-build.sh --test --measure; puts sound_effects_enabled back after
# Prints `CORE DEVICE <passed>/<active> (known <k>, needs <n>)`; one JSON line per case goes to .coord/device-runs.jsonl
# (kind core). Exit 0 when the count is complete. Our app's data is cleared before each case (pm clear), nothing else is touched.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERIAL="${ANDROID_SERIAL:?set ANDROID_SERIAL to the device}"
ONLY="" SPEC=core.device.spec.ts SOUNDS=""
while (( $# )); do case "$1" in --only) ONLY="$2"; shift 2 ;; --checks) SPEC=checks.device.spec.ts; shift ;; *) echo "unknown option $1" >&2; exit 2 ;; esac; done
OWNER="core-device-$$"
"$REPO/tools/devlock.sh" acquire "$SERIAL" "$OWNER" 600 || { echo "device $SERIAL busy" >&2; exit 3; }
cleanup() {
  if [[ "$SOUNDS" == null ]]; then adb -s "$SERIAL" shell settings delete system sound_effects_enabled >&2 || true
  elif [[ -n "$SOUNDS" ]]; then adb -s "$SERIAL" shell settings put system sound_effects_enabled "$SOUNDS" >&2 || true; fi
  [[ -z "$SOUNDS" ]] || echo "sound_effects_enabled back to $SOUNDS (read: $(adb -s "$SERIAL" shell settings get system sound_effects_enabled | tr -d '\r'))" >&2
  "$REPO/tools/stay-awake.sh" "$SERIAL" --restore >&2 || true; "$REPO/tools/devlock.sh" release "$SERIAL" "$OWNER" >&2 || true
}
trap cleanup EXIT
"$REPO/tools/stay-awake.sh" "$SERIAL" >&2 || exit 4
sleep 1
win="$(adb -s "$SERIAL" shell dumpsys window 2>/dev/null | tr -d '\r' || true)"  # captured first: grep -q would SIGPIPE adb
if grep -q 'isKeyguardShowing=true' <<<"$win"; then
  echo "the device is locked: unlock it, and for a night keep its screen on while charging (brief 0c rule 2); never remove its PIN" >&2; exit 4
fi
python3 "$REPO/tools/device_run.py" status >&2 || true
if [[ "$SPEC" == checks.* ]]; then  # the one setting the checks change, read before and put back by cleanup
  SOUNDS="$(adb -s "$SERIAL" shell settings get system sound_effects_enabled | tr -d '\r')"
  [[ "$SOUNDS" =~ ^([01]|null)$ ]] || { echo "cannot read sound_effects_enabled ($SOUNDS)" >&2; SOUNDS=""; exit 4; }
fi
GREP=(); [[ -n "$ONLY" ]] && GREP=(--grep "\b(${ONLY//,/|})[ :]")
# A56: never a download: a missing Playwright stops here (npx would fetch an unpinned one from the registry)
[[ -x "$REPO/app/node_modules/.bin/playwright" ]] || { echo "no Playwright in $REPO/app/node_modules: npm ci there first" >&2; exit 5; }
cd "$REPO/app" && timeout 3000 npx --no-install playwright test -c playwright.device.config.ts "test-device/$SPEC" "${GREP[@]}"
rc=$?
python3 "$REPO/tools/device_run.py" status >&2 || true
exit $rc

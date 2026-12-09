#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Night review 2026-12-08, fh, second batch: as fh-run.sh (each step only while host-cpu is free, checked in the same
# command right before it). Output: fh-run2.out beside this file. Usage: fh-run2.sh [step ...] (default: all).
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
set -u
N=$ROOT
R=$N
P=$N/tools/probes/review-1208
IDX=$N/.tasks/night-review-2026-12-04/probes/fh-index.json
OUT=$P/fh-run2.out
free() { ! "$N/tools/devlock.sh" status | grep -q '^host-cpu:'; }
guarded() { # label, command...
  local label=$1; shift
  until free; do sleep 2; done
  { echo "=== $label $(date +%T)"; "$@" 2>&1; echo "=== exit $? $(date +%T)"; } >>"$OUT"
}
steps=${*:-find engine2}
echo "engine build: $(date -r $N/engine/giac/_out/gsl/giac.wasm)" >>"$OUT"
for st in $steps; do
  case $st in
    find) guarded find env -C "$R/app" timeout 120 npx tsx "$P/fh-find.ts" "$IDX" ;;
    engine2) guarded engine2 env -C "$R/app" GIAC_OUT=$N/engine/giac/_out/gsl timeout 180 node "$R/tools/probes/engine.ts" 'round(3,5)' 'round(3.5)' 'max(0,5)' 'sin(3,5)' ;;
  esac
done
echo "=== done $(date +%T)" >>"$OUT"

#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Night review 2026-12-08, fh: runs the hunt's probes, each only while host-cpu is free (checked in the same command,
# right before it). Output: fh-run.out beside this file. Usage: fh-run.sh [step ...] (default: all).
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
set -u
N=$ROOT
R=$N
P=$N/tools/probes/review-1208
OUT=$P/fh-run.out
free() { ! "$N/tools/devlock.sh" status | grep -q '^host-cpu:'; }
guarded() { # label, command...
  local label=$1; shift
  until free; do sleep 2; done
  { echo "=== $label $(date +%T)"; "$@" 2>&1; echo "=== exit $? $(date +%T)"; } >>"$OUT"
}
steps=${*:-paste parse engine}
echo "engine build: $(date -r $N/engine/giac/_out/gsl/giac.wasm)" >>"$OUT"
for st in $steps; do
  case $st in
    paste) guarded paste env -C "$R/app" timeout 120 npx tsx "$P/fh-paste.ts" ;;
    parse) guarded parse env -C "$R/app" timeout 120 npx tsx "$R/tools/probes/parse.ts" '3,5' '2.5,3' '3{,}5' '\operatorname{sin}\left(3,5\right)' ;;
    engine) guarded engine env -C "$R/app" GIAC_OUT=$N/engine/giac/_out/gsl timeout 180 npx tsx "$R/tools/probes/engine.ts" '3,5' '2*3,5' '(3,5)+1' ;;
  esac
done
echo "=== done $(date +%T)" >>"$OUT"

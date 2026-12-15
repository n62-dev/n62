#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# be hunt (night review 2026-12-08): Home/CAS through the review worktree's real engine host (tools/probes/engine.ts),
# guarded: the host-cpu check and the run are one command. env MODE=cas|raw, ANGLE=deg, DIGITS=n, FACTS=1 pass through.
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
R=$ROOT
export GIAC_OUT=${GIAC_OUT:-$ROOT/engine/giac/_out/gsl}
$ROOT/tools/devlock.sh status | grep -q '^host-cpu:' && { echo 'host-cpu held: not run'; exit 3; } || exec timeout ${TMO:-240} node "$R/tools/probes/engine.ts" "$@"

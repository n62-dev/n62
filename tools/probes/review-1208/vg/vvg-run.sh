#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# vvg runner (night review 2026-12-08, verifier of vg): waits until host-cpu is free, then runs each probe with the
# guard in the same command as the run. Output: vvg-run.out beside this script.
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
R=$ROOT
WT=$R
P=$R/tools/probes/review-1208/vg
O=$P/vvg-run.out
export GIAC_OUT=$R/engine/giac/_out/gsl
held() { "$R/tools/devlock.sh" status | grep -q '^host-cpu:'; }
step() { # $1 label, rest the command; waits for a free host-cpu, then guard + run in one line
  until ! held; do sleep 20; done
  echo "=== $1 ($(date +%T))" >>"$O"
  held && echo 'host-cpu held: not run' >>"$O" || timeout 300 "${@:2}" >>"$O" 2>&1
}
: >"$O"
step oracle "$R/tests/golden/.venv/bin/python" -I "$P/vvg-oracle.py"
step smoke node "$P/smoke-abs.mjs" 'sign(exp(LambertW(1)))' 'im(LambertW(1))' 're(exp(LambertW(1)))' '0^exp(LambertW(1))' '0^LambertW(1)' 'poisson_icdf(99000,1/2)' 'poisson_icdf(100001,1/2)' 'poisson_icdf(150000,1/2)' 'binomial_icdf(300000,1/2,1/2)' 'binomial_icdf(10,1/2,1/sqrt(2))' 'singular(tan(1/x)/x^2,x)' 'int(tan(1/x)/x^2,x,0.2,0.25)' 'int(tan(1/x)/x^2,x,1/5,1/4)'
step home env -C "$WT/app" FACTS=1 npx tsx "$WT/tools/probes/engine.ts" 'poisson_icdf(150000,1/2)' 'int(tan(1/x)/x^2,x,0.2,0.25)' 'int(tan(1/x)/x^2,x,1/5,1/4)' 'int(tan(1/x)/x^2,x,0.5,1)' 'sign(exp(LambertW(1)))' '0^exp(LambertW(1))' '0^(exp(LambertW(1)))'
step cas env -C "$WT/app" MODE=cas FACTS=1 npx tsx "$WT/tools/probes/engine.ts" 'sign(exp(LambertW(1)))' '0^exp(LambertW(1))' 'sign(exp(Ei(1)))' 'poisson_icdf(150000,1/2)'
step extremum env -C "$WT/app" npx tsx "$P/extremum-tiny.mts"
echo "=== done ($(date +%T))" >>"$O"

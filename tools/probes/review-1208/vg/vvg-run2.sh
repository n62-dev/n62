#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# vvg runner 2 (night review 2026-12-08, verifier of vg): the Home/CAS/extremum probes of vvg-run.sh, engine.ts by node
# (its header's way). Waits for a free host-cpu; guard + run in one line. Output: vvg-run2.out.
ROOT=$(git -C "$(dirname "$(readlink -f "$0")")" rev-parse --show-toplevel)
R=$ROOT
WT=$R
P=$R/tools/probes/review-1208/vg
O=$P/vvg-run2.out
export GIAC_OUT=$R/engine/giac/_out/gsl
held() { "$R/tools/devlock.sh" status | grep -q '^host-cpu:'; }
step() {
  until ! held; do sleep 20; done
  echo "=== $1 ($(date +%T))" >>"$O"
  held && echo 'host-cpu held: not run' >>"$O" || timeout 300 "${@:2}" >>"$O" 2>&1
}
: >"$O"
step extremum env -C "$WT/app" npx tsx "$P/extremum-tiny.mts"
step home env -C "$WT" FACTS=1 node tools/probes/engine.ts 'poisson_icdf(150000,1/2)' 'int(tan(1/x)/x^2,x,0.2,0.25)' 'int(tan(1/x)/x^2,x,1/5,1/4)' 'int(tan(1/x)/x^2,x,0.5,1)' 'sign(exp(LambertW(1)))' '0^exp(LambertW(1))'
step cas env -C "$WT" MODE=cas FACTS=1 node tools/probes/engine.ts 'sign(exp(LambertW(1)))' '0^exp(LambertW(1))' 'sign(exp(Ei(1)))' 'poisson_icdf(150000,1/2)'
step oracle "$R/tests/golden/.venv/bin/python" -I -c 'from mpmath import mp,lambertw,mpf; mp.dps=40; w=lambertw(1); print("W(1)",w); print("1/3 check", (mpf(1)/3))'
echo "=== done ($(date +%T))" >>"$O"

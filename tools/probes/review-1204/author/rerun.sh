#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Night review 2026-12-04: one rerun per backlog line of the review (the label as the argument). Prints what the app shows today.
#   tools/probes/review-1204/author/rerun.sh nr1204-be-1|nr1204-vg-1|nr1204-bu-1|nr1204-vr-1|nr1204-bu-2|nr1204-be-2|nr1204-vbe-1
# Install map (step 5; the run's probes hold absolute paths: make them relative to the checkout, as review-1116's are):
#   RUN/probes/vg-verify-py.ts -> review-1204/vg/verify-py.ts;  RUN/probes/bu/ansv-mark.mts -> review-1204/bu/ansv-mark.mts
#   RUN/probes/bu/silent-parts.probe.ts -> review-1204/bu/silent-parts.probe.ts
#   RUN/probes/vr-undo-early.engine.test.ts -> review-1204/vr/undo-early.probe.ts;  RUN/probes/vbe/solve.ts -> review-1204/be/solve.ts
#   RUN/probes/vbe/oracle.py, oracle2.py -> review-1204/be/ (LambertW, Solve oracles); RUN/probes/vg-oracle2.py, vg-run1.sh -> review-1204/vg/
#   RUN/probes/fh-find.ts, vfh-paste.ts, dc-scan.sh -> review-1204/;  RUN/probes/author/longlines.sh -> review-1204/author/longlines.sh
#   RUN/probes/author/vitest.config.mts (the app's Vite config; include ../tools/probes/review-1204/*/*.probe.ts)
# GIAC_OUT: a built engine (default engine/giac/_out/gsl of the checkout). N62_ROOT: the checkout (default: four folders up).
# Heavy work takes no lock here; run it when host-cpu is free.
set -u
H=$(dirname "$(readlink -f "$0")")
ROOT=${N62_ROOT:-$(readlink -f "$H/../../../..")}
export GIAC_OUT=${GIAC_OUT:-$ROOT/engine/giac/_out/gsl}
E="$ROOT/tools/probes/engine.ts"
P="$ROOT/tools/probes/review-1204"
vt() { env -C "$ROOT/app" npx vitest run --config "$H/vitest.config.mts" --silent=false "$1"; }
case ${1:-} in
  nr1204-be-1) # LambertW within ~2e-15 of -1/e shows -1 with ≈; right (oracle, mpmath): -0.999999887654547,
    # -0.999999999766836, -1.00000000023316 (branch -1); +1 of the second: 2.33164398141591e-10
    FACTS=1 node "$E" 'LambertW(-0.36787944117144)' 'LambertW(-1/e+10^-20)' 'LambertW(-1/e+10^-20,-1)' 'LambertW(-1/e+10^-20)+1'
    DIGITS=30 FACTS=1 node "$E" 'LambertW(-1/e+10^-20)' ;;
  nr1204-vg-1) # Copy › Python of a row that read a % or ppm chip (or Ans): the script computes 84 and 3.5E7; right (derived): 0.84, 35
    env -C "$ROOT/app" npx tsx "$P/vg/verify-py.ts" ;;
  nr1204-bu-1) # frozen Ans read with today's decimal mark: Copy 12345·2 for Ans 12.345 (x1000), (12,345)·2 for Ans 12345 (÷1000)
    env -C "$ROOT/app" npx tsx "$P/bu/ansv-mark.mts" ;;
  nr1204-vr-1) # CAS f:=x^2+y, y:=3, Memory delete f, Undo, y:=5: f reads x^2+3; right (the control): x^2+y
    vt undo-early ;;
  nr1204-bu-2) # S2: Restore silently replaces a Function entry made after the last restore; right: offered
    vt silent-parts ;;
  nr1204-be-2) # S2: Solve takes the hole of sin(x)/x=1 and (exp(x)-1)/x=1 for a root; right (derived): no root
    node "$P/be/solve.ts" 'sin(x)/x=1 | 0.1' 'sin(x)/x=1 | 2' '(exp(x)-1)/x=1 | 0.1' ;;
  nr1204-vbe-1) # S2: Solve refuses the root 1E-20 of exp(x)-1=10^-20 and ln(1+x)=10^-20 (oracle: expm1, log1p); control x+x^2=10^-20
    node "$P/be/solve.ts" 'exp(x)-1=10^-20 | 0.1' 'ln(1+x)=10^-20 | 0.1' 'x+x^2=10^-20 | 0.1' ;;
  *) echo "usage: rerun.sh nr1204-be-1|nr1204-vg-1|nr1204-bu-1|nr1204-vr-1|nr1204-bu-2|nr1204-be-2|nr1204-vbe-1" >&2; exit 2 ;;
esac

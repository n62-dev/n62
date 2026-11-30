# SPDX-License-Identifier: GPL-3.0-or-later
# G814 (nightly 259 triage, sandra): the oracle of a trig function of a huge angle, as cited in precision.yaml g814-cos-e-1e6.
# source: oracle (mpmath). f(X) for a trig function f and a huge X: X's integer part has D = log10|X| digits, so the value needs
# X to D + m digits; evaluated at margins m = 40 and m = 80 and accepted only when both agree to 20 digits.
# usage: tests/golden/.venv/bin/python -I tools/probes/huge-trig-oracle.py '<f>' '<X as mpmath expr>' ...   e.g. cos 'exp(3628800)'
import sys, time
from mpmath import mp, mpf, exp, cos, sin, tan, cosh, sinh, log10, nstr, pi
args = sys.argv[1:]
for f, xs in zip(args[0::2], args[1::2]):
    mp.dps = 30
    D = float(log10(abs(eval(xs))))
    out = []
    for m in (40, 80):
        mp.dps = int(D) + m
        t0 = time.time()
        v = eval(f)(eval(xs))
        out.append((nstr(v, 22), round(time.time() - t0, 1)))
    print(f, xs, f"D={D:.4g}", out, "AGREE" if out[0][0][:20] == out[1][0][:20] else "DIFFER", flush=True)

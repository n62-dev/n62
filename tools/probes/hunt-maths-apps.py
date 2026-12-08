# SPDX-License-Identifier: GPL-3.0-or-later
"""sandra's S57 oracle values for hunt-maths-apps.spec.ts (mpmath 1.3.0 at 60 digits; exact Fractions where rational).
  tests/golden/.venv/bin/python tools/probes/hunt-maths-apps.py
"""
from fractions import Fraction as F

from mpmath import mp


def M(q):
    return mp.mpf(q.numerator) / q.denominator

mp.dps = 60
x = F("1.4142135623730950488016887242")  # Function's copied root, as the clipboard held it
print("Function root² − 2 =", mp.nstr(M(x * x - 2), 15), "(exact", x * x - 2, ")")
s = mp.mpf("1.326724665242200223635099298")
print("Solve x·e^x =", mp.nstr(s * mp.exp(s), 30))
xs, ys = [1, 2, 3, 4, 5], [F(v) for v in ("2.1", "3.9", "6.2", "7.8", "10.1")]
n = len(xs)
mx, my = F(sum(xs), n), sum(ys) / n
sxy = sum((a - mx) * (b - my) for a, b in zip(xs, ys))
sxx = sum((a - mx) ** 2 for a in xs)
syy = sum((b - my) ** 2 for b in ys)
print("linreg slope", sxy / sxx, "intercept", my - sxy / sxx * mx, "r²", mp.nstr(M(sxy * sxy / (sxx * syy)), 15))
d = [F(v) for v in ("1.5", "2.25", "3.7", "4.1", "7")]
m = sum(d) / len(d)
ss = sum((v - m) ** 2 for v in d)
print("stats1 mean", m, "sample sd", mp.nstr(mp.sqrt(M(ss / (len(d) - 1))), 15), "population sd", mp.nstr(mp.sqrt(M(ss / len(d))), 15))

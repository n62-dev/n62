# SPDX-License-Identifier: GPL-3.0-or-later
# vvg probe (night review 2026-12-08, verifier of vg): oracle values for vg-1 (icdf medians) and vg-4 (W(1) real).
#   tests/golden/.venv/bin/python vvg-oracle.py
from mpmath import mp, mpf, gammainc, lambertw, betainc, sqrt, exp, im

mp.dps = 50
lam = 150000
for k in (lam - 1, lam):
    # P(K <= k) for K ~ Poisson(lam) = Q(k+1, lam), the regularized upper incomplete gamma
    print("poisson cdf", k, gammainc(k + 1, lam, mp.inf, regularized=True))
n, m = 300000, 150000
for k in (m - 1, m):
    # P(K <= k) for K ~ B(n, 1/2) = I_{1/2}(n-k, k+1)
    print("binomial cdf", k, betainc(n - k, k + 1, 0, mpf(1) / 2, regularized=True))
# binomial_icdf(10,1/2,1/sqrt(2)): cdf at 5 and 6
from math import comb
print("B(10,1/2) cdf5", mpf(sum(comb(10, j) for j in range(6))) / 1024, "cdf6", mpf(sum(comb(10, j) for j in range(7))) / 1024, "t", 1 / sqrt(2))
w = lambertw(1)
print("W(1)", w, "im", im(w), "exp(W(1))", exp(w))

# SPDX-License-Identifier: GPL-3.0-or-later
# Oracle for sandra's CAS/Home hunt 2026-12-07 (hunt-cas-1207.ts prints what N62 shows for the same inputs).
#   tests/golden/.venv/bin/python tools/probes/hunt-cas-1207-oracle.py
# Discrete icdfs: the least k with cdf(k) >= q, summed in exact fractions (binomial) or at 60 digits (poisson).
# gammad(2,3) and betad(2,3) have closed-form cdfs: P(2,3x) = 1 - e^(-3x)(1+3x), I_x(2,3) = 6x^2 - 8x^3 + 3x^4; bisection at 50 digits.
from fractions import Fraction
from math import comb
from mpmath import mp, mpf, exp, expm1, nstr, cos, sin, pi

def binomial_icdf(n, p, q):
    c = Fraction(0)
    for k in range(n + 1):
        c += comb(n, k) * p**k * (1 - p) ** (n - k)
        if c >= q:
            return k

def poisson_icdf(lam, q):
    mp.dps = 60
    c, t, k = mpf(0), exp(-mpf(lam)), 0
    while True:
        c += t
        if c >= q:
            return k
        k += 1
        t = t * lam / k

def bis(f, lo, hi):
    for _ in range(300):
        m = (lo + hi) / 2
        if f(m) > 0:
            hi = m
        else:
            lo = m
    return lo

half = Fraction(1, 2)
for e in (13, 14, 15, 16, 17, 20, 30):
    print(f"binomial_icdf(1000,0.5,10^-{e})", binomial_icdf(1000, half, Fraction(1, 10**e)))
for e in (14, 17, 20):
    print(f"binomial_icdf(1000,0.5,1-10^-{e})", binomial_icdf(1000, half, 1 - Fraction(1, 10**e)))
mp.dps = 60
for e in (15, 17, 20):
    print(f"poisson_icdf(1000,1-10^-{e})", poisson_icdf(1000, 1 - mpf(10) ** -e))
print("poisson_icdf(10,1-10^-20)", poisson_icdf(10, 1 - mpf(10) ** -20))
mp.dps = 50
G = lambda x: -expm1(-3 * x) - 3 * x * exp(-3 * x)
GU = lambda x: exp(-3 * x) * (1 + 3 * x)
B = lambda x: 6 * x**2 - 8 * x**3 + 3 * x**4
BU = lambda x: (1 - x) ** 3 * (1 + 3 * x)
for e in (13, 15, 20):
    q = mpf(10) ** -e
    print(f"gammad_icdf(2,3,10^-{e})", nstr(bis(lambda x: G(x) - q, mpf(0), mpf(20)), 12),
          f"  betad_icdf(2,3,10^-{e})", nstr(bis(lambda x: B(x) - q, mpf(0), mpf(1)), 12))
for e in (14, 15):
    q = mpf(10) ** -e
    print(f"gammad_icdf(2,3,1-10^-{e})", nstr(bis(lambda x: q - GU(x), mpf(0), mpf(40)), 12),
          f"  betad_icdf(2,3,1-10^-{e})", nstr(bis(lambda x: q - BU(x), mpf(0), mpf(1)), 12))
# Principal-root values Home itself uses for z^(1/3) (P5): ((x^3)^(1/3) = |x| e^(i pi/3) for x < 0)
w = cos(pi / 3) + 1j * sin(pi / 3)
print("int((x^3)^(1/3),x,-1,0) principal", nstr(w / 2, 12))
print("limit((x^3)^(1/3),x,-1) principal", nstr(w, 12))
print("int((x^3)^(2/3),x,-1,1) principal", nstr((cos(2 * pi / 3) + 1j * sin(2 * pi / 3)) / 3 + mpf(1) / 3, 12))
print("int((x^5)^(1/5),x,-1,0) principal", nstr((cos(pi / 5) + 1j * sin(pi / 5)) / 2, 12))

# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n6: discrete quantiles by mpmath's regularized incomplete gamma / beta (cdf), bisection on k.
import mpmath as mp
mp.mp.dps = 40
def pcdf(l, k): return mp.gammainc(k + 1, l, mp.inf, regularized=True)       # P(K <= k) = Q(k+1, l)
def bcdf(n, p, k): return mp.betainc(n - k, k + 1, 0, 1 - p, regularized=True)  # P(K <= k) = I_{1-p}(n-k, k+1)
def least(cdf, t, lo, hi):
    while lo < hi:
        m = (lo + hi) // 2
        if cdf(m) >= t: hi = m
        else: lo = m + 1
    return lo
for l, t in [(1000, '0.5'), (20000, '0.5'), (90000, '0.5'), (150000, '1e-6'), (200000, '0.5')]:
    print(f"poisson_icdf({l},{t}) =", least(lambda k: pcdf(mp.mpf(l), k), mp.mpf(t), 0, 4 * l))
for n, p in [(100000, '0.9'), (250000, '0.4'), (1000000, '0.5')]:
    print(f"binomial_icdf({n},{p},0.5) =", least(lambda k: bcdf(n, mp.mpf(p), k) if k < n else mp.mpf(1), mp.mpf('0.5'), 0, n))

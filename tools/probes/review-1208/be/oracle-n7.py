# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n7: geometric (support k >= 1, P(K <= k) = 1-(1-p)^k) and negbinomial (failures k >= 0) quantiles, exact
# fractions for rational t, mpmath for the huge one.
from fractions import Fraction as F
from math import comb
import mpmath as mp
mp.mp.dps = 60
def geo(p, t):
    k = 1
    while 1 - (1 - p)**k < t: k += 1
    return k
print("geometric_icdf(1/2,1-10^-20)", geo(F(1,2), 1-F(1,10**20)), "(1/2,1-10^-15)", geo(F(1,2), 1-F(1,10**15)), "(1/2,10^-30)", geo(F(1,2), F(1,10**30)))
print("geometric_icdf(1/3,1/3)", geo(F(1,3), F(1,3)), "(1/2,3/4)", geo(F(1,2), F(3,4)))
x = mp.log(mp.mpf(1)/2) / mp.log(1 - mp.mpf(10)**-20); print("geometric_icdf(10^-20,1/2) = ceil", x, "=", mp.ceil(x))
def nb(n, p, t):
    s = F(0); k = 0
    while True:
        s += comb(n + k - 1, k) * p**n * (1 - p)**k
        if s >= t: return k
        k += 1
print("negbinomial_icdf(3,1/2,1-10^-20)", nb(3, F(1,2), 1-F(1,10**20)), "(3,1/2,1/8)", nb(3, F(1,2), F(1,8)), "(3,1/2,10^-30)", nb(3, F(1,2), F(1,10**30)))

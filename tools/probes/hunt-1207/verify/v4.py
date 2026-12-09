# SPDX-License-Identifier: GPL-3.0-or-later
from mpmath import mp, mpf, exp
from math import comb
from fractions import Fraction as F
mp.dps=40
print("geom", 1-(1-mpf(10)**-6)**(10**6))
print("pow", (1+mpf(10)**-6)**(10**6))
lam=10; q=1-mpf(10)**-20; mp.dps=60
s=mpf(0); t=exp(-mpf(lam)); k=0
while True:
    s+=t
    if s>=q: break
    k+=1; t=t*lam/k
print("poisson(10,1-1e-20)",k)
n=1000; s=F(0); q=1-F(1,10**20)
for k in range(n+1):
    s+=F(comb(n,k),2**n)
    if s>=q: print("binom 1-1e-20",k); break

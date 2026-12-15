# SPDX-License-Identifier: GPL-3.0-or-later
from fractions import Fraction as F
from math import comb
from mpmath import mp, mpf, gammainc, betainc, findroot, exp, factorial
mp.dps=50
n=1000
def bicdf(q):
    s=F(0); 
    for k in range(n+1):
        s+=F(comb(n,k),2**n)
        if s>=q: return k
for q in [F(1,10**30),F(1,10**20),F(1,10**14),1-F(1,10**17)]: print("binom",q if q<1 else "1-..", bicdf(q))
def picdf(q,lam=1000):
    s=mpf(0); t=exp(-mpf(lam)); k=0
    while True:
        s+=t
        if s>=q: return k
        k+=1; t=t*lam/k
mp.dps=60
for e in [15,20]: print("poisson 1-1e-%d"%e, picdf(1-mpf(10)**-e))
mp.dps=40
G=lambda x: gammainc(2,0,3*x,regularized=True)
B=lambda x: betainc(2,3,0,x,regularized=True)
print("gammad 1e-13", findroot(lambda x: G(x)-mpf(10)**-13, mpf('1.5e-7')))
print("gammad 1-1e-14", findroot(lambda x: G(x)-(1-mpf(10)**-14), 12))
print("betad 1e-15", findroot(lambda x: B(x)-mpf(10)**-15, mpf('1.3e-8')))
print("betad 1-1e-15", findroot(lambda x: B(x)-(1-mpf(10)**-15), mpf('0.99999')))

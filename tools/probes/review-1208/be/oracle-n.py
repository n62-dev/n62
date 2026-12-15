# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle for n1/n2 (night review 2026-12-08): exact fractions for the binomial ties, mpmath for the rest.
from fractions import Fraction as F
from math import comb
import mpmath as mp
mp.mp.dps = 60
def bicdf(n, p, t):
    s = F(0); 
    for k in range(n + 1):
        s += comb(n, k) * p**k * (1 - p)**(n - k)
        if s >= t: return k
    return None
print("binomial_icdf(1,1/2,1/2)", bicdf(1, F(1,2), F(1,2)))
print("binomial_icdf(3,1/2,1/8)", bicdf(3, F(1,2), F(1,8)), "(…,1/2)", bicdf(3, F(1,2), F(1,2)), "(…,7/8)", bicdf(3, F(1,2), F(7,8)))
print("binomial_icdf(5,1/3,112/243)", bicdf(5, F(1,3), F(112,243)), "0.4609053497942:", bicdf(5, F(1,3), F('0.4609053497942')), "0.4609053497943:", bicdf(5, F(1,3), F('0.4609053497943')))
print("binomial_icdf(5,1/10,59049/100000)", bicdf(5, F(1,10), F('0.59049')))
print("binomial_icdf(5,double 0.1,double 0.59049)", bicdf(5, F(0.1), F(0.59049)))
print("binomial_icdf(10,1/2,1/2)", bicdf(10, F(1,2), F(1,2)), "(10,0.3,1)", bicdf(10, F(3,10), F(1)), "(4,1/2,11/16)", bicdf(4, F(1,2), F(11,16)))
print("binomial_icdf(1000,1/2,10^-30)", bicdf(1000, F(1,2), F(1,10**30)), "1-10^-17:", bicdf(1000, F(1,2), 1-F(1,10**17)))
# p = sqrt(2)/2, n=2: cdf(0) = (1-p)^2 = 3/2 - sqrt(2); t = 1 - sqrt(2) + 1/2 equals it exactly
p = 1/mp.sqrt(2); print("binomial (2,1/sqrt2) cdf0", (1-p)**2, "t", 1-mp.sqrt(2)+mp.mpf(1)/2)
def picdf(l, t):
    s = mp.mpf(0); term = mp.e**(-l); k = 0
    while True:
        s += term
        if s >= t: return k
        k += 1; term = term * l / k
print("poisson_icdf(10,1-10^-20)", picdf(mp.mpf(10), 1-mp.mpf(10)**-20), "(1000,1-10^-15)", picdf(mp.mpf(1000), 1-mp.mpf(10)**-15))
print("poisson_icdf(2,1/2)", picdf(mp.mpf(2), mp.mpf(1)/2), "(ln2,1/2)", picdf(mp.log(2), mp.mpf(1)/2), "cdf0 at ln2", mp.e**(-mp.log(2)))
print("poisson_icdf(200000,1/2)", picdf(mp.mpf(200000), mp.mpf(1)/2))
# n1: values
z = mp.sqrt(mp.sin(4)+0j); print("sqrt(sin4)", z, "exp(4z)", mp.exp(4*z), "ln(exp(4z))", mp.log(mp.exp(4*z)), "ln(exp(4i))", mp.log(mp.exp(4j)))
print("sqrt(exp(8z))", mp.sqrt(mp.exp(8*z)), "sqrt(1-sqrt2)*sqrt(1-sqrt3)", mp.sqrt(1-mp.sqrt(2)+0j)*mp.sqrt(1-mp.sqrt(3)+0j))
print("sqrt(z^4)", mp.sqrt(z**4), "(z^2)^(1/2)", mp.sqrt(z**2), "exp(z)^2", mp.exp(z)**2)
print("exp(asin(2))", mp.exp(mp.asin(2)), "exp(acos(2))", mp.exp(mp.acos(2)), "sqrt(asin2)", mp.sqrt(mp.asin(2)))
print("sqrt(-pi)^3", mp.sqrt(-mp.pi+0j)**3)

# SPDX-License-Identifier: GPL-3.0-or-later
from mpmath import mp, mpf, sin, cos, gamma, findroot, zeta, besselj, quad, exp, factorial
mp.dps=40
print("area cos30x", sin(30)/30)
print("area 1/x^0.99", 1/mpf('0.01'))
print("Gamma=100", findroot(lambda x: gamma(x)-100, 5))
print("x!=100", findroot(lambda x: gamma(x+1)-100, 5))
print("zeta=2", findroot(lambda x: zeta(x)-2, 1.7))
print("J0=.5", findroot(lambda x: besselj(0,x)-mpf(1)/2, 1))

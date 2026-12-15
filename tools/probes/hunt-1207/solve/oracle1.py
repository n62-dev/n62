# SPDX-License-Identifier: GPL-3.0-or-later
# source: oracle (mpmath, 40 digits) for the hunt's Solve/Function cases
import mpmath as m
m.mp.dps = 40
print("Gamma(x)=100 near 5.9:", m.findroot(lambda x: m.gamma(x) - 100, 5.9))
print("Gamma(x)=100 near 0.01:", m.findroot(lambda x: m.gamma(x) - 100, 0.0099))
print("Gamma(x)=0.5 in (-4,-3):", m.findroot(lambda x: m.gamma(x) - 0.5, (-3.6, -3.01), solver="anderson"), m.gamma(-3.635))
print("exp(x)=1e300:", m.log(m.mpf(10)**300))
print("10^x=10^250 root 250; 2^x=10^200:", 200 / m.log10(2))
print("1-cos(x)=1e-20:", m.acos(1 - m.mpf(10)**-20))
print("sin root near 1e20:", m.pi * m.nint(m.mpf("101692005804391660000.74626526") / m.pi), m.mpf("101692005804391660000.74626526") / m.pi)

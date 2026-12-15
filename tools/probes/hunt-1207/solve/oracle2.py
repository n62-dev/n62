# SPDX-License-Identifier: GPL-3.0-or-later
# source: oracle (mpmath quad, 40 digits) for the hunt's Function-app areas
import mpmath as m
m.mp.dps = 40
Q = m.quad
print("sin(1/x) 0.01..1", Q(lambda x: m.sin(1/x), m.linspace(m.mpf("0.01"), 1, 400)))
print("besselJ0 0..10", Q(lambda x: m.besselj(0, x), [0, 10]))
print("x sin(1/x) 0.001..1", Q(lambda x: x*m.sin(1/x), m.linspace(m.mpf("0.001"), 1, 2000)))
print("cos(x^2) 0..10", Q(lambda x: m.cos(x**2), m.linspace(0, 10, 200)))
print("exp(x)cos(100x) 0..1", Q(lambda x: m.exp(x)*m.cos(100*x), m.linspace(0, 1, 50)))
print("sin(x)/x 1e-7..100", Q(lambda x: m.sin(x)/x, m.linspace(m.mpf("1e-7"), 100, 100)))
print("|x-0.3|^0.01 0..1", (m.mpf("0.3")**m.mpf("1.01") + m.mpf("0.7")**m.mpf("1.01"))/m.mpf("1.01"))
print("x^-0.99 0..1", 1/(1-m.mpf("0.99")), "x^-0.999", 1/(1-m.mpf("0.999")))
print("Gamma 1..3", Q(m.gamma, [1, 3]))
print("1/sqrt|x| -1..1 = 4; ln|x| -1..1 = -2")

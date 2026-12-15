# SPDX-License-Identifier: GPL-3.0-or-later
from mpmath import mp, mpf, atan, pi, sin, tan, exp, log, sqrt
mp.dps=40
x=mpf('16356.7021499152584960560861'); print("tan", tan(x), (x-atan(mpf(10)**6))/pi)
print("nearest tan root to 89", atan(mpf(10)**6)+28*pi)
print("sin roots near 80", pi/2+12*2*pi, pi/2+13*2*pi, "64.40=", pi/2+10*pi)
print("ln root", exp(-700), "exp root", log(mpf(10)**300))

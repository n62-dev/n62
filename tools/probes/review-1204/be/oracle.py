# SPDX-License-Identifier: GPL-3.0-or-later
# vbe verifier oracle (night review 2026-12-04)
from mpmath import mp, mpf, lambertw, e, cos, sin, pi, besselj, bessely, airyai, psi, exp, log
mp.dps = 50
print('W0(-0.36787944117144) =', mp.nstr(lambertw(mpf('-0.36787944117144')), 20))
print('x+1/e =', mp.nstr(mpf('-0.36787944117144')+1/e, 5))
print('W0(-1/e+1e-20) =', mp.nstr(lambertw(-1/e+mpf(10)**-20), 22))
print('W0(-1/e+1e-40) =', mp.nstr(lambertw(-1/e+mpf(10)**-40), 25))
print('W-1(-1/e+1e-20) =', mp.nstr(lambertw(-1/e+mpf(10)**-20, -1), 22))
print('W0(-1/e+1e-20)+1 =', mp.nstr(lambertw(-1/e+mpf(10)**-20)+1, 15))
print('W0(-1/e+1e-11) =', mp.nstr(lambertw(-1/e+mpf(10)**-11), 15))
print('10^2000 mod 360 =', pow(10,2000,360), ' 10^999 mod 360 =', pow(10,999,360))
print('cos 280deg =', mp.nstr(cos(280*pi/180), 15), ' sin 280deg =', mp.nstr(sin(280*pi/180), 15))
print('J0(2.404825557695773) =', mp.nstr(besselj(0, mpf(2.404825557695773)), 15))
print('Y0(0.8935769662791675) =', mp.nstr(bessely(0, mpf(0.8935769662791675)), 15))
print('Ai(-2.338107410459767) =', mp.nstr(airyai(mpf(-2.338107410459767)), 15))
print('Psi(1.4616321449683623) =', mp.nstr(psi(0, mpf(1.4616321449683623)), 15))
# be-2 derivation: m = 1/(1 - f f''/f'^2) for f = sin(x)/x - 1 at x=1e-16
x = mpf('1e-16'); f = lambda t: sin(t)/t - 1
from mpmath import diff
print('m(sin x/x -1, 1e-16) =', mp.nstr(1/(1 - f(x)*diff(f,x,2)/diff(f,x)**2), 10))

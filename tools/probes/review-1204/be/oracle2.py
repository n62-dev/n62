# SPDX-License-Identifier: GPL-3.0-or-later
# vbe verifier oracle 2: be-4 with decimal literals read exactly; vbe-1 roots.
from mpmath import mp, mpf, besselj, bessely, airyai, psi, log1p, expm1, sqrt
mp.dps = 60
print('J0 =', mp.nstr(besselj(0, mpf('2.404825557695773')), 15))
print('Y0 =', mp.nstr(bessely(0, mpf('0.8935769662791675')), 15))
print('Ai =', mp.nstr(airyai(mpf('-2.338107410459767')), 15))
print('Psi =', mp.nstr(psi(0, mpf('1.4616321449683623')), 15))
for k in (15, 20, 25, 28, 30):
    print(f'exp(x)-1=1e-{k}: x =', mp.nstr(log1p(mpf(10)**-k), 15), f'  ln(1+x)=1e-{k}: x =', mp.nstr(expm1(mpf(10)**-k), 15))
print('cos(x)=1-1e-40: x =', mp.nstr(mp.acos(1-mpf(10)**-40), 15))

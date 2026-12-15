# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n10: principal values (mpmath, 50 digits).
import mpmath as mp
mp.mp.dps = 50
c = mp.mpc(mp.pi - 4); a = mp.mpc(1 - mp.sqrt(2)); r = lambda n, v: print(n, "=>", mp.nstr(v, 15))
r("1/sqrt(1/(pi-4)^3)", 1/mp.sqrt(1/c**3)); r("ln(1/(pi-4)^3)", mp.log(1/c**3)); r("sqrt(1/(sqrt2-2)^3)", mp.sqrt(1/mp.mpc(mp.sqrt(2)-2)**3))
r("sqrt(1/(pi-4)^7)", mp.sqrt(1/c**7)); r("(pi-4)^(-3/2)", c**(-1.5)); r("sqrt((pi-4)^3)", mp.sqrt(c**3)); r("sqrt(1/(pi-4)^2)", mp.sqrt(1/c**2))
r("sqrt(1/a^3)", mp.sqrt(1/a**3)); r("sqrt(5/a^3)", mp.sqrt(5/a**3)); r("conj(sqrt(a))", mp.conj(mp.sqrt(a))); r("sqrt(1/(e-3)^3)", mp.sqrt(1/mp.mpc(mp.e-3)**3))
r("sqrt(4/(pi-4)^3)", mp.sqrt(4/c**3)); r("sqrt((pi-4)^-3*2)", mp.sqrt(c**-3*2))

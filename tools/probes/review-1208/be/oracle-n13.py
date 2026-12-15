# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n13 (mpmath, 50 digits).
import mpmath as mp
mp.mp.dps = 50
z = mp.sqrt(mp.mpc(mp.pi - 4)); r = lambda n, v: print(n, "=>", mp.nstr(v, 15))
r("abs(z+1)", abs(z + 1)); r("abs(ln(pi-4))", abs(mp.log(mp.mpc(mp.pi - 4)))); r("abs(asin(pi))", abs(mp.asin(mp.pi)))
r("abs(z-sqrt(2-pi))", abs(z - mp.sqrt(mp.mpc(2 - mp.pi)))); r("sqrt(z^2)", mp.sqrt(z**2)); r("abs(z^3)", abs(z**3)); r("abs(exp(z))", abs(mp.exp(z)))
r("abs(1/(z+1))", abs(1/(z + 1))); r("arg(z+1)", mp.arg(z + 1)); r("abs(z*i+1)", abs(z*1j + 1)); r("sign(z+1)", (z + 1)/abs(z + 1))

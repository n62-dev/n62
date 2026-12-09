# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n9: principal values (mpmath, 50 digits).
import mpmath as mp
mp.mp.dps = 50
c = mp.pi - 4; s2 = 1 - mp.sqrt(2); s4 = mp.sin(4)
r = lambda name, v: print(name, "=>", mp.nstr(v, 15))
r("sqrt(1/(pi-4)^3)", mp.sqrt(1/mp.mpc(c)**3)); r("sqrt(1/(1-sqrt2)^3)", mp.sqrt(1/mp.mpc(s2)**3)); r("sqrt(2/(pi-4)^3)", mp.sqrt(2/mp.mpc(c)**3))
r("sqrt(1/sin4^3)", mp.sqrt(1/mp.mpc(s4)**3)); r("sqrt(1/(pi-4)^5)", mp.sqrt(1/mp.mpc(c)**5)); r("sqrt(1/(pi-4))", mp.sqrt(1/mp.mpc(c)))
r("(1/(pi-4)^3)^(1/4)", (1/mp.mpc(c)**3)**(mp.mpf(1)/4)); r("(1/(pi-4)^3)^(3/2)", (1/mp.mpc(c)**3)**(mp.mpf(3)/2)); r("sqrt(1/(-2)^3)", mp.sqrt(mp.mpc(-1)/8))
r("sqrt(1/(pi-4)^3)*sqrt((pi-4)^3)", mp.sqrt(1/mp.mpc(c)**3)*mp.sqrt(mp.mpc(c)**3)); r("sqrt(1/(pi-4)^3)^2", mp.sqrt(1/mp.mpc(c)**3)**2)
r("Ci(1e-20)", mp.ci(mp.mpf(10)**-20)); r("Ei(1e-20)", mp.ei(mp.mpf(10)**-20)); r("Ci(1e-10)", mp.ci(mp.mpf(10)**-10)); r("Ei(-1e-20)", mp.ei(-mp.mpf(10)**-20))
r("Psi(1+1e-20)+gamma", mp.digamma(1+mp.mpf(10)**-20)+mp.euler); r("Gamma(-2+1e-20)", mp.gamma(-2+mp.mpf(10)**-20)); r("Gamma(-2+1e-10)", mp.gamma(-2+mp.mpf(10)**-10))
r("conj((pi-4)^(-1/2))", mp.conj(mp.mpc(c)**-0.5)); r("conj(sqrt(pi-4))", mp.conj(mp.sqrt(mp.mpc(c)))); r("conj(ln(pi-4))", mp.conj(mp.log(mp.mpc(c))))
r("conj(asin(pi))", mp.conj(mp.asin(mp.pi))); r("conj(acos(2))", mp.conj(mp.acos(2))); r("conj(exp(sqrt(sin4)))", mp.conj(mp.exp(mp.sqrt(mp.mpc(s4)))))
r("cos(10^300)", mp.cos(mp.mpf(10)**300))

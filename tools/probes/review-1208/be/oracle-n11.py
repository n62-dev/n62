# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n11: z = sqrt(pi-4) = 0.9265 i; dot conjugates its first vector (G227), the 2-norm is sqrt(sum |x|^2).
import mpmath as mp
mp.mp.dps = 50
z = mp.sqrt(mp.mpc(mp.pi - 4)); r = lambda n, v: print(n, "=>", mp.nstr(v, 15))
r("dot([z,1],[z,1])", mp.conj(z)*z + 1); r("l2norm([z,1])", mp.sqrt(abs(z)**2 + 1)); r("dot([sqrt(sin4)],[1])", mp.conj(mp.sqrt(mp.mpc(mp.sin(4)))))
r("dot([2i,1],[2i,1])", mp.conj(2j)*2j + 1); r("l2norm([2i,1])", mp.sqrt(5)); r("maxnorm([z,1])", abs(z))

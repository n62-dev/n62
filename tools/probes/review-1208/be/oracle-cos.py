# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle: cos of 10^300 exact and of the IEEE double nearest 1e300.
import mpmath as mp
mp.mp.dps = 400
print("cos(10^300) exact", mp.nstr(mp.cos(mp.mpf(10)**300), 15))
print("cos(double 1e300)", mp.nstr(mp.cos(mp.mpf(1e300)), 15), "double-10^300 =", mp.nstr(mp.mpf(1e300)-mp.mpf(10)**300, 5))

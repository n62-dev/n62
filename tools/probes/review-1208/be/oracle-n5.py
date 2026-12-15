# SPDX-License-Identifier: GPL-3.0-or-later
# be oracle n5: the binomial cdf at the typed decimals read exactly (Home's exact decimals) and as IEEE doubles (CAS).
from fractions import Fraction as F
from math import comb
def bicdf(n, p, t):
    s = F(0)
    for k in range(n + 1):
        s += comb(n, k) * p**k * (1 - p)**(n - k)
        if s >= t: return k
for n, p, t in [(10,'0.1','0.3486784401'),(5,'0.1','0.59049'),(2,'0.3','0.49'),(2,'0.7','0.09'),(3,'0.1','0.729'),(2,'0.1','0.81'),(4,'0.5','0.6875')]:
    print(f"binomial_icdf({n},{p},{t}) decimal-exact:", bicdf(n, F(p), F(t)), " double:", bicdf(n, F(float(p)), F(float(t))))

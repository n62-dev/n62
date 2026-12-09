# SPDX-License-Identifier: GPL-3.0-or-later
# source: derived (closed forms of the swept integrals) evaluated with mpmath at 40 digits; judges area-sweep.ts's rows:
# a row shown with ≈ (no ⚠, warn false) must equal the oracle rounded to the shown significant digits.
import re
import sys
import mpmath as m
m.mp.dps = 40

def exact(f, a, b):
    a, b = m.mpf(a), m.mpf(b)
    k = m.mpf(re.search(r"\((\d+)\*x\)", f).group(1))
    if f.startswith("cos"):
        return (m.sin(k*b) - m.sin(k*a)) / k
    # ∫ e^(-x/4) sin(kx) dx = e^(-x/4) (-(1/4) sin kx - k cos kx) / (1/16 + k²)
    F = lambda x: m.exp(-x/4) * (-m.sin(k*x)/4 - k*m.cos(k*x)) / (m.mpf(1)/16 + k*k)
    return F(b) - F(a)

def sig(t):
    return len(re.sub(r"^0+", "", re.sub(r"[-.]", "", t.split("E")[0])))

wrong = total = 0
for line in open(sys.argv[1]):
    f, a, b, shown, mark, warn, method = line.rstrip("\n").split("\t")
    if shown == "REFUSED":
        print("REFUSED", f, a, b)
        continue
    total += 1
    v = exact(f, a, b)
    n = sig(shown)
    ok = m.nstr(v, n, strip_zeros=False) == m.nstr(m.mpf(shown), n, strip_zeros=False) or abs(m.mpf(shown) - v) <= m.mpf(10)**(m.floor(m.log10(abs(v))) - n + 1) / 2
    if not ok and mark == "≈" and warn == "false":
        wrong += 1
        print(f"WRONG {f:22s} [{a},{b}] N62 ≈ {shown:>18s} oracle {m.nstr(v, 15):>20s} ({method})")
print(f"{wrong} of {total} rows shown with ≈ and no warning have a wrong digit")

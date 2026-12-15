# SPDX-License-Identifier: GPL-3.0-or-later
# source: oracle (mpmath findroot, 40 digits): roots N62's Solve gave with 28-29 confirmed digits (full)
import mpmath as m
m.mp.dps = 40
rows = [
    ("Si(x)=1", lambda x: m.si(x) - 1, 1.06, "1.0648397255365608896219667488"),
    ("Ci(x)=0", lambda x: m.ci(x), 0.6, "0.6165054856207162337971104041"),
    ("Ei(x)=1", lambda x: m.ei(x) - 1, 0.68, "0.6775499178144678439876056692"),
    ("erf(x)=1-1e-10", lambda x: m.erf(x) - (1 - m.mpf(10)**-10), 4.57, "4.572824967389485278741"),
    ("igamma(2,x)=0.5", lambda x: m.gammainc(2, 0, x) - m.mpf("0.5"), 1.68, "1.6783469900166606534128845121"),
    ("normal cdf=0.975", lambda x: m.ncdf(x) - m.mpf("0.975"), 1.96, "1.9599639845400542355245944305"),
    ("LambertW(x)=1", lambda x: m.lambertw(x) - 1, 2.7, "2.718281828459045235360287471"),
    ("Zeta(x)=2", lambda x: m.zeta(x) - 2, 1.73, "1.7286472389981836181351030103"),
    ("x^x=0.7", lambda x: x**x - m.mpf("0.7"), 0.46, "0.46233752748759900677849158261"),
    ("atan(x)=1.5707963", lambda x: m.atan(x) - m.mpf("1.5707963"), 37320539.6, "37320539.58671654132004"),
    ("(1+1/x)^x=2.718", lambda x: (1 + 1/x)**x - m.mpf("2.718"), 4821.7, "4821.665555381780340711"),
    ("ln(1+x)/x=0.999999", lambda x: m.log(1 + x)/x - m.mpf("0.999999"), 2e-6, "2.00000266666977778E-6"),
    ("(1+x)^(1/x)=2.7", lambda x: (1 + x)**(1/x) - m.mpf("2.7"), 0.0136, "0.01361885339782870927654273"),
]
for name, f, x0, shown in rows:
    r = m.findroot(f, x0)
    s = m.mpf(shown)
    agree = -m.log10(abs(s - r) / abs(r)) if s != r else 40
    print(f"{name:22s} oracle {m.nstr(r, 30):>36s}  N62 full {shown:>32s}  agrees to ~{m.nstr(agree, 3)} digits")

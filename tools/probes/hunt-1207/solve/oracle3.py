# SPDX-License-Identifier: GPL-3.0-or-later
# source: derived (closed forms) evaluated with mpmath at 40 digits; N62's shown values beside them
import mpmath as m
m.mp.dps = 40
def r12(v):
    return m.nstr(v, 12)
rows = [
    ("cos(30x) 0..1", m.sin(30)/30, "-0.0329343874702"),
    ("exp(x)cos(100x) 0..1", (m.e*(m.cos(100)+100*m.sin(100))-1)/10001, "-0.0136286797674"),
    ("cos(x) 0..30", m.sin(30), "-0.988031624093"),
    ("sin(x) 0..20", 1-m.cos(20), "0.591917938187"),
    ("sin(x) -10..10.5", m.cos(-10)-m.cos(m.mpf("10.5")), "-0.36353460108"),
    ("cos(x) 0..10", m.sin(10), "-0.544021110889"),
    ("sin(3x) 0..10", (1-m.cos(30))/3, "0.281916183371"),
    ("sin^2 0..30", 15 - m.sin(60)/4, "15.0762026553"),
    ("x sin x 0..20", m.sin(20)-20*m.cos(20), "-7.24869598554"),
    ("e^(-x/10) sin x 0..30", m.quad(lambda x: m.exp(-x/10)*m.sin(x), m.linspace(0, 30, 60)), "0.987365734971"),
    ("cos(10x) 0..1", m.sin(10)/10, "-0.0544021110889"),
    ("cos(20x) 0..1", m.sin(20)/20, "0.0456472625364"),
    ("sin(100 pi x) 0..0.013", (1-m.cos(100*m.pi*m.mpf("0.013")))/(100*m.pi), "0.00505407742942"),
]
for name, v, shown in rows:
    print(f"{name:26s} oracle {r12(v):>20s}  N62 {shown:>20s}  {'OK' if r12(v) == r12(m.mpf(shown)) else 'WRONG'}  rel {m.nstr(abs(m.mpf(shown)-v)/abs(v), 3)}")

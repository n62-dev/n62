# SPDX-License-Identifier: GPL-3.0-or-later
# source: oracle (mpmath, 40 digits): roots that the Solve app and the Function app's Root/Extremum refuse
import mpmath as m
m.mp.dps = 40
F = m.findroot
chi2_cdf = lambda k, x: m.gammainc(m.mpf(k)/2, 0, x/2, regularized=True)
t_cdf = lambda n, x: 1 - m.betainc(m.mpf(n)/2, m.mpf(1)/2, 0, n/(n + x*x), regularized=True)/2
f_cdf = lambda d1, d2, x: m.betainc(m.mpf(d1)/2, m.mpf(d2)/2, 0, d1*x/(d1*x + d2), regularized=True)
rows = [
    ("Gamma(x)=100 (guess 5)", F(lambda x: m.gamma(x) - 100, 5.9)),
    ("factorial(x)=100 (guess 4)", F(lambda x: m.gamma(x + 1) - 100, 4.9)),
    ("Gamma(x) minimum (guess 1.5)", F(lambda x: m.digamma(x), 1.46)),
    ("Psi(x)=1 (guess 3)", F(lambda x: m.digamma(x) - 1, 3.2)),
    ("Zeta(x)=2 (guess 1.5)", F(lambda x: m.zeta(x) - 2, 1.73)),
    ("besselJ(x,0)=0 (guess 2)", F(lambda x: m.besselj(0, x), 2.4)),
    ("besselY(x,0)=0 (guess 1)", F(lambda x: m.bessely(0, x), 0.9)),
    ("besselJ(x,0) extremum (guess 3)", F(lambda x: m.besselj(1, x), 3.8)),
    ("Beta(x,2)=0.1 (guess 3)", F(lambda x: m.beta(x, 2) - m.mpf("0.1"), 2.7)),
    ("chisquare_cdf(3,x)=0.95 (guess 5)", F(lambda x: chi2_cdf(3, x) - m.mpf("0.95"), 7.8)),
    ("student_cdf(5,x)=0.975 (guess 2)", F(lambda x: t_cdf(5, x) - m.mpf("0.975"), 2.57)),
    ("fisher_cdf(3,10,x)=0.95 (guess 3)", F(lambda x: f_cdf(3, 10, x) - m.mpf("0.95"), 3.7)),
    ("gammad_cdf(2,1,x)=0.5 (guess 1)", F(lambda x: m.gammainc(2, 0, x, regularized=True) - m.mpf("0.5"), 1.68)),
    ("betad_cdf(2,3,x)=0.5 (guess 0.3)", F(lambda x: m.betainc(2, 3, 0, x, regularized=True) - m.mpf("0.5"), 0.39)),
]
for name, v in rows:
    print(f"{name:36s} {m.nstr(v, 15)}")

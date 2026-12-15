# SPDX-License-Identifier: GPL-3.0-or-later
"""sandra's S57 checker (2026-12-03): reads the PROBE lines of hunt-maths-marks.spec.ts (a file, or stdin) and checks each
row against the oracle's value (tests/golden/oracle.py's F and mpmath at 60 digits): "=" only when the shown text is the
exact value, "≈" only when it is not, and the text correctly rounded (within half a unit of its last digit).
  tests/golden/.venv/bin/python tools/probes/hunt-maths-marks.py out.txt
"""
import re
import sys
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tests/golden"))
from oracle import F, namespace  # noqa: E402
from mpmath import mp  # noqa: E402

ORACLE = ["F(1,3)", "F(2,3)", "F('0.1')+F('0.2')", "sqrt(2)", "pi", "e", "2**10", "sqrt(2)", "F(1,10**5)", "F(1500)",
          "F(1,2)", "cos(1)", "ln(2)", "3", "F(7,8)", "F(100,7)", "123456789*987654321", "F(3,10)", "F(1,7)", "F(22,7)",
          "F('9.81')*F('2.5')", "4", "factorial(20)", "2**64", "F(1,1024)", "F(1,10)", "1", "10", "3", "1",
          "F('0.000123456789012345')", "F('6.02214076e23')/1000", "F(4,3)*pi*8",
          "exp(pi*sqrt(163))", "sin(10**22)", "1", "exp(10**15*mp.log1p(mpf(10)**-15))", "0", "0", "1-cos(mpf(10)**-8)", "F(11,10)**100"]


def shown_value(text):
    """(exact Fraction of the text, half a unit of its last digit) or None."""
    m = re.fullmatch(r"(-?\d+)/(\d+)", text)
    if m:
        return Fraction(int(m[1]), int(m[2])), Fraction(0)
    m = re.fullmatch(r"(-?)(\d+)(?:\.(\d+))?(?:E(-?\d+))?", text)
    if not m:
        return None
    frac = m[3] or ""
    exp = int(m[4] or 0)
    v = Fraction(int(m[2] + frac), 10 ** len(frac)) * Fraction(10) ** exp
    return (-v if m[1] else v), Fraction(1, 2) * Fraction(10) ** (exp - len(frac))


def main():
    mp.dps = 60
    ns = namespace()
    src = open(sys.argv[1]) if len(sys.argv) > 1 else sys.stdin
    bad = n = 0
    for line in src:
        if "PROBE |" not in line:
            continue
        parts = [p.strip() for p in line.split("PROBE |", 1)[1].split("|")]
        fmt, i, latex, status, text, mark = parts[:6]
        want = eval(ORACLE[int(i)], ns)
        sv = shown_value(text)
        if sv is None:
            print(f"SKIP {fmt} {i} {latex}: {status} {text} {mark}")
            continue
        n += 1
        v, half = sv
        exact = (Fraction(want) == v) if isinstance(want, (int, Fraction)) else False
        err = abs(mp.mpf(v.numerator) / v.denominator - (mp.mpf(want.numerator) / want.denominator if isinstance(want, Fraction) else want))
        rounded_ok = exact or err <= mp.mpf(half.numerator) / half.denominator * (1 + mp.mpf(10) ** -40)
        m = mark[:1]
        if m == "⚠":
            print(f"WARN {fmt} {i} {latex}: shown {text} mark {mark}; oracle {mp.nstr(want if not isinstance(want, Fraction) else mp.mpf(want.numerator) / want.denominator, 20)}")
            continue
        ok = rounded_ok and ((m == "=") == exact) and m in "=≈"
        if not ok:
            bad += 1
            print(f"BAD  {fmt} {i} {latex}: shown {text} mark {mark}; exact {exact}, rounded ok {rounded_ok}")
    print(f"{n} rows checked, {bad} bad")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

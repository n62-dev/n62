# SPDX-License-Identifier: GPL-3.0-or-later
"""Golden cases: expected values computed independently of Giac, format checks, and the G2 checklist.

Every case file here is YAML with one flow mapping per case line (D8). A case with an `oracle:`
expression is evaluated here: exact `Fraction` arithmetic where it stays rational, otherwise mpmath
at 30 digits (cross-checked at 60), rounded to 12 significant digits half away from zero and printed
in the canonical text of app/src/engine/format.ts (STD).

  python3 -m venv tests/golden/.venv && tests/golden/.venv/bin/pip install mpmath==1.3.0 pyyaml==6.0.2
  tests/golden/.venv/bin/python tests/golden/oracle.py            # check every file, exit 1 on a problem
  tests/golden/.venv/bin/python tests/golden/oracle.py --write    # fill/refresh expect for source: oracle
  tests/golden/.venv/bin/python tests/golden/oracle.py --g2       # also regenerate tests/golden/G2-CHECKLIST.md
  tests/golden/.venv/bin/python tests/golden/oracle.py --g2 --check # exit 1 with the item numbers when G2-CHECKLIST.md was edited by hand (G79)
  tests/golden/.venv/bin/python tests/golden/oracle.py --counts   # also write tests/golden/oracle-counts.json (G202; by hand at the release only)
  tests/golden/.venv/bin/python tests/golden/oracle.py home.yaml  # one file
  tests/golden/.venv/bin/python tests/golden/oracle.py --digits 30 # default digits for cases without settings.digits (12)

A case may set `settings: { digits: N }` (precision.yaml): its oracle value is then rounded and printed to N
significant digits, evaluated at N+20 and N+50 digits for the stability check. In home.yaml and precision.yaml
every case whose `expect` is a number also carries `mark:` (docs/04 section 2.4): "=" when the shown text equals the
oracle value exactly, "≈" when it is rounded; "⚠" is never derived, it is written by hand for functions whose result
the engine cannot confirm (the case then needs a `note`); so is a "≈" where the oracle says "=" for an exact value Giac returns
as a double (needs a `note`, and an input that is a top-level call of round( or trunc(), or of asin( or acos( that Giac leaves
unevaluated (G121), or of approx( or evalf( (G223f1). "⚠ n" (n confirmed digits) is a "⚠" with a count. When no value can be derived (no `oracle:` expression, or
`expect` is no number) a hand-written "=" or "≈" needs a `note` too, as "⚠" does. A case with a mark but no `expect` is mark-only.

--counts (G202, the whole tree only) writes `oracle-counts.json`, `{ "exact": n, "mpmath": n }` with sorted keys: how many `source: oracle`
rows have an oracle value that is an int or a Fraction (exact; a list: every element) and how many have a float (mpmath; one float element
in a list makes the row mpmath). It is refreshed by hand at the release; plain runs never read it, so its age is no PROBLEM.

An exception from a case's oracle expression is one PROBLEM for that case; the run goes on with the next. corpus.yaml (G55, inputs
with no ids and no expected values) and g2.yaml are not case files here. The gate's `oraclecheck` stage runs this check (G200).

Sources: `oracle` (expect written here), `derived` (by hand; an oracle expression must agree),
`device` / `virtual-calc` (seen on the reference calculator; an oracle expression must agree),
`reference` (a published value, its citation in `note`; an oracle expression must agree),
`assumed` (depends on an open G2 item, `g2:` required; a differing oracle is only noted).
"""
import functools
import json
import math
import re
import sys
from decimal import MAX_EMAX, MIN_EMIN, ROUND_HALF_UP, Decimal, localcontext
from fractions import Fraction
from pathlib import Path

import mpmath
import yaml
from mpmath import mp

HERE = Path(__file__).resolve().parent
CHECKLIST = HERE.parent.parent / "tests/golden/G2-CHECKLIST.md"
DIGITS = 12  # default significant digits; --digits N changes it, settings.digits overrides it per case
MARK_FILES = {"home.yaml", "precision.yaml", "units.yaml"}
MARKS = {"=", "≈", "⚠"}
WARN_COUNT = re.compile(r"⚠\d+")  # "⚠ n": a result shown with n confirmed digits; a mark like "⚠" for this file (written by hand, needs a note)
NOT_CASES = {"g2.yaml", "corpus.yaml"}  # corpus.yaml (G55) is inputs with no ids and no expected values: nothing to check
SOURCES = {"oracle", "derived", "device", "virtual-calc", "reference", "assumed"}
KEYS = ["id", "kind", "input", "define", "to", "tap", "target", "letters", "slotted", "lone", "latex", "eq", "var", "guess", "knowns", "eqs", "targets", "poly", "f", "g", "x0", "lo", "hi", "a", "b", "xs", "settings", "budgetMs", "bare", "oracle",
        "options", "formula", "slots", "before", "beforeCas", "beforeHome", "afterAns", "relaunch", "own", "uses", "latexHas", "latexNo", "steps", "rpn", "consts", "code", "file", "home", "expect", "error", "chips",
        "deg", "mark", "numeric_kept", "exact", "expression", "expression_oracle", "dim", "unit", "dimtext", "si", "si_oracle", "unc", "unc_oracle", "uncDigits", "shown", "unc_why", "unc_terms", "notice", "message", "verdict", "source", "g2",
        "status", "patch", "group", "cat", "note"]
CASE_LINE = re.compile(r"^\s*- (\{.*\})\s*$")


def F(a, b=1):
    """Exact rational: F('0.1') == 1/10, F(1, 3) == 1/3."""
    return Fraction(a) / Fraction(b)


def M(x):
    """To mpmath (complex stays complex)."""
    if isinstance(x, Fraction):
        return mp.mpf(x.numerator) / x.denominator
    return x


def _wrap(name):
    f = getattr(mpmath, name)
    return lambda *a: f(*[M(x) for x in a])


def namespace(digits=None):
    ns = {"F": F, "M": M, "factorial": math.factorial, "mp": mp, "mpf": mp.mpf, "mpc": mp.mpc, "I": mp.mpc(0, 1)}
    for n in ["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh",
              "atanh", "exp", "ln", "log10", "sqrt", "cbrt", "gamma", "erf", "power", "nsum", "quad",
              "fabs", "fsum", "findroot", "lambertw", "polyroots", "erfc", "besselj", "airyai",
              "floor", "ceil", "sign", "nint", "conj"]:  # conj: G850
        ns[n] = _wrap(n)
    deg = lambda x: M(x) * mp.pi / 180
    ns.update(sind=lambda x: mp.sin(deg(x)), cosd=lambda x: mp.cos(deg(x)), tand=lambda x: mp.tan(deg(x)),
              asind=lambda x: mp.asin(M(x)) * 180 / mp.pi, acosd=lambda x: mp.acos(M(x)) * 180 / mp.pi,
              atand=lambda x: mp.atan(M(x)) * 180 / mp.pi)
    ns["pi"], ns["e"], ns["inf"] = +mp.pi, +mp.e, mp.inf
    ns["diff"] = mpmath.diff
    ns["sortroots"] = sortroots
    ns["D200"] = at200
    ns["D1000"] = lambda f: at200(f, 1000)  # G556: σ of (1+G^20)^(G^-20) cancels 2·204 digits in its derivative
    ns.update(WORD_OPS)  # G229
    ns.update(binomial_icdf=binomial_icdf, poisson_icdf=poisson_icdf)  # G834
    ns["S"] = lambda label: Label(label)
    ns["Braces"] = lambda *xs: Label("{" + ",".join(display(x, digits) for x in xs) + "}")  # G169: a `{ }` list as the app shows it (the case's digits, G322)
    ns["Bracket"] = lambda *xs: Label("[" + ",".join(display(x, digits) for x in xs) + "]")  # G172: a `[ ]` list or matrix row as the app shows it
    ns["Beside"] = lambda name, x: Label(name + ("" if display(x, digits).startswith("-") else "+") + display(x, digits).replace("E", "e"))  # G325f2: name+x, Giac's text of a free name plus a number (its floats print a lowercase e)
    return ns


def at200(f, digits=200):
    """f() evaluated at 200 digits (G38: sin(10**50) needs its argument exactly, and a floor of it the value to well
    past the integer), or at `digits`. Constants inside f must be mp.pi, mp.e: the namespace's pi is fixed at the outer precision."""
    with mp.workdps(digits):
        v = f()
        return v if isinstance(v, (int, Fraction)) else +v


def _pattern(x, w, s):
    """G229: the w-bit pattern of x, an int that fits the word as read (signed s=1: two's complement)."""
    lo, hi = (-(1 << (w - 1)), 1 << (w - 1)) if s else (0, 1 << w)
    if type(x) is not int or not lo <= x < hi or w not in (8, 16, 32, 64) or s not in (0, 1):
        raise ValueError(f"{x} is not a {w}-bit {'signed' if s else 'unsigned'} word")
    return x & ((1 << w) - 1)


def _word(u, w, s):
    """G229: a w-bit pattern read back as unsigned, or signed (the top bit counts -2^(w-1))."""
    return u - (1 << w) if s and u >> (w - 1) else u


def _count(n):
    if type(n) is not int or n < 0:
        raise ValueError(f"count {n}")
    return n


def _shr(x, n, w, s):
    """G229: signed, the arithmetic shift of the value (Python's >>); unsigned, the logical shift of the pattern."""
    u = _pattern(x, w, s)
    return _word(((x if s else u) >> n) & ((1 << w) - 1), w, s)


# G229 (app/src/engine/wordOps.ts): word operations in Python's unbounded ints with masks, word size w, signed s; the
# defaults of the two-argument forms are 64 bits, unsigned. Python's >> on a negative int is the arithmetic shift.
WORD_OPS = {
    "shl": lambda x, n, w=64, s=0: _word((_pattern(x, w, s) << _count(n)) & ((1 << w) - 1), w, s),
    "shr": lambda x, n, w=64, s=0: _shr(x, _count(n), w, s),
    "rotl": lambda x, n, w=64, s=0: _word(((_pattern(x, w, s) << (_count(n) % w)) | (_pattern(x, w, s) >> (w - n % w))) & ((1 << w) - 1), w, s),
    "rotr": lambda x, n, w=64, s=0: _word(((_pattern(x, w, s) >> (_count(n) % w)) | (_pattern(x, w, s) << (w - n % w))) & ((1 << w) - 1), w, s),
    "bnot": lambda x, w=64, s=0: _word(~_pattern(x, w, s) & ((1 << w) - 1), w, s),
}


def binomial_icdf(n, p, t):
    """G834: the least k with P(K <= k) >= t for K ~ B(n, p), by the cumulative sum from k = 0 in integers (n an int, p
    exact with 0 < p < 1; p = a/b, W_k = C(n,k)*a^k*(b-a)^(n-k), P(K <= k) = (W_0+...+W_k)/b^n). An exact t is compared
    exactly; an mpmath t (exp(-50)) with the sum at the oracle's precision, and k comes back as an mpf (--counts: mpmath)."""
    p = Fraction(p)
    a, b = p.numerator, p.denominator
    exact = not isinstance(t, mp.mpf)
    if exact:
        t = Fraction(t)
    w, s, bn = (b - a) ** n, 0, b ** n
    for k in range(n + 1):
        s += w
        if (s * t.denominator >= t.numerator * bn) if exact else (mp.mpf(s) / mp.mpf(bn) >= t):
            return k if exact else mp.mpf(k)
        w = w * (n - k) * a // ((k + 1) * (b - a))
    raise ValueError(f"binomial_icdf: t {t} above 1")


def poisson_icdf(lam, t):
    """G834: the least k with P(K <= k) >= t for K ~ Poisson(lam), by the cumulative sum from k = 0 in mpmath at the
    oracle's precision (e^-lam is no rational; the two precisions of the stability check must agree, and no t in (0, 1)
    ties with a cdf value, e^lam being irrational). k comes back as an mpf, so --counts counts the row as mpmath, not exact."""
    lam, t = M(Fraction(lam)), M(Fraction(t))
    s, pmf, k = mp.mpf(0), mp.exp(-lam), 0
    while s + pmf < t:
        s += pmf
        k += 1
        pmf = pmf * lam / k
    return mp.mpf(k)


class Label(str):
    """A non-numeric entry in an expected list (e.g. the extremum kind "min"), passed through as is."""


def sortroots(roots):
    """Our order for polynomial roots (app/src/engine/solve.ts): reals ascending, then complex by real
    part, then imaginary part. A root counts as real when its imaginary part is below 1e-(dps-5)·|z|."""
    tol = mp.mpf(10) ** (-(mp.dps - 5))
    reals, cplx = [], []
    for z in roots:
        z = mp.mpmathify(z)
        if isinstance(z, mp.mpc) and abs(z.imag) > tol * abs(z):
            cplx.append(z)
        else:
            reals.append(mp.mpf(z.real) if isinstance(z, mp.mpc) else z)
    eq = mp.mpf(10) ** -20  # real parts this close count as equal (conjugate pairs), as in solve.ts

    def cmp(a, b):
        if abs(a.real - b.real) <= eq * max(1, abs(a), abs(b)):
            return -1 if a.imag < b.imag else (1 if a.imag > b.imag else 0)
        return -1 if a.real < b.real else 1

    return sorted(reals) + sorted(cplx, key=functools.cmp_to_key(cmp))


def round_decimal(d: Decimal, digits: int) -> Decimal:
    if d == 0:
        return Decimal(0)
    with localcontext() as c:
        c.prec = digits
        c.Emax, c.Emin = MAX_EMAX, MIN_EMIN  # G58: exp(1.5e8) is about 1E65144172, past Decimal's default range
        c.rounding = ROUND_HALF_UP  # half away from zero for Decimal
        return +d


def fmt_real(d: Decimal, digits: int) -> str:
    """Mirror of STD in app/src/engine/format.ts at `digits` significant digits."""
    if d == 0:
        return "0"
    sign, dd, exp = d.as_tuple()
    ds = "".join(map(str, dd)).rstrip("0") or "0"
    e10 = len(dd) + exp - 1  # exponent of the first digit
    s = "-" if sign else ""
    if -4 <= e10 < digits:
        if e10 < 0:
            return f"{s}0.{'0' * (-e10 - 1)}{ds}"
        if len(ds) <= e10 + 1:
            return s + ds + "0" * (e10 + 1 - len(ds))
        return f"{s}{ds[:e10 + 1]}.{ds[e10 + 1:]}"
    return f"{s}{ds[0]}{'.' + ds[1:] if len(ds) > 1 else ''}E{e10}"


def to_decimal(x) -> Decimal:
    return Decimal(mp.nstr(x, mp.dps, strip_zeros=False)) if x != 0 else Decimal(0)


def exact_fraction_round(x: Fraction, digits: int) -> Decimal:
    """Exact rounding of a rational (no double rounding)."""
    if x == 0:
        return Decimal(0)
    neg, a = x < 0, abs(x)
    e = len(str(a.numerator)) - len(str(a.denominator))
    if a < Fraction(10) ** e:
        e -= 1
    scaled = a * Fraction(10) ** (digits - 1 - e)
    m = scaled.numerator // scaled.denominator
    if 2 * (scaled - m) >= 1:
        m += 1
    # m has `digits` digits, or digits+1 after a carry (10^digits); the value is m * 10^(e-digits+1) either way.
    return Decimal((1 if neg else 0, tuple(int(c) for c in str(m)), e - digits + 1))


def display(x, digits=None):
    """STD text at `digits` (default 12); lists (systems, polynomial roots, table rows) element by element."""
    if digits is None:
        digits = DIGITS
    if isinstance(x, Label):
        return str(x)
    if isinstance(x, mp.matrix):
        return [display(x[i], digits) for i in range(x.rows)] if x.cols == 1 else [display(r, digits) for r in x.tolist()]
    if isinstance(x, (list, tuple)):
        return [display(v, digits) for v in x]
    if isinstance(x, int):
        x = Fraction(x)
    if isinstance(x, Fraction):
        return fmt_real(exact_fraction_round(x, digits), digits)
    x = mp.mpmathify(x)
    if isinstance(x, mp.mpc):
        re_, im_ = (fmt_real(round_decimal(to_decimal(x.real), digits), digits),
                    fmt_real(round_decimal(to_decimal(x.imag), digits), digits))
        if im_ == "0":
            return re_
        ims = im_.lstrip("-")
        imt = "i" if ims == "1" else f"{ims}*i"  # a unit imaginary part prints as i, not 1*i (format pass, 2026-10-11)
        if re_ == "0":
            return f"{'-' if im_.startswith('-') else ''}{imt}"
        return f"{re_}{'-' if im_.startswith('-') else '+'}{imt}"
    return fmt_real(round_decimal(to_decimal(x), digits), digits)


def raw(expr: str, dps: int, digits=None):
    mp.dps = dps
    return eval(expr, namespace(digits))  # expressions come from our own case files


def evaluate(expr: str, dps: int, digits=None):
    mp.dps = dps
    return display(eval(expr, namespace(digits)), digits)  # expressions come from our own case files


def case_digits(case: dict) -> int:
    """The digits the result is shown with: settings.shown (CAS evalf(x,n) shows n digits, decisions M4-6), else the
    digits setting."""
    s = case.get("settings") or {}
    return int(s.get("shown", s.get("digits", DIGITS)))


def stability_dps(digits: int):
    """Two working precisions whose rounded results must agree: 30 and 60 at 12 digits, digits+20 and +50 above."""
    return (30, 60) if digits <= 10 else (digits + 20, digits + 50)


NUM = r"\d+(?:\.\d+)?(?:E[+-]?\d+)?"
# A real part, optionally followed by a signed imaginary part; or an imaginary part alone (`32*i` is 32i, not 3+2i).
SHOWN = re.compile(rf"^(?:(?P<re>-?{NUM})(?:(?P<sign>[+-])(?P<imn>{NUM}\*)?i)?|(?P<ineg>-)?(?P<imo>{NUM}\*)?i)$")


def parse_shown(text, num=lambda t: Fraction(Decimal(t))):
    """The exact (re, im) a shown number stands for, or None when the text is not a number (lists, symbols, errors).
    `num` reads one number: an exact Fraction by default; mp.mpf for an inexact oracle value (G58: a Fraction of
    1.9E65144172 has 65 million digits)."""
    if not isinstance(text, str) or text == "":
        return None
    m = SHOWN.match(text)
    if not m:
        return None
    zero, one = num("0"), num("1")
    if m["re"] is not None:
        re_ = num(m["re"])
        if not m["sign"]:
            return re_, zero
        mag = num(m["imn"][:-1]) if m["imn"] else one
        return re_, -mag if m["sign"] == "-" else mag
    mag = num(m["imo"][:-1]) if m["imo"] else one
    return zero, -mag if m["ineg"] else mag


def equals_shown(value, shown) -> bool:
    """True when the oracle value (exact Fraction, or an mpmath number at high precision) is exactly the shown number."""
    re_, im_ = shown
    if isinstance(value, int):
        value = Fraction(value)
    if isinstance(value, Fraction):
        return value == re_ and im_ == 0
    v = mp.mpmathify(value)
    parts = [(v.real, re_), (v.imag if isinstance(v, mp.mpc) else mp.mpf(0), im_)]
    # Relative to the size of the whole number, so exp(-1000) is not "equal" to a short text just because both are tiny.
    scale = max(abs(v), abs(mp.mpc(M(re_), M(im_))))
    tol = mp.mpf(10) ** (-(mp.dps - 10)) * scale
    return all(abs(a - M(b)) <= tol for a, b in parts)


EXACT_NUMBER = re.compile(r"(?<![A-Za-z_0-9.])(\d+)(?![\d.])")


def check_exact(case: dict, key: str = "exact", oracle_key: str = "oracle") -> list:
    """units.yaml: Giac's exact text of the value (`exact`, or the SI value `si` against `si_oracle`) must equal the
    oracle's value: rationals exactly, anything else (pi, sqrt) to 50 digits, the text read with the oracle's names."""
    if key not in case or oracle_key not in case:
        return []
    mp.dps = 70
    want = eval(case[oracle_key], namespace())  # expressions come from our own case files
    text = case[key]
    if re.fullmatch(r"-?\d+(/\d+)?", text):
        got = Fraction(text)
    else:
        # G557: Giac's exact text writes the imaginary unit as i (a complex value in the unit view)
        got = eval(EXACT_NUMBER.sub(r"mpf(\1)", text.replace("^", "**")), {**namespace(), "i": mp.mpc(0, 1)})
    if isinstance(want, int):
        want = Fraction(want)
    if isinstance(got, int):
        got = Fraction(got)
    if isinstance(want, Fraction) and isinstance(got, Fraction):
        return [] if want == got else [f"{key} {text!r} but the oracle gives {want}"]
    w, g = mp.mpmathify(M(want)), mp.mpmathify(M(got))
    return [] if abs(w - g) <= mp.mpf(10) ** -50 * max(1, abs(w)) else [f"{key} {text!r} is {mp.nstr(g, 20)}, the oracle {mp.nstr(w, 20)}"]


# G387: the names a formula's text may call; every other name is a free letter (a sympy Symbol of its own: S, N, E, I too).
SYMPY_CALLS = ("sin", "cos", "tan", "asin", "acos", "atan", "exp", "ln", "log10", "sqrt")


def sympy_of(text: str):
    """G387: Giac's text of a formula (or an oracle expression in the same syntax, ** allowed) as a sympy expression."""
    import sympy  # pinned in the venv (README); only the formula rows need it
    calls = {"sin": sympy.sin, "cos": sympy.cos, "tan": sympy.tan, "asin": sympy.asin, "acos": sympy.acos, "atan": sympy.atan,
             "exp": sympy.exp, "ln": sympy.log, "log10": lambda x: sympy.log(x, 10), "sqrt": sympy.sqrt}
    local = {"pi": sympy.pi}
    for n in set(re.findall(r"[A-Za-z_][A-Za-z_0-9]*", text)):
        if n not in local:
            local[n] = calls[n] if n in SYMPY_CALLS else sympy.Symbol(n)
    return sympy.parse_expr(text.replace("^", "**"), local_dict=local, global_dict={"Integer": sympy.Integer, "Rational": sympy.Rational, "Float": sympy.Float, "Symbol": sympy.Symbol})


def check_expression(case: dict) -> list:
    """units.yaml, G387: a formula result's `expression` (Giac's text) is the oracle's `expression_oracle`, proved by an
    identity (their difference simplifies to 0 in sympy), never by the text alone."""
    if "expression" not in case:
        return []
    if "expression_oracle" not in case:
        return ["expression without expression_oracle"]
    import sympy
    diff = sympy.simplify(sympy_of(case["expression"]) - sympy_of(case["expression_oracle"]))
    return [] if diff == 0 else [f"expression {case['expression']!r} differs from the oracle by {diff}"]


def two_digits(x, place=None):
    """G18 (docs/04 2.6): x to 2 significant digits as text, a trailing zero kept ("1.2", "0.10"); or x rounded to the
    decimal place `place` (an exponent of ten). Returns (text, place)."""
    d = to_decimal(mp.mpmathify(M(x)))
    if place is None:
        place = d.adjusted() - 1
        if round_decimal(d, 2).adjusted() > d.adjusted():
            place += 1
    q = d.quantize(Decimal(1).scaleb(place), rounding=ROUND_HALF_UP)
    if not -4 <= q.adjusted() < 12:
        return f"{q:E}".replace("E+", "E"), place
    return f"{q:f}", place


# G41: the why-lines of a σ shown with ⚠ (app/src/i18n/enUnits.ts units.why.*).
UNC_WHY = ("first order does not hold here", "the interval reaches a singular point", "the interval reaches a jump")


def check_unc(case: dict) -> list:
    """units.yaml, G18: `unc` (σ at 2 digits) against `unc_oracle`, the first-order σ computed here at 70 digits; `shown`
    ("39.5 ± 1.2") is the oracle value rounded to σ's last digit, then σ. A case without a σ says `unc: "none"`."""
    if "unc_oracle" not in case:
        return [] if case.get("unc", "none") == "none" and "shown" not in case and "unc_why" not in case else ["unc without unc_oracle"]
    if case.get("unc_why", UNC_WHY[0]) not in UNC_WHY:
        return [f"unc_why {case['unc_why']!r} not one of {UNC_WHY}"]
    mp.dps = 70
    sigma = eval(case["unc_oracle"], namespace())  # expressions come from our own case files
    if M(sigma) == 0:  # a σ of 0 (G18f1): "0", and the value as Home shows it (`expect`) is left as it is
        out = [] if case.get("unc") == "0" else [f"unc {case.get('unc')!r} but the oracle gives '0'"]
        if "shown" in case and case["shown"] != f"{case.get('expect')} ± 0":
            out.append(f"shown {case['shown']!r} but the oracle gives {case.get('expect')} ± 0")
        return out
    text, place = two_digits(sigma)
    out = [] if case.get("unc") == text else [f"unc {case.get('unc')!r} but the oracle gives {text!r}"]
    if "shown" in case:
        value, _ = two_digits(eval(case["oracle"], namespace()), place)
        want = f"{value} ± {text}"
        if case["shown"] != want:
            out.append(f"shown {case['shown']!r} but the oracle gives {want!r}")
    return out


def check_unc_digits(case: dict) -> list:
    """home.yaml, G355: `uncDigits`, the significant digits shown before σ's first digit (app constUnc.ts uncDigitsOf):
    the oracle value's exponent once rounded to the case's digits, minus σ's exponent (both from the oracle)."""
    if "uncDigits" not in case:
        return []
    if "oracle" not in case or "unc_oracle" not in case:
        return ["uncDigits without oracle and unc_oracle"]
    mp.dps = 70
    value = round_decimal(to_decimal(mp.mpmathify(M(eval(case["oracle"], namespace())))), case_digits(case))
    sigma = to_decimal(mp.mpmathify(M(eval(case["unc_oracle"], namespace()))))
    want = max(0, value.adjusted() - sigma.adjusted())
    return [] if case["uncDigits"] == want else [f"uncDigits {case['uncDigits']!r} but the oracle gives {want}"]


def derived_mark(case: dict):
    """"=" when the oracle value is exactly the shown text, else "≈" (docs/04 section 2.4); None for non-numbers."""
    if "oracle" not in case or parse_shown(case.get("expect"), lambda t: 0) is None:
        return None
    lo, hi = stability_dps(case_digits(case))
    value = raw(case["oracle"], hi)
    # An inexact value is compared with the text read at hi digits, an exact one with its exact Fraction.
    shown = parse_shown(case.get("expect"), mp.mpf if not isinstance(value, (int, Fraction)) else lambda t: Fraction(Decimal(t)))
    return "=" if equals_shown(value, shown) else "≈"


def emit_value(v) -> str:
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{k}: {emit_value(x)}" for k, x in v.items()) + " }"
    if isinstance(v, int) and not isinstance(v, bool):
        return str(v)
    return json.dumps(v, ensure_ascii=False)


def emit(case: dict) -> str:
    unknown = [k for k in case if k not in KEYS]
    if unknown:
        raise ValueError(f"{case.get('id')}: unknown keys {unknown}")
    return "  - { " + ", ".join(f"{k}: {emit_value(case[k])}" for k in KEYS if k in case) + " }"


def is_warn(mark) -> bool:
    return mark == "⚠" or (isinstance(mark, str) and WARN_COUNT.fullmatch(mark) is not None)


def golden_files():
    """Every case file the checks cover."""
    return sorted(p for p in HERE.glob("*.yaml") if p.name not in NOT_CASES)


def case_files(args):
    named = [a for a in args if not a.startswith("--")]
    if named:
        return [p if p.is_absolute() else (HERE / p if (HERE / p).exists() else Path(p).resolve()) for p in map(Path, named)]
    return golden_files()


def load_cases(path: Path):
    return [yaml.safe_load(m.group(1)) for m in map(CASE_LINE.match, path.read_text().splitlines()) if m]


def check_mark(case: dict, write: bool) -> list:
    """The `mark:` field (docs/04 section 2.4). Numbers get "=" or "≈" from the oracle; "⚠" is written by hand."""
    mark = case.get("mark")
    if mark is not None and mark not in MARKS and not is_warn(mark):
        return [f"mark {mark!r} not one of {sorted(MARKS)}"]
    if case.get("unc", "none") != "none":
        return [] if mark == "≈" else [f"a result with a σ is always ≈, not {mark!r}"]
    if is_warn(mark):
        return [] if case.get("note") else ["mark ⚠ needs a note (why the result cannot be confirmed)"]
    if "expression" in case:  # G387: a formula has no digits: = when exact, ≈ with a note saying why not
        return [] if mark == "=" or (mark == "≈" and case.get("note")) else [f"a formula's mark is = or ≈ with a note, not {mark!r}"]
    if "expect" not in case:
        return [] if mark is None or is_warn(mark) else ["mark without expect needs ⚠ (a mark-only case has no value to derive from)"]
    want = derived_mark(case)
    if want is None:
        # No value to derive from (no oracle expression, or expect is no number). A true or false that rests on a float (an == test,
        # R18f1) is "≈"; a value with no oracle expression is "=" or "≈" as its source says (the gate checks it against the engine):
        # a mark written by hand needs a note, the rule "⚠" has.
        if not mark or (mark in ("=", "≈") and case.get("note")):
            return []
        return [f"mark {mark!r} with no oracle value to derive it from needs a note (why it is = or ≈)"]
    if mark == want:
        return []
    # An exact value that Giac returns as a double (round, trunc) is shown ≈ although the oracle says = (docs/04 2.4
    # rule 3: = needs the engine to report an exact rational): a hand-written ≈ with a note, and only when the input is
    # a top-level call of round or trunc. G121: the same for asin and acos, which Giac leaves unevaluated at a complex
    # sin or cos (patch 0013), so Home shows their numeric value: asin(sin(2*i)) is exactly 2*i, shown ≈. G223f1: the
    # same for a top-level approx or evalf, a float by request (approx(bnot(5,8,0)) is exactly 250, shown ≈).
    if mark == "≈" and want == "=" and case.get("note") and re.match(r" *(round|trunc|asin|acos|approx|evalf)\(", str(case.get("input", ""))):
        return []
    # G923: Home keeps the numeric value, shown ≈, where Giac's exact form disagrees with its digits, though the right value
    # is exact (-1, i): only a row that says so with `numeric_kept`.
    if mark == "≈" and want == "=" and case.get("note") and case.get("numeric_kept"):
        return []
    if write:
        case["mark"] = want
        return []
    return [f"mark {mark!r} but the oracle says {want!r}" if mark else f"numeric case without mark (oracle says {want!r})"]


def is_exact_value(v) -> bool:
    """G202: an oracle value is exact when it is an int or a Fraction, a list element by element; anything else (an mpmath number, a Label such as "true" from a comparison of mpmath values) is mpmath."""
    if isinstance(v, (list, tuple)):
        return all(is_exact_value(x) for x in v)
    return isinstance(v, (int, Fraction))


def check_file(path: Path, write: bool, g2_items: set, counts=None):
    """The number of problems in `path`, and with `write` the file's new text (None when nothing changed).
    `counts` (G202), a dict, gets one more under "exact" or "mpmath" for each `source: oracle` row evaluated."""
    lines = path.read_text().splitlines()
    bad = 0
    seen = set()
    out = []
    for line in lines:
        m = CASE_LINE.match(line)
        if not m:
            out.append(line)
            continue
        case = yaml.safe_load(m.group(1))
        before = json.dumps(case, sort_keys=True, ensure_ascii=False)
        cid = case.get("id")
        problems = []
        key = (cid, case.get("check"))  # G168: a known file's id may stand once per check it fails (num, cas, plot)
        if key in seen:
            problems.append("duplicate id")
        seen.add(key)
        src = case.get("source")
        if src is None and "expect" not in case:
            pass  # a run-only case (benchmark timing set)
        elif src not in SOURCES:
            problems.append(f"source {src!r} not one of {sorted(SOURCES)}")
        if path.name == "solve-units.yaml" and "message" in case and ("expect" in case or "oracle" in case):  # G522: a refusal row has no value
            problems.append("a refusal (message) has no expect or oracle")
        if src == "oracle" and "oracle" not in case:
            problems.append("source oracle without an oracle expression")
        if src == "assumed" and "g2" not in case:
            problems.append("source assumed without a g2 item")
        if "g2" in case and case["g2"] not in g2_items:
            problems.append(f"g2 item {case['g2']} does not exist")
        try:
            if "oracle" in case:
                digits = case_digits(case)
                lo, hi = stability_dps(digits)
                value = raw(case["oracle"], lo, digits)
                v30, v60 = display(value, digits), evaluate(case["oracle"], hi, digits)
                if src == "oracle" and counts is not None:
                    counts["exact" if is_exact_value(value) else "mpmath"] += 1
                if v30 != v60:
                    problems.append(f"unstable oracle: {lo} digits {v30} vs {hi} digits {v60}")
                if src == "oracle":
                    if case.get("expect") != v30:
                        if write:
                            case["expect"] = v30
                        else:
                            problems.append(f"expect {case.get('expect')!r} but oracle {v30!r}")
                elif case.get("expect") != v30:
                    if src == "assumed":
                        print(f"NOTE {path.name} {cid} (assumed, G2 item {case.get('g2')}): expect {case.get('expect')!r}, oracle {v30!r}")
                    else:
                        problems.append(f"cross-check ({src}): expect {case.get('expect')!r} but oracle {v30!r}")
            if path.name in MARK_FILES:
                problems += check_mark(case, write)
            problems += check_exact(case) + check_exact(case, "si", "si_oracle") + check_unc(case) + check_unc_digits(case) + check_expression(case)
        except Exception as e:  # F197: a row whose oracle expression raises is one PROBLEM for it, and the run goes on
            problems.append(f"oracle expression failed: {type(e).__name__}: {' '.join(str(e).split())}")
        for p in problems:
            print(f"PROBLEM {path.name} {cid}: {p}")
        bad += len(problems)
        # --write rewrites a case line only when it filled in a value (then in the fixed key order, strings quoted).
        changed = write and json.dumps(case, sort_keys=True, ensure_ascii=False) != before
        out.append(emit(case) if changed else line)
    text = "\n".join(out) + "\n"
    return bad, (text if write and text != path.read_text() else None)


def cell(s: str) -> str:
    return str(s).replace("|", "\\|").replace("\n", " ")


def build_checklist(items, files) -> str:
    links = {}
    for path in files:
        for c in load_cases(path):
            if "g2" in c:
                links.setdefault(c["g2"], []).append(f"`{path.stem}/{c['id']}`" + (" (assumed)" if c.get("source") == "assumed" else ""))
    out = [
        "<!-- SPDX-License-Identifier: GPL-3.0-or-later -->",
        "<!-- Generated by tests/golden/oracle.py --g2 from tests/golden/g2.yaml. Edit g2.yaml, not this file. -->",
        "# G2 checklist (for the user, by hand)",
        "Questions only a real HP Prime G2 (firmware 2.4 rev 15515) or the official Virtual Calculator can answer. "
        "The G2 is never connected to the laptop. Until a question is answered, anything that depends on it is "
        "`source: assumed`. Write the answer and the date next to each item (firmware version once, the first time); "
        "the answer then becomes `source: device` (or `virtual-calc`). The last column lists the golden cases that "
        "depend on each item (tests/golden/).",
        "",
        "| # | Area | Question | Why we ask | Asked by | Answer | Cases |",
        "|---|---|---|---|---|---|---|",
    ]
    for it in items:
        out.append("| " + " | ".join([str(it["n"]), cell(it["area"]), cell(it["question"]), cell(it["why"]),
                                       cell(it["asked_by"]), cell(it.get("answer", "")),
                                       ", ".join(links.get(it["n"], []))]) + " |")
    return "\n".join(out) + "\n"


def write_checklist(items, files) -> None:
    CHECKLIST.write_text(build_checklist(items, files))
    print(f"wrote {CHECKLIST}")


def checklist_diff(want: str, have: str) -> list:
    """G79: the item numbers (or 'header') whose line differs between the generated and the stored checklist."""
    def rows(t):
        d, other = {}, []
        for line in t.splitlines():
            m = re.match(r"\| (\d+) \|", line)
            if m:
                d[m.group(1)] = line
            else:
                other.append(line)
        return d, other
    (w, wo), (h, ho) = rows(want), rows(have)
    bad = [k for k in sorted(set(w) | set(h), key=int) if w.get(k) != h.get(k)]
    return bad + (["header"] if wo != ho else [])


def main(argv) -> int:
    global DIGITS
    if "--digits" in argv:
        i = argv.index("--digits")
        DIGITS = int(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    stored = CHECKLIST
    if "--checklist" in argv:
        i = argv.index("--checklist")
        stored = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    write = "--write" in argv
    items = yaml.safe_load((HERE / "g2.yaml").read_text())["items"]
    numbers = [it["n"] for it in items]
    bad = 0
    if len(set(numbers)) != len(numbers):
        print("PROBLEM g2.yaml: duplicate item numbers")
        bad += 1
    for it in items:
        if it.get("answer") and it.get("source") not in ("device", "virtual-calc"):
            print(f"PROBLEM g2.yaml item {it['n']}: answered but source is {it.get('source')!r}")
            bad += 1
    files = case_files(argv)
    counts = {"exact": 0, "mpmath": 0} if "--counts" in argv else None
    if counts is not None and any(not a.startswith("--") for a in argv):
        print("PROBLEM --counts counts the whole tree: name no file")
        return 1
    if "--check" in argv:  # G79: read-only; the stored checklist must be what --g2 would write
        diff = checklist_diff(build_checklist(items, golden_files()), stored.read_text())
        for k in diff:
            print(f"PROBLEM {stored.name}: item {k} differs from g2.yaml (regenerate with --g2)")
        print(f"checklist {'differs' if diff else 'ok'}: {len(diff)} item(s)")
        return 1 if diff or bad else 0
    texts = []
    for path in files:
        n, text = check_file(path, write, set(numbers), counts)
        bad += n
        if text is not None:
            texts.append((path, text))
    # Written only once every file has been checked, so a case emit() cannot write leaves every file as it was.
    for path, text in texts:
        path.write_text(text)
        print(f"wrote {path.name}")
    if counts is not None and not bad:
        text = json.dumps(counts, sort_keys=True, indent=2) + "\n"
        target = HERE / "oracle-counts.json"
        if not target.exists() or target.read_text() != text:
            target.write_text(text)
            print(f"wrote {target.name}")
    if "--g2" in argv:
        write_checklist(items, golden_files())
    print(f"{'written' if write else 'checked'} {len(files)} file(s); problems: {bad}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

// SPDX-License-Identifier: GPL-3.0-or-later
// G89: the exporter of our golden cases as a Giac regression file (tools/giac-regress/export.mjs), on three fixed cases.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
// @ts-expect-error a plain .mjs tool without types
import { build, caseLine, explicitPrecision, expectedExact, halfUnit, loadCases, patchOf, PATCHED_IDS } from "../../tools/giac-regress/export.mjs";

type Out = { comment: string; line: string } | { leftOut: string };

describe("giac-regress exporter", () => {
  it("an exact rational at 12 digits", () => {
    const c = { id: "trap-0.1+0.2", input: "0.1+0.2", expect: "0.3", mark: "=", source: "derived" };
    expect(caseLine(c, "home.yaml") as Out).toEqual({
      comment: "// trap-0.1+0.2 (home.yaml, derived)",
      line: `Digits:=40:; pc("trap-0.1+0.2",'((1/10^1)+(2/10^1))',(3/10^1),5/10^13);`,
    });
  });

  it("a 12-digit ≈ whose value is tiny (cancellation)", () => {
    const c = { id: "trap-22/7-approx", input: "22/7-3.142857142857", expect: "1.42857142857E-13", mark: "≈", source: "oracle" };
    expect(caseLine(c, "home.yaml") as Out).toEqual({
      comment: "// trap-22/7-approx (home.yaml, oracle)",
      line: `Digits:=40:; pc("trap-22/7-approx",'(22/7-(3142857142857/10^12))',(142857142857/10^24),5/10^25);`,
    });
  });

  it("a 30-digit precision.yaml case", () => {
    const c = { id: "prec-30-sqrt2", input: "sqrt(2)", settings: { digits: 30 }, expect: "1.41421356237309504880168872421", mark: "≈", source: "oracle" };
    expect(caseLine(c, "precision.yaml") as Out).toEqual({
      comment: "// prec-30-sqrt2 (precision.yaml, oracle)",
      line: `Digits:=40:; pc("prec-30-sqrt2",'(sqrt(2))',(141421356237309504880168872421/10^29),5/10^30);`,
    });
  });

  it("a home.yaml case ignores settings.digits (the home stage evaluates at 12)", () => {
    const c = { id: "h30", input: "normald_icdf(0.975)", settings: { digits: 30 }, expect: "1.95996398454", mark: "≈", source: "derived" };
    expect((caseLine(c, "home.yaml") as { line: string }).line).toMatch(/,5\/10\^12\);$/);
  });

  it("leaves out what depends on our layer, with the reason", () => {
    const left = (c: object) => (caseLine({ id: "x", source: "derived", ...c }, "home.yaml") as { leftOut: string }).leftOut;
    expect(left({ latex: "1", expect: "1" })).toMatch(/LaTeX/);
    expect(left({ input: "1/0", expect: "Division by zero" })).toMatch(/not a number/);
    expect(left({ input: "sin(30)", settings: { angle: "deg" }, expect: "0.5" })).toMatch(/angle/);
    expect(left({ input: "1", source: "device", expect: "1" })).toMatch(/source/);
    expect(left({ input: "par(1,2)", expect: "0.666666666667" })).toMatch(/definition/);
    expect(left({ input: "1", mark: "⚠" })).toMatch(/mark only/);
    expect(left({ input: "123456789012.5", oracle: "F('123456789012.5')", expect: "123456789013" })).toBe("rounding text (our layer)");
    expect(left({ input: "1.5", oracle: "F('1.5')", expect: "1.5" })).toBe("rounding text (our layer)");
    expect(left({ input: "exp(approx(sin(10^30),2*10))", source: "oracle", expect: "0.913824351213" })).toMatch(/G91/);
    expect(left({ input: "im(int(tanh(sqrt(x)),x,-1,1/2))", mark: "⚠", source: "oracle", expect: "0.85617660273" })).toMatch(/G90/);
  });

  it("the shown text as exact Giac text and its half unit", () => {
    expect(expectedExact("11-2*i")).toBe("11-2*i");
    expect(expectedExact("-0.5-0.5*i")).toBe("-(5/10^1)-(5/10^1)*i");
    expect(expectedExact("1E-5")).toBe("(1/10^5)");
    expect(expectedExact("1.5E300")).toBe("(15*10^299)");
    expect(halfUnit("9.81", 12)).toBe("5/10^12");
    expect(halfUnit("1E12", 12)).toBe("5*10^0");
  });

  it("g75-tanh(1+i)-30 goes to the patched file, with its patch", () => {
    const c = { id: "g75-tanh(1+i)-30", input: "tanh(1+i)", settings: { digits: 30 }, expect: "1.08392332733869454347575206121+0.271752585319511716528843722499*i", mark: "≈", source: "oracle" };
    expect(PATCHED_IDS.get(c.id)).toBe("0003-complex-tanh-mpfr.patch");
    const r = build([["precision.yaml", c]]) as { check: string; patched: string; nCheck: number; nPatched: number };
    // the case, and the written lines of patch 0006 (im(2*sqrt(x))), patch 0017 (NaN times a complex), patch 0024 (G140:
    // evalf(Gamma(1+i)) at Digits 14) and patch 0019 (G135: the cos rule at a quoted atan(2*i), atan(2*i) and cos(atan(2*i))
    // in DEG and in GRAD), patch 0028 (G157: trunc of a free name stays trunc, a stored trunc(y) reads -1 at y = -13/10),
    // patch 0030 (G152: the real part of evalf(sqrt(-pi)) and of (-pi)^(3/2) is 0, at Digits 40 and 14) and patch 0038
    // (G169: one element of a distribution's list x, 7 lines), patch 0040 (G186: simplify of a root of 10^330+7, an acosh of
    // 10^-300 in an abs), patch 0041 (G187: a double power past the int range, normal of such a power), patch 0042 (G170:
    // VARS() keeps its size after ilaplace), patch 0043 (G322: solve keeps the real root of a cubic, 6 lines; G364: only that root when two roots are close, 6 lines), patch 0047 (G331: simplify of an ln
    // of a nested root, 3 lines), patch 0048 (G308: a power and a product of 1+eps*i, 5 lines), patch 0050 (G359: a cubic with a 10^-30 term, 5 lines; G364: the 10^-80 form at Digits 12 and 30, 2 lines; G405: the minus sign and the quintic, close real roots kept, 5 lines), patch 0054 (G617: normal of an alternating sum from 2 less 1-pi^2/12), patch 0057 (G398: ln(1/y) of an assumed y < 0 at y = -2; G783: unapply of sqrt(1/x) and ln(1/x) at -2, 2 lines), patch 0058 (G786: quartiles, a float matrix's medians and a decimal beside integers at Digits 20, 3 lines; G786f1: a refusal from each caller, list and matrix forms, 14 lines), patch 0060 (G789: undef, a name, a NaN and unsigned infinity refused by each caller, list and matrix forms, 23 lines, the name in a matrix on 0058; 4 infinite answers), patch 0061 (G553: the integers of two floors whole at Digits 40, three at Digits 12, one just past the rounding window, 6 lines), patch 0062 (G551: bitand, bitor and bitxor on all pairs of 24 values against Python's table, 3 lines), patch 0063 (G554: exp of a float matrix, element [0][0] to 38 digits at Digits 40, sin 1 at 40, two larger norms at Digits 12, 4 lines), patch 0064 (G790: a product with a left factor of floats below 1e-12 at Digits 40, 4 lines), patch 0066 (G792: sin, cos, sinh, cosh of a float matrix at Digits 40, 8 lines; entries below the double range, 2 lines), patch 0067 (G803: convert refuses a subtype that is no integer, 4 lines), patch 0068 (G622: rank, rref, ker of a singular float matrix and det, inv, linsolve of one near 1e-13, at Digits 12, 15 and 40, 17 lines; G622f2: det of a diagonal one near 1e-13, F479, at Digits 12 and 40, 2 lines), patch 0069 (G802: a list holding a float and exp(1) divided by a number, plus a float, and the exp, inv and det of a matrix scaled so, at Digits 40, 5 lines); the check file gets G553's guard of the rounding window, G793f1's float control (lcm(-6,approx(4)) at Digits 12) and G803's two help examples with an integer last argument
    // G804: patch 0070's three written g804-*-30 lines (the sum, the difference, a scalar times a vector at Digits 30)
    // G806: patch 0071's two written g806-det-expm-*-float-40 lines (det of e^M is a float)
    // G791: patch 0072's six written g791-hamdist-*-refused lines (integers of opposite signs)
    // G811: patch 0074's eight written g811-*-exact-* lines (exp, sin, cos, sinh, cosh of an exact matrix)
    // G622f2: patch 0076's two written g622f2-inv-* lines (inv of a matrix singular but for its rounding, at Digits 40 and 12)
    // G613: patch 0081's three written g613-* lines (two definite integrals after a 1/x substitution, an antiderivative's derivative)
    // G614: patch 0082's five written g614-assumed-sum-* lines (sums over an index assumed positive)
    // G619: patch 0083's one written g619-sum-vars-size line (VARS() keeps its size after two sums of a rational function);
    // G619f1: its two written g619f1-sum-* lines (a sum of terms that fall like -1/k is -infinity, not the unsigned one)
    // G559: patch 0085's three written g559-eigenvals-evalf-* lines (element 0 of eigenvals of a float matrix at Digits 40)
    // G603f1: patch 0086's three written g603f1-product-* lines (a float bound, an irrational one, two float bounds)
    // G830: patch 0087's two written g830-*-undef lines (0 to a root of a negative constant)
    // G830f1: patch 0088's written g830f1-zero-pow-exp-2sqrt-sin4-undef line (0 to exp of a constant whose real part is negative)
    // G848f1: one written check line, g848f1-igamma-huge-a-time-30 (igamma of a huge a evaluated in under 2 s; stock is as fast)
    // G849: patch 0091's seven written g849-betad_icdf-* lines (an answer within 2 s, Digits 40 inside [0, 1], a float t,
    // the ln B of a parameter of 1000, the symmetry at a = b = 1000, the 1-z side of (1/10,1000,7/10), the root 10^-200)
    // G878: patch 0100's two written g878-caught-integral-* lines
    // G873: patch 0101's five written g873-solve-* lines
    // G873f1: its six written g873f1-solve-* lines (a condition, the where form and an assumption on x)
    expect([r.nCheck, r.nPatched]).toEqual([5, 233]);
    expect(r.patched.match(/\/\/ patch 0100-stop-flags-and-cut-proof\.patch\n/g)).toHaveLength(2);
    expect(r.check).toContain(`pc("g848f1-igamma-huge-a-time-30",'when(time(evalf(igamma(10^(10^6),1/10,1),30))<2,1,0)',1,1/10^30);`);
    expect(r.patched.match(/\/\/ patch 0081-int-mobius-substitution-remainder-factor\.patch\n/g)).toHaveLength(3);
    expect(r.patched.match(/\/\/ patch 0082-sum-residue-assumed-index\.patch\n/g)).toHaveLength(5);
    expect(r.patched.match(/\/\/ patch 0085-eigenvals-float-matrix-diagonal\.patch\n/g)).toHaveLength(3);
    expect(r.patched.match(/\/\/ patch 0087-sign-even-root-constant-radicand\.patch\n/g)).toHaveLength(2);
    expect(r.patched.match(/\/\/ patch 0088-sign-exp-constant-non-real\.patch\n/g)).toHaveLength(1);
    expect(r.patched.match(/\/\/ patch 0086-product-number-bounds-whole-k\.patch\n/g)).toHaveLength(3);
    expect(r.patched.match(/\/\/ patch 0072-hamdist-signed-opposite-signs\.patch\n/g)).toHaveLength(6);
    expect(r.patched.match(/\/\/ patch 0076-float-pivot-lost-not-invertible\.patch\n/g)).toHaveLength(2);
    expect(r.patched.match(/\/\/ patch 0074-exact-matrix-function-series\.patch\n/g)).toHaveLength(8);
    expect(r.patched).toContain('Digits:=40:; pasr:=0:; try { hamdist(-1,2); } catch (err) { pasr:=1; }:; pc("g791-hamdist-neg1-2-refused",\'pasr\',1,1/10^30);');
    expect(r.patched.match(/\/\/ patch 0069-vector-mpfr-arith-recursion\.patch\n/g)).toHaveLength(5);
    expect(r.patched.match(/\/\/ patch 0070-vector-entry-mpfr-precision\.patch\n/g)).toHaveLength(3);
    expect(r.check).toContain('pc("g803-keep-convert-129-2-8",\'when((convert(129,2,8))==[1,0,0,0,0,0,0,1],1,0)\',1,1/10^30);');
    expect(r.patched.match(/\/\/ patch 0067-convert-subtype-integer\.patch\n/g)).toHaveLength(4);
    expect(r.patched).toContain('Digits:=40:; 2^100:; pasr:=0:; try { convert(129,2,1/2); } catch (err) { pasr:=1; }:; pc("g803-convert-129-2-half-after-power-refused",\'pasr\',1,1/10^30);');
    expect(r.check).toContain('pc("g793f1-keep-lcm-neg6-float4",');
    expect(r.patched.match(/\/\/ patch 0064-mmult-tiny-float-factor\.patch\n/g)).toHaveLength(4);
    expect(r.patched).toContain('Digits:=40:; pc("g790-mmult-tiny-left-exact-01-40",\'(approx([[10^-13,0],[0,10^-13]])*[[1,2],[3,4]])[0][1]\',2/10^13,1/10^50);');
    expect(r.patched.match(/\/\/ patch 0063-matrix-exp-working-precision\.patch\n/g)).toHaveLength(4);
    expect(r.patched.match(/\/\/ patch 0066-matrix-trig-series\.patch\n/g)).toHaveLength(10);
    expect(r.patched).toContain('Digits:=40:; pc("g792-sin-evalf-tiny-00-40",\'sin(evalf([[10^-400,0],[0,10^-400]]))[0][0]\',1/10^400,5/10^440);');
    expect(r.patched).toContain('Digits:=40:; pc("g792-sin-evalf-rotation-00-40",\'sin(evalf([[0,1],[-1,0]]))[0][0]\',0,1/10^45);');
    expect(r.patched).toContain('Digits:=40:; pc("g554-exp-evalf-1234-00-40",\'exp(evalf([[1,2],[3,4]]))[0][0]\',51968956198705003658124484242647420628/10^36,5/10^37);');
    expect(r.patched.match(/\/\/ patch 0062-bitops-signed-small-integer\.patch\n/g)).toHaveLength(3);
    expect(r.patched.match(/\/\/ patch 0061-floor-mpfr-working-precision\.patch\n/g)).toHaveLength(6);
    expect(r.patched).toContain('Digits:=12:; pc("g553-ceil-pi-1e-13-12",\'ceil(pi*10^-13)\',1,1/10^30);');
    expect(r.patched.match(/\/\/ patch 0050-proot-huge-coefficients\.patch\n/g)).toHaveLength(22);
    expect(r.patched.match(/\/\/ patch 0058-ascsort-mpfr-elements\.patch\n/g)).toHaveLength(22); // G786 3, G786f1 14, G789's name in a matrix 5
    expect(r.patched.match(/\/\/ patch 0060-median-list-by-value\.patch\n/g)).toHaveLength(22);
    expect(r.patched).toContain('Digits:=40:; pc("g789-quartile1-neg-inf",\'when((quartile1([5,-inf,3,1]))==-inf,1,0)\',1,1/10^30);');
    expect(r.patched).toContain('// g786f1-median-all-complex-refused (derived: no order on a value that is not real, decisions.md "A complex element in median and the quartiles")\nDigits:=40:; pasr:=0:; try { median([1+i,2+i,3+i]); } catch (err) { pasr:=1; }:;');
    expect(r.patched).toContain('// g359-rootof-1e400-error-or-right-20 (oracle: mpmath findroot, -10^-400; an error passes)\nDigits:=20:; pasr:=0:; try {');
    expect(r.patched.match(/\/\/ patch 0048-complex-is-one-exact\.patch\n/g)).toHaveLength(5);
    expect(r.patched).toContain('Digits:=12:; pc("g308-pow-1e-12-third-12",\'(1+i/10^12)^(1/3)\',1+333333333333333/10^27*i,1/10^14);');
    expect(r.patched.match(/\/\/ patch 0047-tsimplify-ln-undef-arg\.patch\n/g)).toHaveLength(3);
    expect(r.patched).toContain("// patch 0047-tsimplify-ln-undef-arg.patch\n// g331-simplify-f214-answers (derived: it answers)");
    expect(r.patched.match(/\/\/ patch 0043-solve-ckrange-imag-noise\.patch\n/g)).toHaveLength(12);
    expect(r.patched).toContain('Digits:=60:; pc("g322-size-solve-x3-2x-5-60",\'size(solve(x^3-2*x-5=0,x))\',1,1/10^30);');
    expect(r.patched).toContain("// patch 0042-ilaplace-assumed-name-purged.patch\n// g170-ilaplace-vars-size");
    expect(r.patched).toContain('// patch 0041-pow-double-exponent-int-range.patch\n// g187-pow-double-3-neg-1e10');
    expect(r.patched).toContain('// patch 0040-simplifier-root-huge-base.patch\n// g186-simplify-sqrt-1e330+7');
    expect(r.patched.match(/\/\/ patch 0038-list-x-per-element\.patch\n/g)).toHaveLength(7);
    expect(r.patched).toContain("// patch 0038-list-x-per-element.patch\n// g169-normald-cdf-list-0");
    expect(r.patched).toContain('// patch 0030-pow-half-odd-negative-float.patch\n// g152-evalf-sqrt-neg-pi-re-40');
    expect(r.patched).toContain('// patch 0028-trunc-toward-zero.patch\n// g157-trunc-name-forms');
    expect(r.patched).toContain('// patch 0028-trunc-toward-zero.patch\n// g157-stored-trunc-name');
    expect(r.patched).toContain('// patch 0018-pow-of-pow-branch.patch\n// g149-cas-keep-forms');
    expect(r.patched).toContain('// patch 0024-evalf-complex-double-workaround.patch\n// g140-evalf-gamma-1+i-14');
    expect(r.patched).toContain('// patch 0003-complex-tanh-mpfr.patch\n// g75-tanh(1+i)-30 (precision.yaml, oracle)');
    expect(r.check).not.toContain("g75-tanh(1+i)-30");
    expect(r.patched).toContain("// patch 0017-mpfr-nan-not-zero.patch");
    // G135: the DEG and GRAD lines set Giac's angle mode, so they run last and a plain line sets radians again after them
    const lines = r.patched.split("\n");
    const angled = lines.flatMap((l, k) => (/^angle_radian:=[02]:;/.test(l) ? [k] : []));
    expect(angled.map((k) => /pc\("([^"]*)"/.exec(lines[k]!)?.[1])).toEqual(["g135-deg-atan-2i", "g135-deg-cos-atan-2i", "g135-grad-atan-2i", "g135-grad-cos-atan-2i", "g873-solve-sin-cos2x-deg", "g873-solve-sin2x-sin-deg"]);
    expect(lines.indexOf("angle_radian:=1:;")).toBe(angled.at(-1)! + 1);
    expect(lines.slice(angled.at(-1)! + 1).some((l) => l.includes('pc("'))).toBe(false);
  });

  it("G331f1: the two g331-evalf-* Home rows rest on patch 0047 and stay out of the check file", () => {
    const ids = ["g331-evalf-simplify-sqrt-ln-nested-root-30", "g331-evalf-simplify-asinh-cbrt2-pow-pi-30"];
    for (const id of ids) expect(PATCHED_IDS.get(id)).toBe("0047-tsimplify-ln-undef-arg.patch");
    const c = { id: ids[0]!, input: "evalf(simplify(sqrt(ln(1+sqrt(1+2^(1/3))))))", settings: { digits: 30 }, expect: "0.957920253118554998403493714904", mark: "⚠", source: "oracle" };
    const r = build([["precision.yaml", c]]) as { check: string; patched: string };
    expect(r.check).not.toContain("g331");
    expect(r.patched).toContain(`// patch 0047-tsimplify-ln-undef-arg.patch\n// ${ids[0]} (precision.yaml, oracle)`);
  });

  it("G405: the four g405 rows that fail on stock rest on patch 0050 and stay out of the check file; the keep rows stay in", () => {
    const ids = ["solve-cubic-x3-3x+2-1e-30-third-30", "size-solve-cubic-x3-3x+2-1e-30-12", "size-solve-quintic-x5-5x+4-1e-30-30", "size-solve-cubic-x3-5x2+7x-3+1e-60-30"].map((k) => `g405-${k}`);
    for (const id of ids) expect(PATCHED_IDS.get(id)).toBe("0050-proot-huge-coefficients.patch");
    expect(PATCHED_IDS.has("g405-keep-size-list-123")).toBe(false);
    const c = { id: ids[1]!, input: "size(solve(x^3-3*x+2-10^-30=0,x))", expect: "3", mark: "⚠", source: "derived" };
    const keep = { id: "g405-keep-size-list-123", input: "size([1,2,3])", expect: "3", mark: "=", source: "derived" };
    const r = build([["precision.yaml", c], ["precision.yaml", keep]]) as { check: string; patched: string };
    expect(r.check).not.toContain(ids[1]);
    expect(r.check).toContain('pc("g405-keep-size-list-123",');
    expect(r.patched).toContain(`// patch 0050-proot-huge-coefficients.patch\n// ${ids[1]} (precision.yaml, derived)`);
  });

  it("G865: a keep row that names our patch is filed as patched, never as holding on Giac", () => {
    const c = { id: "x-keep-rank", input: "rank(approx(hilbert(10)))", expect: "10", mark: "=", source: "derived", patch: "0068" };
    const r = build([["home.yaml", c]]) as { check: string; patched: string };
    expect(r.check).not.toContain("x-keep-rank");
    expect(r.patched).toContain("// patch 0068-float-rref-cancelled-pivot.patch\n// x-keep-rank (home.yaml, derived)");
    expect(() => patchOf({ id: "x", patch: "9999" })).toThrow(/no file of engine\/giac\/patches/);
  });

  it("G865: the seven rows that fail on stock Giac and on upstream's 11 Dec tree are patched lines, in the committed files too", () => {
    const rows: [string, string][] = [
      ["g830f1-keep-abs-exp-sqrt-sin4", "0073"],
      ["g793f1-keep-lcm-neg6-typed-4.0", "0065"],
      ["g622-keep-rank-approx-1e10-123", "0068"],
      ["g845-keep-rank-approx-hilbert10", "0068"],
      ["g622-keep-charpoly-approx-tiny-coeff0-20", "0064"],
      ["g622-keep-charpoly-approx-tiny-coeff1-20", "0064"],
      ["g849-keep-betad_icdf-half-100-half-12", "0091"],
    ];
    const r = build(loadCases()) as { check: string; patched: string };
    const committed = (name: string) => readFileSync(new URL(`../../tools/giac-regress/${name}`, import.meta.url), "utf8");
    expect(committed("n62-check.cas")).toBe(r.check);
    expect(committed("n62-patched.cas")).toBe(r.patched);
    for (const [id, patch] of rows) {
      expect(r.check).not.toContain(`"${id}"`);
      expect(r.patched).toMatch(new RegExp(`// patch ${patch}-[a-z0-9-]+\\.patch\n// ${id.replace(/\./g, "\\.")} `));
    }
  });

  it("G865: Giac's double asinh and atanh of 1e-100 are known lines", () => {
    const { known } = build([]) as { known: string };
    for (const f of ["asinh", "atanh"]) {
      expect(known).toContain(`Digits:=12:;\npc("g865-${f}-1e-100-double",'evalf(${f}(1e-100))',1/10^100,1/10^110);`);
    }
    expect(readFileSync(new URL("../../tools/giac-regress/n62-known.cas", import.meta.url), "utf8")).toContain("g865-asinh-1e-100-double");
  });

  it("explicitPrecision: only a second argument of approx or evalf", () => {
    expect(explicitPrecision("approx(x)")).toBe(false);
    expect(explicitPrecision("evalf([1,2])")).toBe(false);
    expect(explicitPrecision("evalf(f(a,b))")).toBe(false);
    expect(explicitPrecision("evalf(pi,30)")).toBe(true);
  });

  it("patch 0006's line rests on the bench case g96-cas-im-2sqrt", () => {
    const doc = parse(readFileSync(new URL("../../tests/golden/bench.yaml", import.meta.url), "utf8")) as { cases: { id: string; input: string }[] };
    expect(doc.cases.find((c) => c.id === "g96-cas-im-2sqrt")?.input).toBe("im(2*sqrt(x))");
    expect((build([]) as { patched: string }).patched).toContain("subst(im(2*sqrt(x)),x,-1)");
  });
});

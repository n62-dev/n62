// SPDX-License-Identifier: GPL-3.0-or-later
// G61: the oracle sweep's judge on fixed inputs with known verdicts (no engine). Oracle strings here are made-up cases for the judge's rules.
import { describe, expect, it } from "vitest";
import { decimalFromString, ZERO_VALUE, type ComplexValue } from "../src/engine/format.ts";
import { judge, parseDec, type Oracle, type Shown } from "../../tools/probes/sweep/judge.ts";
import { generate, PINNED } from "../../tools/probes/sweep/gen.ts";
import { CANCEL_K, childrenOf, EDGE_CLASSES, generateEdges } from "../../tools/probes/sweep/edges.ts";
import { oracleFor, pythonFor, runsOf } from "../../tools/probes/sweep/run.ts";
import { latexToGiac } from "../src/input/latex-to-giac.ts";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mainCheckout = resolve(spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).stdout.trim() || resolve(repo, ".git"), "..");

const num = (re: string, im?: string): ComplexValue => ({ re: decimalFromString(re) ?? ZERO_VALUE, im: im === undefined ? ZERO_VALUE : (decimalFromString(im) ?? ZERO_VALUE) });
const shown = (value: ComplexValue, mark: Shown["mark"], n?: number): Shown => ({ ok: true, display: "x", value, mark, ...(n === undefined ? {} : { n }) });
const val = (re: string, im = "0"): Oracle => ({ kind: "value", re, im });

describe("sweep judge", () => {
  it("accepts an = that holds", () => {
    expect(judge(shown(num("0.25"), "="), val("0.25"), 12).kind).toBe("ok");
    expect(judge(shown(num("3"), "="), val("3.0000000000000000000000000000000000000000000000000000001"), 12).kind).toBe("ok");
  });
  it("rejects an = that does not hold", () => {
    const v = judge(shown(num("0.25"), "="), val("0.2500001"), 12);
    expect(v).toMatchObject({ kind: "wrong", check: "=" });
  });
  it("accepts an ≈ right to the shown digits and rejects one wrong from the 4th digit (F46)", () => {
    expect(judge(shown(num("1.23456789012"), "≈"), val("1.234567890123456"), 12).kind).toBe("ok");
    const v = judge(shown(num("1.2345678901234"), "≈"), val("1.2349876543210987"), 12);
    expect(v).toMatchObject({ kind: "wrong", check: "≈" });
    expect(v.detail).toContain("right to 4 digits");
  });
  it("rejects an ≈ one unit off in the last digit, accepts half a unit", () => {
    expect(judge(shown(num("1.23456789012"), "≈"), val("1.2345678901249"), 12).kind).toBe("ok");
    expect(judge(shown(num("1.23456789012"), "≈"), val("1.2345678901351"), 12).kind).toBe("wrong");
  });
  it("judges ⚠ n against n digits and a bare ⚠ against nothing", () => {
    expect(judge(shown(num("1.23456789012"), "⚠", 6), val("1.23456412"), 12).kind).toBe("ok");
    expect(judge(shown(num("1.23456789012"), "⚠", 6), val("1.2346"), 12)).toMatchObject({ kind: "wrong", check: "⚠n" });
    expect(judge(shown(num("1.23456789012"), "⚠"), val("99"), 12)).toMatchObject({ kind: "ok", detail: "⚠ without a count" });
    expect(judge(shown(num("2", "1e-2043"), "⚠", 0), val("2.1", "0"), 12).kind).toBe("ok");
  });
  it("checks the imaginary part, shown or not", () => {
    expect(judge(shown(num("2", "3"), "≈"), val("2", "3"), 12).kind).toBe("ok");
    expect(judge(shown(num("2", "3"), "≈"), val("2", "3.5"), 12)).toMatchObject({ kind: "wrong", check: "≈" });
    expect(judge(shown(num("2"), "≈"), val("2", "0.5"), 12)).toMatchObject({ kind: "wrong", check: "part" });
    expect(judge(shown(num("2"), "≈"), val("2", "1e-40"), 12).kind).toBe("ok");
    expect(judge(shown(num("2", "3"), "≈"), val("2", "0"), 12)).toMatchObject({ kind: "wrong", check: "part" });
  });
  it("G116: accepts an = whose hidden part is below 10^-50 of the value, rejects one above", () => {
    expect(judge(shown(num("0.75"), "="), val("0.75", "3.5861160021995467e-102"), 30).kind).toBe("ok");
    expect(judge(shown(num("0.75"), "="), val("0.75", "3e-40"), 30)).toMatchObject({ kind: "wrong", check: "part" });
  });
  it("G116: calls a dead engine a crash", () => {
    expect(judge({ ok: false, crash: true, error: "engine", display: "worker error: memory access out of bounds" }, val("1"), 12)).toMatchObject({ kind: "crash", check: "crash" });
  });
  it("refuses a number where the oracle has no value (F8)", () => {
    expect(judge(shown(num("5"), "≈"), { kind: "novalue" }, 12)).toMatchObject({ kind: "novalue" });
    expect(judge({ ok: false, error: "engine", display: "Division by zero" }, { kind: "novalue" }, 12).kind).toBe("refused");
    expect(judge({ ok: true, display: "undef" }, { kind: "novalue" }, 12).kind).toBe("ok");
  });
  it("calls a missed deadline a hang (F44) and a skipped oracle a skip", () => {
    expect(judge({ hang: true }, val("1"), 12)).toMatchObject({ kind: "hang", check: "hang" });
    expect(judge({ hang: true }, { kind: "skip", reason: "unstable" }, 12).kind).toBe("hang");
    expect(judge(shown(num("1"), "≈"), { kind: "skip", reason: "unstable" }, 12).kind).toBe("skip");
  });
  it("reads oracle text", () => {
    expect(parseDec("-1.5e+3")).toEqual({ m: -15n, e: 2 });
    expect(parseDec("nan")).toBeNull();
  });
});

describe("sweep generator", () => {
  it("is deterministic and gives keyboard LaTeX with an mpmath form", () => {
    const a = generate(7, 30);
    expect(generate(7, 30)).toEqual(a);
    expect(generate(8, 30)).not.toEqual(a);
    expect(a).toHaveLength(30);
    for (const c of a) {
      expect(c.latex.length).toBeGreaterThan(0);
      expect(c.mp.length).toBeGreaterThan(0);
    }
  });
});

// G116: the edge generator (tools/probes/sweep/edges.ts) and the gate's trees, which must not move.
describe("sweep edge generator (G116)", () => {
  it("is deterministic for a seed and differs for another", () => {
    const a = generateEdges(11, 60);
    expect(generateEdges(11, 60)).toEqual(a);
    expect(generateEdges(12, 60)).not.toEqual(a);
    expect(a).toHaveLength(60);
  });
  it("holds every leaf class in 2,000 trees of one seed", () => {
    const seen = new Map<string, number>();
    generateEdges(20261028, 2000, seen);
    for (const k of EDGE_CLASSES) expect([k, seen.get(k) ?? 0]).not.toEqual([k, 0]);
  });
  it("gives LaTeX the parser takes, and children for the smallest failing subtree", () => {
    const cs = generateEdges(3, 400);
    for (const c of cs) expect(() => latexToGiac(c.latex), c.latex).not.toThrow();
    const inner = cs.filter((c) => childrenOf(c.latex).length > 0);
    expect(inner.length).toBeGreaterThan(100);
    for (const c of inner) for (const k of childrenOf(c.latex)) expect(c.latex).toContain(k.latex);
  });
  it("gives mpmath texts the sweep oracle evaluates", () => {
    const sample = generateEdges(4, 40).map((c) => ({ latex: c.latex, mp: c.mp, angle: "rad" as const, digits: 12 as const }));
    const out = oracleFor(sample, pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    expect(out).toHaveLength(sample.length);
    expect(out.filter((o) => o.kind === "value").length).toBeGreaterThan(5);
    for (const o of out) if (o.kind === "skip") expect(o.reason).not.toMatch(/oracle error/);
  }, 120_000);
  it("G308: draws 1 ± 1ᴇ-k·i to a power that is no integer, which the parser and the oracle take", () => {
    // whole trees that are the leaf: (1 ± 1ᴇ-k·i)^e
    const leaf = /^\\left\(1[+-]1ᴇ-\d+\\imaginaryI\\right\)\^\{(\\frac\{\d\}\{\d\}|\\pi|1\.5|-\\frac\{2\}\{3\})\}$/;
    const pows = generateEdges(20261028, 2000).filter((c) => leaf.test(c.latex));
    expect(pows.length).toBeGreaterThan(3);
    for (const c of pows) expect(latexToGiac(c.latex), c.latex).toMatch(/^\(1[+-]1e-\d+\*i\)\^/);
    const sample = pows.slice(0, 4).map((c) => ({ latex: c.latex, mp: c.mp, angle: "rad" as const, digits: 12 as const }));
    const out = oracleFor(sample, pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    for (const o of out) expect(o.kind).toBe("value");
  }, 120_000);
  it("G162: draws each cancellation family with k from 40 to 300", () => {
    const seen = new Map<string, number>();
    const cs = generateEdges(20261103, 2000, seen);
    for (const f of ["cancel0", "cancel1", "cancel2", "cancel3", "cancel4"]) expect([f, seen.get(f) ?? 0]).not.toEqual([f, 0]);
    const ks: number[] = [];
    for (const c of cs) {
      // (1 − cos 10^-k)·10^(2k): the two exponents belong together
      for (const m of c.latex.matchAll(/\\left\(1-\\cos\\left\(10\^\{-(\d+)\}\\right\)\\right\)\\times 10\^\{(\d+)\}/g)) expect(Number(m[2])).toBe(2 * Number(m[1]));
      for (const m of c.latex.matchAll(/10\^\{-(\d+)\}/g)) if (Number(m[1]) > 15) ks.push(Number(m[1]));
    }
    expect(Math.min(...ks)).toBeGreaterThanOrEqual(CANCEL_K.lo);
    expect(Math.max(...ks)).toBeLessThanOrEqual(CANCEL_K.hi);
    expect(Math.min(...ks)).toBeLessThan(80);
    expect(Math.max(...ks)).toBeGreaterThan(260);
  });
  it("G162: the oracle judges the cancellation families at k = 300 and k = 60 (it gave 1.0 there at 60 to 250 digits)", () => {
    // derived: lim (1+1/n)^(2n) = e², e² = exp(2) by mpmath at 60 digits; (1 − cos h)/h² → 1/2, so the value is 1.5 (the next term, h²/24, is below 10^-100)
    const e2 = "7.38905609893065022723042746057500781318031557055184732408713";
    const p = (k: number): string => `POW(mpf('10'),mpf('${k}'))`;
    const cases = [
      { mp: `POW((mpf('1'))+(${p(-300)}),(mpf('2'))*(${p(300)}))`, want: e2 },
      { mp: `POW(mpf('1.${"0".repeat(299)}1'),(mpf('2'))*(${p(300)}))`, want: e2 },
      { mp: `((mpf('1'))-(COS(${p(-300)})))*(${p(600)})+(mpf('1'))`, want: "1.5" },
      { mp: `((mpf('1'))-(COS(${p(-60)})))*(${p(120)})+(mpf('1'))`, want: "1.5" },
    ];
    const out = oracleFor(
      cases.map((c) => ({ latex: c.mp, mp: c.mp, angle: "rad" as const, digits: 12 as const })),
      pythonFor(repo, mainCheckout),
      resolve(repo, "tools/probes/sweep/oracle.py"),
    );
    out.forEach((o, i) => {
      expect(o.kind, cases[i]!.mp).toBe("value");
      if (o.kind !== "value") return;
      // to 50 digits, the judge's tolerance for an `=` (judge.ts), far past the 12 or 30 of an `≈`
      const d = parseDec(o.re)!;
      const w = parseDec(cases[i]!.want)!;
      const e = Math.min(d.e, w.e);
      const diff = d.m * 10n ** BigInt(d.e - e) - w.m * 10n ** BigInt(w.e - e);
      expect((diff < 0n ? -diff : diff) * 10n ** 50n <= 10n ** BigInt(-e), `${cases[i]!.mp}: ${o.re}`).toBe(true);
      expect(o.im).toBe("0.0");
    });
  }, 60_000);
  it("G307: draws the tiny term as a power of π and of e, and the oracle judges it (it gave 1.0 at 60 to 250 digits)", () => {
    const cs = generateEdges(20261103, 2000).filter((c) => /\\(pi|exponentialE)\^\{-\d+\}/.test(c.latex));
    expect(cs.some((c) => c.latex.includes("\\pi^{-"))).toBe(true);
    expect(cs.some((c) => c.latex.includes("\\exponentialE^{-"))).toBe(true);
    for (const c of cs) expect(() => latexToGiac(c.latex), c.latex).not.toThrow();
    // derived: lim (1+1/n)^n = e and (1-1/n)^(2n) → e^-2, mpmath at 100 digits (e, exp(-2))
    const e = "2.718281828459045235360287471352662497757247093699959574966967627724076630353547594571382178525166427";
    const em2 = "0.1353352832366126918939994949724844034076315459095758814681588726540733741014876899370981224906570488";
    const cases = [
      { mp: "POW((mpf('1'))+(POW(PI,mpf('-400'))),POW(PI,mpf('400')))", want: e },
      { mp: "POW((mpf('1'))-(exp(mpf('-600'))),(mpf('2'))*(exp(mpf('600'))))", want: em2 },
    ];
    const out = oracleFor(cases.map((c) => ({ latex: c.mp, mp: c.mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    out.forEach((o, i) => {
      expect(o.kind, cases[i]!.mp).toBe("value");
      if (o.kind === "value") expect(o.re.slice(0, 52), cases[i]!.mp).toBe(cases[i]!.want.slice(0, 52));
    });
  }, 60_000);
  it("G363: draws the tiny term as a power of another constant base on both sides of 1, and the oracle judges it", () => {
    const cs = generateEdges(20261103, 2000).filter((c) => /\\(ln|tanh)\\left\([123]\\right\)\^\{-?\d+\}/.test(c.latex));
    expect(cs.some((c) => /\\ln\\left\(2\\right\)\^\{\d+\}/.test(c.latex))).toBe(true); // below 1, a positive exponent
    expect(cs.some((c) => /\\ln\\left\(3\\right\)\^\{-\d+\}/.test(c.latex))).toBe(true); // above 1, a negative one
    for (const c of cs) expect(() => latexToGiac(c.latex), c.latex).not.toThrow();
    // derived: lim (1+t)^(1/t) = e, the 100 digits of the G307 case above; t = ln(2)^1257 = 1E-200.1 and ln(3)^-2453 = 1E-100.1
    // (|n·log10 b| by hand), so 60 digits round t away (the oracle gave 1.0 there before G363)
    const e = "2.718281828459045235360287471352662497757247093699959574966967627724076630353547594571382178525166427";
    const cases = [
      "POW((mpf('1'))+(POW(LN(mpf('2')),mpf('1257'))),POW(LN(mpf('2')),mpf('-1257')))",
      "POW((mpf('1'))+(POW(LN(mpf('3')),mpf('-2453'))),POW(LN(mpf('3')),mpf('2453')))",
    ];
    const out = oracleFor(cases.map((mp) => ({ latex: mp, mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    out.forEach((o, i) => {
      expect(o.kind, cases[i]).toBe("value");
      if (o.kind === "value") expect(o.re.slice(0, 52), cases[i]).toBe(e.slice(0, 52));
    });
  }, 60_000);
  it("G345: skips a finite value built on an infinite intermediate, keeps an everyday quotient and a pole", () => {
    // derived: tanh(10^50) = 1 - 2e^(-2·10^50) is 1 at every precision the oracle runs, so atanh is infinite and the quotient 0 for mpmath;
    // the true value of (-1-10^-15)/atanh(tanh(10^50)) is about -1E-50 (G309's report), which no rung can show
    const cases = [
      "DIV(((mpf('-1'))-(POW(mpf('10'),mpf('-15')))),ATANH(tanh(POW(mpf('10'),mpf('50')))))",
      "DIV(mpf('1'),ATANH(mpf('0.5')))",
      "LN(mpf('0'))",
    ];
    const out = oracleFor(cases.map((mp) => ({ latex: mp, mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    expect(out[0]).toMatchObject({ kind: "skip" });
    expect(out[0]!.kind === "skip" ? out[0]!.reason : "").toMatch(/infinite intermediate/);
    expect(out[1]!.kind).toBe("value");
    // derived: atanh(1/2) = (ln 3)/2, so 1/atanh(1/2) = 2/ln 3 = 2/1.0986122886681098 = 1.82047845325367…
    if (out[1]!.kind === "value") expect(out[1]!.re.slice(0, 18)).toBe("1.8204784532536747");
    // an infinite final value stays a pole (F8: Home must refuse it), not a skip
    expect(out[2]).toEqual({ kind: "novalue" });
  }, 60_000);
  it("G813: raises the rungs past a saturated tanh (nightly 259: -1+tanh(5!) and log(arccos(tanh(5!))) were 0 and no value)", () => {
    // derived: tanh x − 1 = −2/(e^(2x)+1), and arccos(tanh x) = arctan(1/sinh x) for x > 0 (cos θ = tanh x gives tan θ = sech x/tanh x):
    // the right-hand forms cancel nothing, so 60 digits hold them; 1 − tanh(120) is 1.2E-104, below 60 and 100 digits (mpmath at 400
    // digits: -1.1758565396490538302E-104, sandra's triage of nightly 259). 7! needs 4378 digits, past DPS_CAP (2250); 10! 3.2 million.
    const q = (mp: string, deg = false) => ({ latex: mp, mp, angle: deg ? ("deg" as const) : ("rad" as const), digits: 12 as const });
    const cases = [
      q("((mpf('7'))-(POW(mpf('2'),mpf('3'))))+(tanh((mpf('1'))*(FACT(5))))"),
      q("DIV(mpf('-2'),(exp(mpf('240')))+(mpf('1')))"),
      q("LOG10(ACOS(tanh(FACT(5))))"),
      q("LOG10(ATAN(DIV(mpf('1'),sinh(FACT(5)))))"),
      q("LOG10(ACOS(tanh(FACT(5))))", true),
      q("LOG10(ATAN(DIV(mpf('1'),sinh(FACT(5)))))", true),
      q("(mpf('-1'))+(tanh(FACT(7)))"),
      q("DIV(mpf('-2'),(exp(mpf('10080')))+(mpf('1')))"),
      q("(mpf('-1'))+(tanh(FACT(10)))"),
      q("DIV(mpf('1'),(mpf('1'))-(tanh(FACT(10))))"), // finite, (e^(2·10!)+1)/2, but 1 - tanh is 0 at every rung
      q("(mpf('3'))*(tanh(FACT(10)))"), // 3·(1 − δ) with δ = 2/(e^(2·10!)+1) < 10^-3000000: 3 to every digit a rung holds
      q("(mpf('3'))*(tanh(mpf('12')))"), // 1 − tanh 12 = 7.6E-11, no saturation at 60 digits: the rungs stay
      q("(mpf('3'))*((mpf('1'))-(DIV(mpf('2'),(exp(mpf('24')))+(mpf('1')))))"),
    ];
    const out = oracleFor(cases, pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    const re = (i: number): string => (out[i]!.kind === "value" ? (out[i] as { re: string }).re : `(${out[i]!.kind})`);
    expect(re(0).slice(0, 23)).toBe("-1.17585653964905383020");
    expect(re(0).slice(0, 60)).toBe(re(1).slice(0, 60));
    expect(re(2).slice(0, 15)).toBe("-51.81430783272"); // N62 showed -51.8143078327 (RAD)
    expect(re(2).slice(0, 60)).toBe(re(3).slice(0, 60));
    expect(re(4).slice(0, 15)).toBe("-50.05618520031"); // and -50.0561852003 (DEG)
    expect(re(4).slice(0, 60)).toBe(re(5).slice(0, 60));
    expect(re(6)).toMatch(/e-4378$/);
    expect(re(6).slice(0, 60)).toBe(re(7).slice(0, 60));
    expect(out[8]).toMatchObject({ kind: "skip" });
    expect(out[8]!.kind === "skip" ? out[8]!.reason : "").toMatch(/tanh saturates.*past the oracle's cap/);
    expect(out[9]).toMatchObject({ kind: "skip" });
    expect(out[9]!.kind === "skip" ? out[9]!.reason : "").toMatch(/tanh saturates.*past the oracle's cap/);
    expect(out[10]).toEqual({ kind: "value", re: "3.0", im: "0.0" });
    expect(out[11]!.kind).toBe("value");
    expect(re(11).slice(0, 60)).toBe(re(12).slice(0, 60));
  }, 60_000);
  it("G813: skips asinh and arctan on their imaginary-axis cuts within the noise (F487), keeps a value off the cuts", () => {
    // tan(arcsin 12) and tan(arcsin π) have real part 0 in exact maths (arcsin x = π/2 − i·acosh x for x > 1, and tan(π/2 − iy) = −i·coth y);
    // mpmath leaves about +4E-64 there at 60 digits, whose sign picks a side of the cut (Im < −1). Off the cuts: the principal
    // asinh z = ln(z + √(z²+1)) and arctan z = (i/2)·ln((i+z)/(i−z)) by another route (DLMF 4.37.16, 4.37.4 with the principal ln)
    const z = "mpc(0.5,2)";
    const iz = "sqrt(mpf('-1'))";
    const cases = [
      "asinh(TAN(ASIN(mpf('12'))))",
      "ATAN(TAN(ASIN(PI)))",
      `asinh(${z})`,
      `LN((${z})+(sqrt(((${z})*(${z}))+(mpf('1')))))`,
      `ATAN(${z})`,
      `((${iz})/(mpf('2')))*(LN(DIV((${iz})+(${z}),(${iz})-(${z}))))`,
      "asinh(mpc(0,0.5))", // on the imaginary axis, inside the cuts: a value (i·arcsin ½ = i·π/6)
    ];
    const out = oracleFor(cases.map((mp) => ({ latex: mp, mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    for (const o of out.slice(0, 2)) {
      expect(o).toMatchObject({ kind: "skip" });
      expect(o.kind === "skip" ? o.reason : "").toMatch(/on a branch cut within the noise/);
    }
    const part = (i: number): string[] => (out[i]!.kind === "value" ? [(out[i] as { re: string }).re.slice(0, 50), (out[i] as { im: string }).im.slice(0, 50)] : [out[i]!.kind]);
    expect(part(2)).toEqual(part(3));
    expect(part(4)).toEqual(part(5));
    expect(out[6]).toMatchObject({ kind: "value", re: "0.0" });
    expect(part(6)[1]!.slice(0, 20)).toBe("0.523598775598298873"); // π/6
  }, 60_000);
  it("G908: 0^z is 0 for Re z > 0, no value for Re z <= 0 with Im z != 0, a skip when Re z is round-off (nightly 347)", () => {
    // derived (venv, mpmath 1.3.0): mpf(0)**mpc(1.5707…, -2.2924…) is nan+nanj; the value is 0 for Re z > 0 and a pole for Re z <= 0 (G830f1:
    // home.yaml g830f1-zero-pow-1-plus-i 0, g830f1-keep-zero-pow-i and -minus-1-plus-i no value). ASIN(5) = π/2 − 2.29i, ACOS(6) = 2.48i.
    // Re z = √3·√3 − 3 is 0 in exact maths (Im ≠ 0) but round-off at the rung (mpmath, 60 digits): no side to take, a skip; Re z = 1e-60 is within 10^-(dps-10) too.
    const cases = [
      "POW(mpf('0'),ASIN(mpf('5')))",
      "POW(mpf('0'),(mpf('12'))+(ACOS(mpf('6'))))",
      "POW(mpf('0'),mpc('0','2'))",
      "POW(mpf('0'),mpc('-1','3'))",
      "POW(mpf('0'),mpf('3'))",
      "POW(mpf('0'),mpf('-1'))",
      "POW(mpf('0'),mpf('0'))",
      "((POW(mpf('0'),ASIN(mpf('5'))))*(mpf('7')))-(mpf('3'))",
      "POW(mpf('0'),mpc('1e-60','2'))",
      "POW(mpf('0'),((sqrt(mpf('3')))*(sqrt(mpf('3')))-(mpf('3')))+(ACOS(mpf('6'))))",
      "POW((mpf('0'))*(ASIN(mpf('5'))),ASIN(mpf('5')))", // the base is mpc(0,0): mpf(0)*mpc(…) is complex
    ];
    const out = oracleFor(cases.map((mp) => ({ latex: mp, mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    expect(out[0]).toEqual({ kind: "value", re: "0.0", im: "0.0" });
    expect(out[1]).toEqual({ kind: "value", re: "0.0", im: "0.0" });
    expect(out[2]).toEqual({ kind: "novalue" });
    expect(out[3]).toEqual({ kind: "novalue" });
    expect(out[4]).toEqual({ kind: "value", re: "0.0", im: "0.0" });
    expect(out[5]).toEqual({ kind: "novalue" });
    expect(out[6]).toMatchObject({ kind: "skip", reason: "0^0" });
    expect(out[7]).toEqual({ kind: "value", re: "-3.0", im: "0.0" });
    expect(out[10]).toEqual({ kind: "value", re: "0.0", im: "0.0" });
    for (const i of [8, 9]) {
      expect(out[i], cases[i]).toMatchObject({ kind: "skip" });
      expect(out[i]!.kind === "skip" ? out[i]!.reason : "").toMatch(/within the noise/);
    }
  }, 60_000);
  it("G908: a value past Python's 4300-digit string limit is a value, not no value (sinh(2.5^12/tanh 7!), nightly 347)", () => {
    // derived: mpmath at 60 digits, x = mpf('2.5')**12/tanh(5040), sinh(x) = 4.64827442436114168126102928481e+25885; tanh(7!) raises the rungs to about 4600 digits
    const mp = "sinh(DIV(POW(mpf('2.5'),mpf('12')),tanh(FACT(7))))";
    const out = oracleFor([{ latex: mp, mp, angle: "rad" as const, digits: 12 as const }], pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    expect(out[0]!.kind).toBe("value");
    const o = out[0]!;
    const re = o.kind === "value" ? o.re : "";
    expect(re.startsWith("4.64827442436114168126102928481")).toBe(true);
    expect(re.endsWith("e+25885")).toBe(true);
  }, 60_000);
  it("G162: skips a case past the oracle's digit cap with its reason, never judges it at fewer digits", () => {
    const out = oracleFor([{ latex: "x", mp: "((mpf('1'))-(COS(mpf('1e-2000'))))*(mpf('1e4000'))", angle: "rad", digits: 12 }], pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    expect(out[0]).toMatchObject({ kind: "skip" });
    expect(out[0]!.kind === "skip" ? out[0]!.reason : "").toMatch(/past the oracle's cap/);
  }, 60_000);
  it("G162: the oracle values the drawn cancellation trees (none skipped for digits)", () => {
    const cs = generateEdges(20261103, 400).filter((c) => /10\^\{-([4-9]\d|\d{3})\}|1\.0{39,}1|0\.9{40,}/.test(c.latex)).slice(0, 30);
    expect(cs.length).toBe(30);
    const out = oracleFor(cs.map((c) => ({ latex: c.latex, mp: c.mp, angle: "rad" as const, digits: 12 as const })), pythonFor(repo, mainCheckout), resolve(repo, "tools/probes/sweep/oracle.py"));
    for (const o of out) if (o.kind === "skip") expect(o.reason).not.toMatch(/digits|cap|oracle error/);
    expect(out.filter((o) => o.kind === "value").length).toBeGreaterThan(10);
  }, 120_000);
  it("leaves the gate's trees for seed 20261021 byte-identical (G326 wrote e as \\exponentialE; its control below holds the trees before)", () => {
    const h = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");
    expect(h(generate(20261021, 1000))).toBe("1452a2fcc5896d979f067fef991adc9dab127ccb81c908545927bdcd25406d39");
    expect(h(runsOf(20261021, 1000))).toBe("df26d42fcff7a461f9eb349d30e2a2c8f5b9f7247e3ae2fad67a9c5d5499ddca");
  });
});

// G326 (F213): since R67 the parser reads the letter e as the name e_, so a tree that wrote e as the letter was no number and never judged.
// The generators write e as the keys insert it (spec/keyboard.yaml, the eˣ key and the constant \exponentialE).
describe("sweep trees write e as the keys do (G326)", () => {
  const sha = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");
  /** A free name e_ in our parser's Giac text (Home mode); a refused tree has none. */
  const freeE = (latex: string): boolean => {
    try {
      return /\be_\b/.test(latexToGiac(latex));
    } catch {
      return false;
    }
  };
  /** The letter e outside a command name: what the parser reads as e_. */
  const letterE = /(^|[^\\a-zA-Z])e(?![a-zA-Z])/;
  const asLetter = <T extends { latex: string }>(cs: readonly T[]): T[] => cs.map((c) => ({ ...c, latex: c.latex.replaceAll("\\exponentialE", "e") }));
  const gateRuns = runsOf(20261021, 1000);
  const trees = {
    gate: gateRuns,
    view: generate(20261022, 100, { x: true, depth: 2 }),
    casback: generate(20261024, 30, { x: true, depth: 2 }),
    edges: generateEdges(20261028, 2000),
  };
  it("every tree of the gate's, the view sweep's, casback's and the edges' seeds parses without a free e_", () => {
    for (const [name, cs] of Object.entries(trees)) {
      expect([name, cs.filter((c) => freeE(c.latex)).map((c) => c.latex).slice(0, 3)]).toEqual([name, []]);
      expect([name, cs.filter((c) => letterE.test(c.latex)).map((c) => c.latex).slice(0, 3)]).toEqual([name, []]);
    }
  });
  it("writes exp as the eˣ key inserts it and the constant as \\exponentialE", () => {
    const spec = parseYaml(readFileSync(resolve(repo, "spec/keyboard.yaml"), "utf8")) as { keys: { id: string; shift?: { insert?: string } }[] };
    const key = spec.keys.find((k) => k.id === "ln")!.shift!.insert!;
    expect(key).toBe("\\exponentialE^{#0}");
    expect(PINNED[0]!.latex).toBe(key.replace("#0", "1.5ᴇ8"));
    expect(latexToGiac("\\exponentialE")).toBe("exp(1)");
    const all = Object.values(trees).flat();
    expect(all.some((c) => c.latex.includes(key.replace("#0}", "")))).toBe(true);
    expect(all.some((c) => /\\exponentialE(?!\^)/.test(c.latex) && c.mp.includes("E"))).toBe(true);
    // every exp( and every constant E of the mpmath side is an \exponentialE (the constant as a power base too)
    const count = (t: string, re: RegExp): number => [...t.matchAll(re)].length;
    for (const c of all) expect(count(c.latex, /\\exponentialE/g), c.latex).toBe(count(c.mp, /\bexp\(/g) + count(c.mp, /\bE\b/g));
  });
  it("the gate seed's runs that held e (313 of 1187, the 262 nonnumber verdicts among them) now parse as numbers", () => {
    expect(gateRuns).toHaveLength(1187);
    const withE = gateRuns.filter((r) => r.latex.includes("\\exponentialE"));
    expect(withE).toHaveLength(313);
    expect(withE.filter((r) => freeE(r.latex))).toHaveLength(0);
    expect(asLetter(withE).filter((r) => freeE(r.latex))).toHaveLength(313);
  });
  it("control: every other tree is byte-identical; with e written back as the letter the seeds give phase-1's trees", () => {
    expect(sha(asLetter(generate(20261021, 1000)))).toBe("417322a084096c09b9d053acc87d7a8894917157decd3214a92adbb3dd87b5c7");
    expect(sha(asLetter(runsOf(20261021, 1000)))).toBe("83330d8832e56c7f5f990ac3375bae90b13eb3cf4b27bacec094eecbd769cfba");
    expect(sha(asLetter(trees.view))).toBe("96781df693eff0101ca3a363c5885f3e55b93e905488f0ccc3721b10421efce3");
    expect(sha(asLetter(trees.casback))).toBe("4e6a9dc2cb06cefb7b8dda4728114ecabddb07ca791c3feb8f52d351bcdb12b5");
    // G307: family 0 takes its base as a power of π or e when its base draw is 3/4 or more, with no extra draw; G308 added the edge
    // class nearone (1 ± 1ᴇ-k·i); both move the edge trees from G326's on purpose (G307 alone: cf3ac887…, G308 alone: 6979cf15…);
    // G363 turns family 0's base draws of 7/8 or more into a power of ln 2, ln 3 or tanh 1, again with no extra draw (before: c93469ff…)
    expect(sha(asLetter(trees.edges))).toBe("a4bbbd1bdb03822685abfa93e33d9191eb0c0792f5a57cb6f722c47545cafca9");
  });
});

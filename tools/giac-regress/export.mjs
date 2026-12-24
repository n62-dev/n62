// SPDX-License-Identifier: GPL-3.0-or-later
// G89: our golden cases (tests/golden/home.yaml, precision.yaml) as a Giac regression file, in the shape of Giac's own
// check/intexp.cas: one line per case compares Giac's value with the expected one within half a unit of its last digit;
// failing lines are printed with a count at the end. Clean room: our cases only, source oracle or derived.
//   node tools/giac-regress/export.mjs      writes n62-check.cas, n62-known.cas, n62-patched.cas, and prints the counts
// The Giac text of a case is what Home evaluates for its input: the typed decimals as exact rationals
// (toExactLiterals, app/src/engine/homeEval.ts), at Digits = valuePrecision(digits) = max(40, digits + 10), in radians.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { KNOWN_RULES, KNOWN_IDS, KNOWN_LINES, PATCHED_IDS, CANCELS_IDS, WHOLE_TEXT_LEFT_OUT, knownReason, patchOf } from "./ids.mjs";

const here = new URL(".", import.meta.url);
const { toExactLiterals, ENGINE_DEFINITIONS, WORKER_DEFINITION_NAMES } = await import(new URL("../../app/src/engine/homeEval.ts", import.meta.url).href);
const YAML = createRequire(new URL("../../app/package.json", import.meta.url))("yaml");

const NUM = String.raw`\d+(?:\.\d+)?(?:E[+-]?\d+)?`;
const SHOWN = new RegExp(String.raw`^(?:(?<re>-?${NUM})(?:(?<sign>[+-])(?<imn>${NUM}\*)?i)?|(?<ineg>-)?(?<imo>${NUM}\*)?i)$`);

/** The parts of a shown number: [{ text, mark }] real part first; null when the text is not a number. */
function partsOf(text) {
  const m = typeof text === "string" ? SHOWN.exec(text) : null;
  if (!m) return null;
  const g = m.groups;
  if (g.re !== undefined) {
    const out = [{ mag: g.re.replace(/^-/, ""), neg: g.re.startsWith("-"), unit: "" }];
    if (g.sign) out.push({ mag: g.imn ? g.imn.slice(0, -1) : "1", neg: g.sign === "-", unit: "i", unitMag: !g.imn });
    return out;
  }
  return [{ mag: g.imo ? g.imo.slice(0, -1) : "1", neg: !!g.ineg, unit: "i", unitMag: !g.imo }];
}

/** An unsigned decimal text (`1.5E300`) as exact Giac text: `(15*10^299)`, `(981/10^2)`, or plain digits. */
function exactMagnitude(mag) {
  const [mant, exp = "0"] = mag.split("E");
  const [ip, fp = ""] = mant.split(".");
  const digits = (ip + fp).replace(/^0+(?=\d)/, "");
  const e = parseInt(exp, 10) - fp.length;
  if (e === 0) return digits;
  return e > 0 ? `(${digits}*10^${e})` : `(${digits}/10^${-e})`;
}

/** The shown number as exact Giac text: `11-2*i`, `-(5/10^1)-(5/10^1)*i`, `(1/10^5)`. */
export function expectedExact(text) {
  const parts = partsOf(text);
  if (!parts) throw new Error(`not a number: ${text}`);
  return parts
    .map((p, k) => {
      const mag = exactMagnitude(p.mag);
      const body = p.unit ? (p.unitMag ? "i" : `${mag}*i`) : mag;
      return `${p.neg ? "-" : k > 0 ? "+" : ""}${body}`;
    })
    .join("");
}

/** Half a unit of the last of `digits` significant digits of each non-zero part, as exact Giac text; a value of exactly
 *  0 is checked within 1/10^30 (the working precision is 40 digits or more). */
export function halfUnit(text, digits) {
  const halves = [];
  for (const p of partsOf(text)) {
    const [mant, exp = "0"] = p.mag.split("E");
    const [ip, fp = ""] = mant.split(".");
    const all = (ip + fp).replace(/^0+/, "");
    if (all === "" || /^0*$/.test(all)) continue;
    const lead = (ip + fp).length - (ip + fp).replace(/^0+/, "").length; // zeros before the first digit
    const e10 = parseInt(exp, 10) + ip.length - 1 - lead;
    const u = e10 - digits + 1; // the last digit's place value is 10^u; half of it is 5*10^(u-1)
    halves.push(u - 1 >= 0 ? `5*10^${u - 1}` : `5/10^${1 - u}`);
  }
  return halves.length ? halves.join("+") : "1/10^30";
}

const OUR_NAMES = new RegExp(`(?<![A-Za-z_0-9])(?:${[...Object.keys(ENGINE_DEFINITIONS), ...WORKER_DEFINITION_NAMES, "pasmedian", "paspercentile", "pasmod", "pas[a-z_0-9]*"].join("|")})\\(`);

/** True when the input gives approx or evalf a second argument (an explicit precision): Home raises that precision itself (G91), so the case tests our rewrite, not Giac. */
export function explicitPrecision(input) {
  for (const m of input.matchAll(/(?<![A-Za-z_0-9])(?:approx|evalf)\(/g)) {
    let depth = 1;
    for (let k = m.index + m[0].length; k < input.length && depth > 0; k++) {
      const ch = input[k];
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth--;
      else if (ch === "," && depth === 1) return true;
    }
  }
  return false;
}

/** The check line of a golden case, `{ comment, line }`, or `{ leftOut: reason }` when the case depends on our layer. */
export function caseLine(c, file) {
  if (c.source !== "oracle" && c.source !== "derived") return { leftOut: `source ${c.source} (only oracle and derived)` };
  if (c.kind !== undefined || c.status === "pending") return { leftOut: "CAS view or pending case (our layer)" };
  if (c.consts !== undefined || c.chips !== undefined) return { leftOut: "a constant held by name (our layer's constants table)" };
  if (c.input === undefined || c.before || c.beforeCas || c.beforeHome || c.steps || c.relaunch) return { leftOut: "entered as LaTeX or a sequence (our parser and session)" };
  const s = c.settings ?? {};
  if (Object.keys(s).some((k) => k !== "digits")) return { leftOut: "angle mode or other setting (our layer)" };
  if (OUR_NAMES.test(c.input)) return { leftOut: "uses our definitions (ENGINE_DEFINITIONS, pas…)" };
  if (c.budgetMs !== undefined || /size guard|time guard/.test(c.note ?? "")) return { leftOut: "size or time guard (our layer)" };
  if (c.oracle === `F('${c.input}')`) return { leftOut: "rounding text (our layer)" }; // the oracle is the typed input: only our display rounding is tested
  if (explicitPrecision(c.input)) return { leftOut: "approx or evalf with an explicit precision (Home's rewrite, G91)" };
  if (c.mark === "⚠" && /(?<![A-Za-z_0-9])int\(/.test(c.input) && !patchOf(c)) return { leftOut: "shown value from Home's numeric integration (G90), not Giac's answer" };
  // G111: Home shows the double of a function with no MPFR path (igamma), which Giac keeps unevaluated at Digits 40 (G848's controls: past 2x <= a+1)
  if (/^g(111|848)-/.test(c.id) && c.mark === "⚠" && /no MPFR path/.test(c.note ?? "")) return { leftOut: "a double of a function with no MPFR path (Home's value, G111)" };
  if (WHOLE_TEXT_LEFT_OUT.has(c.id)) return { leftOut: "over the 920 pc lines Giac parses as one text (G879)" };
  if (CANCELS_IDS.has(c.id)) return { leftOut: "an exact answer pc() cannot compare: its evalf at Digits 40 cancels (G122, G325f1) or it is too slow (G903f2)" };
  if (c.expect === undefined) return { leftOut: "mark only (no value)" };
  if (partsOf(c.expect) === null) return { leftOut: "not a number (refusal, text, list or truth value)" };
  const digits = file === "home.yaml" ? 12 : (s.digits ?? 12); // the home stage evaluates at 12 digits whatever settings.digits says
  const P = Math.max(40, digits + 10);
  return {
    comment: `// ${c.id} (${file}, ${c.source})`,
    line: `Digits:=${P}:; pc("${c.id}",\'(${toExactLiterals(c.input)})\',${expectedExact(c.expect)},${halfUnit(c.expect, digits)});`,
  };
}

// G322: each line starts at the host's epsilon (1e-12, flags.ts), as the app restores it: Giac's proot leaves 10^-Digits.
// Giac's value must be within the tolerance of the expected one (G113: an MPFR NaN, printed undef, is both <= and > tol, so both are tested;
// G118: another NaN, from abs(evalf(acos(pi)^2-e)) on stock at Digits 40, is <= tol and not > tol, so a difference that prints undef never passes); a failing line is printed, the count comes last.
const PREAMBLE = [
  'pasn:=0:; pasfail:=0:;',
  'pc(id,v,e,tol):={ local d,g,ok; epsilon:=1e-12; pasn:=pasn+1; ok:=0; try { g:=eval(v); d:=abs(evalf(g-e)); if (d<=tol && string(d)!="undef") { if (d>tol) { ok:=0; } else { ok:=1; } } } catch (err) { ok:=0; } if (ok==0) { pasfail:=pasfail+1; print("FAIL "+id); return 0; } return 1; }:;',
];

// The id registers (G374: ids.mjs), re-exported for the tests and the scripts that import them from here.
export { KNOWN_RULES, KNOWN_IDS, PATCHED_IDS, CANCELS_IDS, WHOLE_TEXT_LEFT_OUT, knownReason, patchOf };

function header(title) {
  return [
    "// SPDX-License-Identifier: GPL-3.0-or-later",
    `// ${title}`,
    "// Generated by tools/giac-regress/export.mjs from tests/golden/home.yaml and precision.yaml (N62, GPL-3.0-or-later).",
    "// Each line: Giac's value of the input (typed decimals as exact rationals, Digits 40 or more) against the expected value",
    "// within half a unit of its last digit. Expected values: mpmath (oracle) or by hand (derived); see the comment above a line.",
  ];
}

export function build(cases) {
  const check = [...header("N62 regression cases that hold on Giac: every line must pass."), ...PREAMBLE];
  const known = [...header("N62 cases Giac gets wrong today: every line must fail (each is a bug report)."), ...PREAMBLE];
  const leftOut = {};
  let nCheck = 0;
  let nKnown = KNOWN_LINES.length;
  let nPatched = 0;
  const patched = [...header("N62 cases that fail on stock giac_2.1.0-1 and pass with our patches: every line must pass on our build."), ...PREAMBLE];
  // Patch 0064 (G790, F475), written lines: a matrix product whose left factor holds only floats below 1e-12 (vecteur.cc mmult_atranb's
  // sparse loop and matrix_density tested entries with is_zero, an absolute 1e-12; the golden g790-* rows are matrices, which the export
  // leaves out). Stock gave the zero matrix at Digits 40. Expected values: the exact products (derived), at a tolerance far below the entries.
  // First in the file, before any case line: normal of a nested root (g340-normal-sqrt-cbrt2) leaves context0's epsilon at 1e-180 (F478,
  // docs/backlog.md), which pc()'s epsilon:=1e-12 does not reset, so the product's is_zero(…,context0) saw no fault (passed on phase-1).
  for (const [id, input, value, tol] of [
    ["g790-mmult-tiny-left-exact-01-40", "(approx([[10^-13,0],[0,10^-13]])*[[1,2],[3,4]])[0][1]", "2/10^13", "1/10^50"],
    ["g790-mmult-tiny-left-exact-11-40", "(approx([[10^-13,0],[0,10^-13]])*[[1,2],[3,4]])[1][1]", "4/10^13", "1/10^50"],
    ["g790-mmult-tiny-left-approx-00-40", "(approx([[10^-13,10^-13],[0,10^-13]])*approx([[1,2],[3,4]]))[0][0]", "4/10^13", "1/10^50"],
    ["g790-mmult-tiny-both-11-40", "(approx([[10^-13,0],[0,10^-13]])*approx([[10^-13,0],[0,10^-13]]))[1][1]", "1/10^26", "1/10^63"],
  ]) {
    patched.push("// patch 0064-mmult-tiny-float-factor.patch", `// ${id} (derived: the exact product)`, `Digits:=40:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0068 (G622, F436), written lines: the float row reduction under rank, rref, ker, det, inv and linsolve (vecteur.cc mrref,
  // linear_combination, is_blockmatrix, in_doublerref, mker; solve.cc _linsolve; misc.cc _rank; the golden g622-* rows are matrices
  // or Home's values at P). First in the file with the g790 lines, for the same reason (context0's epsilon, F478). Stock at Digits 15 and up kept a cancelled pivot (rank 0, rref the identity, ker []) and took entries
  // near 1e-13 for 0 at any Digits. Expected values: derived by hand (row 3 = 2*row 2 - row 1, rows 1 and 2 independent, so rank 2,
  // rref [[1,0,-1],[0,1,2],[0,0,0]] and the kernel the line through [1,-2,1]; N = [[1,2],[3,4]]/10^13 has det -2/10^26 and inverse
  // 10^13*[[-2,1],[3/2,-1/2]], so N.x = [1,1] at x = 10^13*[-1,1]); a size or a ratio where Giac's scale is its own.
  const M3 = "evalf([[1,2,3],[4,5,6],[7,8,9]])";
  const N2 = "evalf([[10^-13,2*10^-13],[3*10^-13,4*10^-13]])";
  for (const [id, digits, input, value, tol] of [
    ["g622-rank-evalf-123-15", 15, `rank(${M3})`, "2", "0"],
    ["g622-rank-evalf-123-40", 40, `rank(${M3})`, "2", "0"],
    ["g622-rref-evalf-123-02-40", 40, `rref(${M3})[0][2]`, "-1", "1/10^30"],
    ["g622-rref-evalf-123-12-40", 40, `rref(${M3})[1][2]`, "2", "1/10^30"],
    ["g622-rref-evalf-123-22-40", 40, `rref(${M3})[2][2]`, "0", "1/10^30"],
    ["g622-ker-evalf-123-size-40", 40, `size(ker(${M3}))`, "1", "0"],
    ["g622-ker-evalf-123-ratio01-40", 40, `ker(${M3})[0][1]/ker(${M3})[0][0]`, "-2", "1/10^30"],
    ["g622-ker-evalf-123-ratio21-40", 40, `ker(${M3})[0][2]/ker(${M3})[0][0]`, "1", "1/10^30"],
    ["g622-rank-evalf-near-singular-40", 40, "rank(evalf([[1,1],[1,1+10^-20]]))", "2", "0"],
    ["g622-rank-evalf-zero-line-40", 40, "rank(evalf([[0,0],[0,1]]))", "1", "0"],
    ["g622-det-evalf-tiny-40", 40, `det(${N2})`, "-2/10^26", "1/10^60"],
    ["g622-inv-evalf-tiny-01-40", 40, `inv(${N2})[0][1]`, "10^13", "1/10^20"],
    ["g622-inv-evalf-tiny-10-40", 40, `inv(${N2})[1][0]`, "15*10^12", "1/10^20"],
    ["g622-inv-evalf-tiny-01-12", 12, `inv(${N2})[0][1]`, "10^13", "10^3"],
    ["g622-det-evalf-tiny-12", 12, `det(${N2})`, "-2/10^26", "1/10^36"],
    ["g622-linsolve-evalf-tiny-0-40", 40, `linsolve(${N2},[1,1])[0]`, "-10^13", "1/10^20"],
    ["g622-linsolve-evalf-tiny-0-12", 12, `linsolve(${N2},[1,1])[0]`, "-10^13", "10^3"],
    // F479 (G622f2): mrref's det-only path returned the first block's det alone when is_zero took it for 0 (2e-13 here)
    ["g622-det-evalf-diag-tiny-40", 40, "det(evalf([[2*10^-13,0],[0,3*10^-13]]))", "6/10^26", "1/10^60"],
    ["g622-det-evalf-diag-tiny-12", 12, "det(evalf([[2*10^-13,0],[0,3*10^-13]]))", "6/10^26", "1/10^36"],
  ]) {
    patched.push("// patch 0068-float-rref-cancelled-pivot.patch", `// ${id} (derived)`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  for (const [file, c] of cases) {
    const r = caseLine(c, file);
    if ("leftOut" in r) {
      leftOut[r.leftOut] = (leftOut[r.leftOut] ?? 0) + 1;
    } else if (patchOf(c)) {
      patched.push(`// patch ${patchOf(c)}`, r.comment, r.line);
      nPatched++;
    } else if (knownReason(c.id)) {
      known.push(`${r.comment}: ${knownReason(c.id)}`, r.line);
      nKnown++;
    } else {
      check.push(r.comment, r.line);
      nCheck++;
    }
  }
  // G793f1 control, a written line: patch 0065 leaves a float argument as Giac has it (Home and CAS send a typed 4.0 as the exact 4);
  // at Digits 12, a double: at Digits 40 Giac takes gcd(-6,4.0) = 1 for an MPFR 4.0, so -24.0, a fault of its own (G793f1 report)
  check.push("// g793f1-keep-lcm-neg6-float4 (derived: Giac's own value, unchanged by patch 0065; at Digits 12, a double)", 'Digits:=12:; pc("g793f1-keep-lcm-neg6-float4",\'when(string(lcm(-6,approx(4)))=="-12.0",1,0)\',1,1/10^30);');
  nCheck++;
  // G149 fix round 2, tests/golden/precision.yaml g149-cas-keep-* (the CAS view's exact forms, which no value line reaches): with
  // complex mode off a negative real base with s = 1 lies on the side where patch 0025's rule holds (im(s*ln(b)) = pi), so Giac's forms
  // stay (round 1 kept the powers as typed); Digits 40, the CAS view's precision, where the double of (-pi)^3 has a rounding imaginary
  // part. Raw Giac prints acosh(-2) as ln(-2+sqrt(-2+1)*sqrt(-2-1)), which the CAS view's regroup shows as ln(-sqrt(3)-2) (round 1:
  // ln(-2+(-2+1)^(1/2)*(-2-1)^(1/2))). A patched line (G865): stock fails it, and the forms first all hold with patch 0018.
  // G149f1: s = 1 keeps the rule for any base (arg b lies in (-pi,pi]), so sqrt(acosh(-1/2)^2), (-1-i/10^20)^(1/2) and the root in
  // asinh(-10^300) stay sqrt (G149's fix round 2 printed them as ^(1/2)); Giac prints 10^300 in full.
  const E300 = `1${"0".repeat(300)}`;
  patched.push(
    "// patch 0018-pow-of-pow-branch.patch",
    "// g149-cas-keep-forms (precision.yaml g149-cas-keep-acosh-neg2, g149-cas-keep-ln-neg-pi-pow-3/2, g149-cas-keep-sqrt-neg-pi-cubed, g149f1-cas-keep-*, derived)",
    `Digits:=40:; pc("g149-cas-keep-forms",'when(string(acosh(-2))=="ln(-2+sqrt(-2+1)*sqrt(-2-1))" and string(ln((-pi)^(3/2)))=="ln(-sqrt(-pi)*pi)" and string(sqrt((-pi)^3))=="sqrt((-pi)^3)" and string(sqrt(acosh(-1/2)^2))=="sqrt(ln(-1/2+sqrt(-1/2+1)*sqrt(-1/2-1))^2)" and string((-1-i/10^20)^(1/2))=="sqrt((-100000000000000000000-i)/100000000000000000000)" and string(asinh(-10^300))=="-ln(${E300}+sqrt((-${E300})^2+1))",1,0)',1,1/10^30);`,
  );
  nPatched++;
  // Patch 0006 (G96), tests/golden/bench.yaml g96-cas-im-2sqrt: im(2*sqrt(x)) with x free is 2*im(sqrt(x)); at x=-1 it is 2 (stock Giac: 0).
  patched.push("// patch 0006-reim-root-of-unknown-sign.patch", "// g96-cas-im-2sqrt (bench.yaml, derived)", 'Digits:=40:; pc("g96-cas-im-2sqrt",\'subst(im(2*sqrt(x)),x,-1)\',2,1/10^30);');
  nPatched++;
  // Patch 0017 (G131), tests/golden/precision.yaml g120-acos-overflow-times-sqrt-neg2-12 (a refusal, so no value line): an MPFR NaN times a
  // complex number stays a NaN (stock Giac: the complex number, 1.41421356237*i, since is_one held for the NaN).
  patched.push("// patch 0017-mpfr-nan-not-zero.patch", "// g131-nan-times-complex (precision.yaml g120-acos-overflow-times-sqrt-neg2-12, derived)", 'Digits:=40:; pc("g131-nan-times-complex",\'when(string(evalf(acos(9007199254740993^9007199254740993)*sqrt(-2)))=="undef",1,0)\',1,1/10^30);');
  nPatched++;
  // Patch 0024 (G140), tests/golden home.yaml g140-gamma-1+i-12 and precision.yaml g140-gamma-1+i-30 (Home's double fallback,
  // which no golden line at Digits 40 reaches): evalf of Gamma(1+i) at Digits 14 is the complex double (stock Giac: Gamma(1.0+i)
  // left unevaluated, its overflow test z/z!=1 having sent it to 30 digits, where Gamma has no complex MPFR path). Expected
  // value: mpmath, gamma(1+1j) = 0.4980156681183560427136911174622-0.1549498283018106851249551304839j; a double's tolerance.
  // G169, patch 0038: a list as x gives one value per element; stock Giac keeps the list inside erf, UTPC, Beta or ugamma, so element [k] of that expression is an error
  for (const [id, expr, value, tol] of [
    ["g169-normald-cdf-list-0", "normald_cdf(0,1,list[1/2,3/2])[0]", "691462461274/10^12", "5/10^13"],
    ["g169-normald-cdf-list-1", "normald_cdf(0,1,list[1/2,3/2])[1]", "933192798731/10^12", "5/10^13"],
    ["g169-student-cdf-list-1", "student_cdf(3,list[1/2,3/2])[1]", "884708067378/10^12", "5/10^13"],
    ["g169-chisquare-cdf-list-1", "chisquare_cdf(2,list[1,2])[1]", "632120558829/10^12", "5/10^13"],
    ["g169-fisher-cdf-list-1", "fisher_cdf(2,3,list[1,2])[1]", "719434141125/10^12", "5/10^13"],
    ["g169-poisson-cdf-list-1", "poisson_cdf(2,list[1,2])[1]", "676676416183/10^12", "5/10^13"],
    ["g169-negbinomial-icdf-list-1", "negbinomial_icdf(3,1/2,list[1/5,7/10])[1]", "4", "1/10^30"],
  ]) {
    patched.push("// patch 0038-list-x-per-element.patch", `// ${id} (home.yaml g169-*, oracle)`, `Digits:=40:; pc("${id}",'${expr}',${value},${tol});`);
    nPatched++;
  }
  patched.push("// patch 0024-evalf-complex-double-workaround.patch", "// g140-evalf-gamma-1+i-14 (home.yaml g140-gamma-1+i-12, oracle)", 'Digits:=14:; pc("g140-evalf-gamma-1+i-14",\'evalf(Gamma(1+i))\',(4980156681183560427/10^19)-(1549498283018106851/10^19)*i,1/10^13);');
  nPatched++;
  // Patch 0030 (G152), tests/golden/precision.yaml g152-cas-evalf-sqrt-neg-pi-12 and -30, g152-cas-evalf-neg-pi-pow-3/2-12 (CAS rows):
  // the real part of a negative float to a float power k+1/2 is exactly 0 (stock Giac: 4.1e-41 at Digits 40 for sqrt(-pi), 9.6e-15
  // at Digits 14), which pc()'s tolerance on both parts would let through, so the lines test re(...)==0 (derived: (-pi)^(1/2) = i*sqrt(pi)).
  for (const [id, d, expr] of [["g152-evalf-sqrt-neg-pi-re-40", 40, "sqrt(-pi)"], ["g152-evalf-neg-pi-pow-3/2-re-40", 40, "(-pi)^(3/2)"], ["g152-evalf-sqrt-neg-pi-re-14", 14, "sqrt(-pi)"]]) {
    patched.push("// patch 0030-pow-half-odd-negative-float.patch", `// ${id} (precision.yaml g152-cas-*, derived)`, `Digits:=${d}:; pc("${id}",'when(re(evalf(${expr}))==0,1,0)',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0028 (G157), tests/golden/precision.yaml g157-trunc-x, g157-cas-trunc-x-minus-floor-x, g157-cas-trunc-neg-x, g157-cas-trunc-x-1
  // and g157-cas-stored-trunc-name (texts, which no value line reaches): trunc of a free name stays trunc, in both forms, and a
  // stored trunc(y) reads -1 once y = -13/10 (stock Giac: floor(x), 0, floor(-x), 0.1*floor(10.0*x), and -2).
  patched.push(
    "// patch 0028-trunc-toward-zero.patch",
    "// g157-trunc-name-forms (precision.yaml g157-trunc-x, g157-cas-trunc-x-minus-floor-x, g157-cas-trunc-neg-x, g157-cas-trunc-x-1, g157-cas-stored-trunc-name-eval, derived)",
    `Digits:=40:; purge(x):; pc("g157-trunc-name-forms",'when(string(trunc(x))=="trunc(x)" and string(trunc(x)-floor(x))=="trunc(x)-floor(x)" and string(trunc(-x))=="trunc(-x)" and string(trunc(x,1))=="trunc(x,1)",1,0)',1,1/10^30);`,
    "// patch 0028-trunc-toward-zero.patch",
    "// g157-stored-trunc-name (precision.yaml g157-stored-trunc-name, g157-cas-stored-trunc-name-eval, derived)",
    `Digits:=40:; purge(gr157,yr157):; gr157:=trunc(yr157):; yr157:=-13/10:; pc("g157-stored-trunc-name",'eval(gr157)',-1,1/10^30);`,
  );
  nPatched += 2;
  // Patch 0019 (G135), raw Giac (no golden case reaches these: the app keeps Giac in radians, G46, and its angle rule puts
  // /pasdeg inside a typed quote(atan(2*i))): the cos rule at a quoted atan(2*i), and atan's DEG and GRAD branch at angle_radian:=0
  // and :=2: atan(2*i) = (pi/2+i*ln(3)/2)*180/pi, *200/pi, and cos(atan(2*i)) = -i/sqrt(3) in either (mpmath, 60 digits:
  // atan(2j)*180/pi = 90+31.47292373094538001977241539068588825237j, *200/pi = 100+34.96991525660597779974712821187320916930j,
  // cos(atan(2j)) = -0.57735026918962576450914878050195745564760j). Stock Giac keeps atan(2*i), whose evalf is -90+31.47…*i
  // (DEG), and its cos rule gives i/sqrt(3). Giac's DEG and GRAD cos of a complex argument works in a double at any Digits
  // (cos(60+i) at Digits 40: 0.50007615628813-0.015115762095421*i, stock too), so the cos lines take 1/10^12; stock's
  // i/sqrt(3) is 1.15 away. They run last; the line after them sets radians again.
  const negInvSqrt3 = "-(57735026918962576450914878050195745564760/10^41)*i";
  patched.push("// patch 0019-atan-exact-cut.patch", "// g135-cos-quote-atan-2i (derived: cos(atan(2*i)) = 1/sqrt(-3) = -i/sqrt(3))", `Digits:=40:; pc("g135-cos-quote-atan-2i",'cos(quote(atan(2*i)))',${negInvSqrt3},1/10^35);`);
  nPatched++;
  // Patch 0040 (G186), tests/golden/precision.yaml g186-* (LaTeX rows, which the export leaves out): prog.cc's simplifier, which sign()
  // reaches through sturmsign for a value whose double is not finite, ends for an integer base past the double range. A stock wasm build
  // never returns on these lines (its loop is deaf to the clock: run.mjs on a stock engine stops here); a native x86 build reads
  // int(inf) as INT_MIN and skips the loop.
  patched.push(
    "// patch 0040-simplifier-root-huge-base.patch",
    "// g186-simplify-sqrt-1e330+7 (derived: no square factor that trial division finds, so the root stays as it is)",
    `Digits:=40:; pc("g186-simplify-sqrt-1e330+7",'simplify(sqrt(10^330+7))',sqrt(10^330+7),1/10^30);`,
    "// patch 0040-simplifier-root-huge-base.patch",
    "// g186-abs-cos-acosh-1e-300-30 (precision.yaml, oracle)",
    `Digits:=40:; pc("g186-abs-cos-acosh-1e-300-30",'(abs(cos(pi/10^7)+acosh(1/10^300)))',186209588911856012363779923385/10^29,5/10^30);`,
  );
  nPatched += 2;
  // Patch 0041 (G187), written lines (the golden g187-* rows are LaTeX, and Home refuses them before Giac's normal now): gen.cc pow
  // of a double base to an integer double exponent past the int range, and normal of a power whose exponent's double is such an
  // integer (algnum_convert's has_evalf). Derived: 3^(-10^10) = 10^(-4.77E9), below the smallest double, so C's pow gives 0;
  // pi^(sqrt(2)-10^16) = 10^(-4.97E15), below MPFR's smallest at Digits 40, so its evalf is 0. A stock wasm build overflows the stack
  // on both (run.mjs counts the trap as a failed line and goes on in a fresh engine).
  patched.push(
    "// patch 0041-pow-double-exponent-int-range.patch",
    "// g187-pow-double-3-neg-1e10 (derived: 10^(-4.77E9) is 0 in a double)",
    `Digits:=40:; pc("g187-pow-double-3-neg-1e10",'3.0^(-1e10)',0,1/10^30);`,
    "// patch 0041-pow-double-exponent-int-range.patch",
    "// g187-normal-pi-pow-sqrt2-1e16 (derived: 10^(-4.97E15), MPFR's 0 at Digits 40)",
    `Digits:=40:; pc("g187-normal-pi-pow-sqrt2-1e16",'normal(pi^(sqrt(2)-10^16))',0,1/10^30);`,
  );
  nPatched += 2;
  // Patch 0042 (G170), a written line (the golden g170-cas-* rows are texts; tests/engine/ilaplace-vars-test.ts reads the entries'
  // bytes): signalprocessing.cc ilaplace2 stored an assumption on a local name that dies when it returns, so each ilaplace left one
  // more entry in VARS(), under a freed name (derived: an ilaplace stores nothing the user asked for, so VARS() keeps its size).
  patched.push(
    "// patch 0042-ilaplace-assumed-name-purged.patch",
    "// g170-ilaplace-vars-size (derived: ilaplace stores no name, so VARS() keeps its size)",
    `Digits:=40:; purge(x):; pasv170:=0:; pasv170:=size(VARS()):; ilaplace(1/(x^2+1)):; ilaplace(1/(s^2+1),s,t):; pc("g170-ilaplace-vars-size",'size(VARS())-pasv170',0,1/10^30);`,
  );
  nPatched++;
  // Patch 0043 (G322), written lines (the golden rows are lists): solve dropped the real root of a cubic at Digits > 14. Counts
  // derived (nops(realroot(p)): 1, 1, 2, 1, 1), roots by mpmath (findroot, 80 digits); stock Giac gives [] (or [1]) on each.
  const ROOT_X3_2X_5 = "20945514815423265914823865405793029638573061056282391803041/10^58";
  const ROOT_X3_X_1 = "13247179572447460259609088544780973407344040569017333645340/10^58";
  for (const [id, digits, input, value, tol] of [
    ["g322-size-solve-x3-2x-5-60", 60, "size(solve(x^3-2*x-5=0,x))", "1", "1/10^30"],
    ["g322-solve-x3-2x-5-60", 60, "solve(x^3-2*x-5=0,x)[0]", ROOT_X3_2X_5, "1/10^55"],
    ["g322-solve-x3-x-1-40", 40, "solve(x^3-x-1=0,x)[0]", ROOT_X3_X_1, "1/10^35"],
    ["g322-size-solve-x-1-times-x3-x-1-40", 40, "size(solve((x-1)*(x^3-x-1)=0,x))", "2", "1/10^30"],
    ["g322-size-zeros-x3-x-1-40", 40, "size(zeros(x^3-x-1,x))", "1", "1/10^30"],
    ["g322-size-solve-x3-2x-5-gt-60", 60, "size(solve(x^3-2*x-5>0,x))", "1", "1/10^30"],
  ]) {
    patched.push("// patch 0043-solve-ckrange-imag-noise.patch", `// ${id} (${value.includes("/") ? "oracle: mpmath findroot" : "derived: nops(realroot(p))"})`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0043 (G364), written lines: x^3-3*x+2+10^-t has one real root, -2-10^-t/9-…, and the pair 1 +- sqrt(10^-t/3)*i
  // (mpmath polyroots at 200 and 300 digits agree); its Cardano rootofs (t <= 25) are ill-conditioned, so the double test
  // of cubic_real_roots did not separate the pair and solve gave three roots, two of them no roots (0.99999997, 1.00000003 for
  // t = 22 at Digits 12). Counts derived (nops(realroot(p)) = 1); each t once in the file order (proot caches the roots of
  // a polynomial, so a t met before at other Digits can hide the fault: t = 16 at Digits 30 after Digits 25).
  for (const [id, digits, input, value, tol] of [
    ["g364-size-solve-x3-3x+2+1e-15-12", 12, "size(solve(x^3-3*x+2+10^-15=0,x))", "1", "1/10^30"],
    ["g364-size-solve-x3-3x+2+1e-22-12", 12, "size(solve(x^3-3*x+2+10^-22=0,x))", "1", "1/10^30"],
    ["g364-solve-x3-3x+2+1e-22-12", 12, "max(abs(solve(x^3-3*x+2+10^-22=0,x)-[-20000000000000000000000111111111111111111111110288/10^49]))", "0", "1/10^11"],
    ["g364-size-solve-x3-3x+2+1e-23-15", 15, "size(solve(x^3-3*x+2+10^-23=0,x))", "1", "1/10^30"],
    ["g364-size-solve-x3-3x+2+1e-20-20", 20, "size(solve(x^3-3*x+2+10^-20=0,x))", "1", "1/10^30"],
    ["g364-size-solve-x3-3x+2+1e-25-20", 20, "size(solve(x^3-3*x+2+10^-25=0,x))", "1", "1/10^30"],
  ]) {
    patched.push("// patch 0043-solve-ckrange-imag-noise.patch", `// ${id} (${input.startsWith("max") ? "oracle: mpmath polyroots, the root -2-1.1E-23; Giac's vector minus pads a list of three, which fails" : "derived: nops(realroot(p))"})`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  const G359_PATCH = "0050-proot-huge-coefficients.patch";
  // Patch 0050 (G359), written lines (the golden g359-* Home rows are lists): a cubic with a 10^-30 term trapped the engine
  // (RuntimeError: unreachable) at Digits 12. Roots by mpmath (polyroots, 60 and 90 digits agree); counts derived (nops(realroot(p))).
  for (const [id, digits, input, value, tol] of [
    ["g359-solve-x3-x-1-1e-30-12", 12, "solve(x^3-x-1-10^-30=0,x)[0]", "13247179572447460259609088544783318275/10^37", "1/10^11"],
    ["g359-solve-x3-x-1-1e-30-40", 40, "solve(x^3-x-1-10^-30=0,x)[0]", "13247179572447460259609088544783318275003919941919/10^49", "1/10^35"],
    ["g359-solve-x3-3x+2+1e-30-40", 40, "solve(x^3-3*x+2+10^-30=0,x)[0]", "-20000000000000000000000000000001111111111111111111/10^49", "1/10^35"],
    ["g359-size-solve-x3-3x+2+1e-30-12", 12, "size(solve(x^3-3*x+2+10^-30=0,x))", "1", "1/10^30"],
    ["g359-size-csolve-x3-x-1-1e-30-12", 12, "size(csolve(x^3-x-1-10^-30=0,x))", "3", "1/10^30"],
    // G364 (night review 2026-11-14, vg-2): the 10^-80 form gave three roots at Digits 30 and 40 before G359 took it to realroot
    ["g364-size-solve-x3-3x+2+1e-80-12", 12, "size(solve(x^3-3*x+2+10^-80=0,x))", "1", "1/10^30"],
    ["g364-size-solve-x3-3x+2+1e-80-30", 30, "size(solve(x^3-3*x+2+10^-80=0,x))", "1", "1/10^30"],
    // G405 (night review 2026-11-16, vg-2, be-3): the minus sign, three real roots, two 1 -+ 5.7735E-16 apart, were one root
    // (protect_sort and comprim: == of two reals is an absolute 1e-12); the quintic takes Giac's own realroot path, the same merge
    ["g405-size-solve-x3-3x+2-1e-30-12", 12, "size(solve(x^3-3*x+2-10^-30=0,x))", "3", "1/10^30"],
    ["g405-size-solve-x3-3x+2-1e-30-40", 40, "size(solve(x^3-3*x+2-10^-30=0,x))", "3", "1/10^30"],
    ["g405-solve-x3-3x+2-1e-30-third-40", 40, "solve(x^3-3*x+2-10^-30=0,x)[2]", "10000000000000005773502691896257089535932249464153/10^49", "1/10^35"],
    ["g405-size-solve-x5-5x+4-1e-30-12", 12, "size(solve(x^5-5*x+4-10^-30=0,x))", "3", "1/10^30"],
    ["g405-size-solve-x3-5x2+7x-3+1e-60-40", 40, "size(solve(x^3-5*x^2+7*x-3+10^-60=0,x))", "3", "1/10^30"],
  ]) {
    patched.push(`// patch ${G359_PATCH}`, `// ${id} (${value.includes("/") ? "oracle: mpmath polyroots" : "derived: nops(realroot(p)), or the degree for three distinct roots"})`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // G359f1: evalf of a rootof whose minimal polynomial passes the double range is an error or -10^-400, never another number
  // (it was 1.27E392 at Digits 15 and 3.1E385 at 30: select_root now checks proot's roots against the polynomial). Before the
  // proot lines: proot caches its roots, and a cached right answer hid the fault.
  for (const digits of [15, 20, 30]) {
    const id = `g359-rootof-1e400-error-or-right-${digits}`;
    patched.push(`// patch ${G359_PATCH}`, `// ${id} (oracle: mpmath findroot, -10^-400; an error passes)`, `Digits:=${digits}:; pasr:=0:; try { pasr:=when(abs(10^400*evalf(rootof([1,0],[1,0,10^400,1]))+1)<1/10^10,1,0); } catch (err) { pasr:=1; }:; pc("${id}",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // G359f1: proot itself (vecteur.cc's clamp; it trapped at any Digits) and csolve's pair 1 +- 5.7735E-16*i (merged into 1 by a
  // complex double sum; at Digits 40 the parts of complexroot's double box: scaled, so a double's rounding cannot pass). Values
  // mpmath (findroot at 1300 digits: the root is -10^-400*(1-10^-1200); polyroots at 80 and 120 digits agree on the pair);
  // sizes derived (three distinct roots).
  for (const [id, digits, input, value, tol] of [
    ["g359-proot-1e400-real-12", 12, "10^400*min(re(proot([1,0,10^400,1])))", "-1", "1/10^10"],
    ["g359-proot-1e400-real-40", 40, "10^400*min(re(proot([1,0,10^400,1])))", "-1", "1/10^35"],
    ["g359-size-proot-1e400-12", 12, "size(proot([1,0,10^400,1]))", "3", "1/10^30"],
    ["g359-size-proot-1e400-40", 40, "size(proot([1,0,10^400,1]))", "3", "1/10^30"],
    ["g359-size-csolve-x3-3x+2+1e-30-12", 12, "size(csolve(x^3-3*x+2+10^-30=0,x))", "3", "1/10^30"],
    ["g359-csolve-x3-3x+2+1e-30-re-40", 40, "10^31*(max(re(csolve(x^3-3*x+2+10^-30=0,x)))-1)", "5555555555555555556/10^19", "1/10^7"],
    ["g359-csolve-x3-3x+2+1e-30-im-40", 40, "10^16*max(im(csolve(x^3-3*x+2+10^-30=0,x)))", "57735026918962576450914878050194409105803717659965/10^49", "1/10^37"],
  ]) {
    patched.push(`// patch ${G359_PATCH}`, `// ${id} (${value.includes("/") || value === "-1" ? "oracle: mpmath" : "derived: three distinct roots"})`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0047 (G331, F214), written lines (the golden g331-evalf-* Home rows are patched lines through PATCHED_IDS): subst.cc tsimplify_common went on with an undef
  // ln argument, so decompose overflowed the stack (F214) or expanded_ln looped until the clock. Values mpmath (r20); F214's is past MPFR's range.
  for (const [id, input, value, tol] of [
    ["g331-simplify-sqrt-ln-nested-root", "simplify(sqrt(ln(1+sqrt(1+2^(1/3)))))", "957920253118554998403493714904/10^30", "1/10^29"],
    ["g331-simplify-asinh-cbrt2-pow-pi", "simplify(asinh(2^(1/3))^pi)", "117886883625147806170303369803/10^29", "1/10^29"],
    ["g331-simplify-f214-answers", "when(size(string(simplify((asinh(surd(1/2,3)))^((pi/2+1/1000)^(90001/1000/(pi/2+1/1000000))))))>0,1,0)", "1", "1/10^30"],
  ]) {
    patched.push("// patch 0047-tsimplify-ln-undef-arg.patch", `// ${id} (${value === "1" ? "derived: it answers" : "oracle: mpmath, r20"})`, `Digits:=40:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0048 (G308), written lines: gen.cc is_one of a complex took an imaginary part within epsilon (1e-12) for 0, so pow
  // returned the base of 1+eps*i and operator_times the other factor. The golden g308-* Home rows pass on stock here (pc()'s
  // tolerance is the real part's half unit, 5E-12), so these lines test the imaginary part at Digits 40 (and the double at 12).
  for (const [id, digits, input, value, tol] of [
    ["g308-pow-1e-15-third-40", 40, "(1+i/10^15)^(1/3)", "100000000000000000000000000000011111111111/10^41+333333333333333333333333333333271604938/10^54*i", "1/10^38"],
    ["g308-pow-1e-15-pi-40", 40, "(1+i/10^15)^pi", "999999999999999999999999999996635994126/10^39+314159265358979323846264338327822277607/10^53*i", "1/10^38"],
    ["g308-pow-1e-20-two-thirds-40", 40, "(1+i/10^20)^(2/3)", "1+666666666666666666666666666666666666667/10^59*i", "1/10^38"],
    ["g308-pow-1e-12-third-12", 12, "(1+i/10^12)^(1/3)", "1+333333333333333/10^27*i", "1/10^14"],
    ["g308-times-x-1e-15-40", 40, "subst(evalf(1+i/10^15)*x,x,3)", "3+3/10^15*i", "1/10^35"],
  ]) {
    patched.push("// patch 0048-complex-is-one-exact.patch", `// ${id} (${id.startsWith("g308-times") ? "derived: (1+i/10^15)*3" : "oracle: mpmath"})`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0054 (G617), written line: the exact sum is the closed form 1-pi^2/12 (normal of the difference is 0; stock gives pi^2/12-1,
  // a difference of pi^2/6-2)
  patched.push("// patch 0054-alternating-sum-start.patch", "// g617-normal-sum-alt-sq-from-2 (derived: sum((-1)^k/k^2,k,1,inf) = -pi^2/12 less the term k = 1)", 'Digits:=40:; pc("g617-normal-sum-alt-sq-from-2",\'normal(sum((-1)^k/k^2,k,2,inf)-(1-pi^2/12))\',0,1/10^30);');
  nPatched++;
  // Patch 0057 (G398), written line: a name assumed negative keeps ln(1/y) (sign(y) = -1 reads the assumption), so a later subst
  // gives ln(-1/2) = -ln(2)+pi*i, the principal value; stock rewrote ln(1/y) as -ln(y), -ln(-2) = -ln(2)-pi*i
  patched.push("// patch 0057-ln-sqrt-inv-negative-real.patch", "// g398-assumed-neg-ln-inv (derived: ln(-1/2) = -ln(2)+i*pi)", 'assume(g398y<0):; Digits:=40:; pc("g398-assumed-neg-ln-inv",\'subst(ln(1/g398y),g398y=-2)\',-ln(2)+pi*i,1/10^35);'); // g398y is used by this line only, so its assumption stays
  nPatched++;
  // Patch 0057 (G783), written lines: a function whose body is evaluated when it is defined (unapply; the golden g783-unapply-* rows
  // define it in a step before, which the export leaves out) keeps 1/x, so at -2 the principal value; stock stored (x)->1/sqrt(x) and
  // (x)->-ln(x), the conjugates
  patched.push("// patch 0057-ln-sqrt-inv-negative-real.patch", "// g783-unapply-sqrt-inv-at-neg2 (derived: sqrt(-1/2) = i/sqrt(2))", 'Digits:=40:; pc("g783-unapply-sqrt-inv-at-neg2",\'(unapply(sqrt(1/x),x))(-2)\',i/sqrt(2),1/10^35);');
  patched.push("// patch 0057-ln-sqrt-inv-negative-real.patch", "// g783-unapply-ln-inv-at-neg2 (derived: ln(-1/2) = -ln(2)+i*pi)", 'Digits:=40:; pc("g783-unapply-ln-inv-at-neg2",\'(unapply(ln(1/x),x))(-2)\',-ln(2)+pi*i,1/10^35);');
  nPatched += 2;
  // Patch 0058 (G786), written lines: the forms the golden rows leave out (a list result, a matrix, a typed decimal beside integers);
  // expected values are Giac's own at Digits 12 (quartiles([3/2,-2,7,13/4,1/2,4]) = [[-2],[1/2],[3/2],[4],[7]], the column medians [2,5])
  for (const [id, input, value, why] of [
    ["g786-quartiles-evalf-list-20", "l2norm(quartiles(evalf([3/2,-2,7,13/4,1/2,4]))-[[-2],[1/2],[3/2],[4],[7]])", "0", "Giac at Digits 12: [[-2.0],[0.5],[1.5],[4.0],[7.0]]"],
    ["g786-median-evalf-matrix-20", "l2norm(median(evalf([[1,5],[3,2],[2,8]]))-[2,5])", "0", "Giac at Digits 12: [2.0,5.0], each column's median"],
    ["g786-quartile1-decimal-beside-integers-20", "quartile1([1.5,-2,7,3.25,0.5,4])", "1/2", "sorted -2, 0.5, 1.5, 3.25, 4, 7: the second; a typed 0.5 is MPFR at Digits 20, the integers doubles"],
  ]) {
    patched.push("// patch 0058-ascsort-mpfr-elements.patch", `// ${id} (derived: ${why})`, `Digits:=20:; pc("${id}",'${input}',${value},1/10^15);`);
    nPatched++;
  }
  // Patch 0058 (G786f1, F473), written lines: an element with no real value (a complex; a name in a matrix) is refused by each caller
  // of ascsort, list and matrix forms (stock sorted it as 0: median([1+i,2+i,3+i]) = 0.0, quartile1([1,2,3,4,5,6+i]) = 1.0,
  // median([1,2,3+i]) = 1.0). A line passes when the input is an error (pasr 1); stock answers a number (pasr stays 0).
  const g786f1 = [["median-all-complex", "median([1+i,2+i,3+i])"], ["quartile1-complex-sixth", "quartile1([1,2,3,4,5,6+i])"], ["median-name-in-matrix", "median([[1,2],[3,g786fx],[5,6]])"], ["median-float-complex-30", "median(evalf([1+i,2+i,3+i]))"]];
  for (const f of ["median", "quartile1", "quartile3", "quantile", "quartiles"]) for (const [form, data] of [["list", "[1,2,3+i]"], ["matrix", "[[1,2],[3,i],[5,6]]"]]) g786f1.push([`${f}-complex-${form}`, `${f}(${data}${f === "quantile" ? ",1/2" : ""})`]);
  for (const [k, input] of g786f1) {
    patched.push("// patch 0058-ascsort-mpfr-elements.patch", `// g786f1-${k}-refused (derived: no order on a value that is not real, decisions.md "A complex element in median and the quartiles")`, `Digits:=${k.endsWith("-30") ? 30 : 40}:; pasr:=0:; try { ${input}; } catch (err) { pasr:=1; }:; pc("g786f1-${k}-refused",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0060 (G789), written lines: undef, a NaN, a free name and unsigned infinity in a list that is not fully numeric (a matrix
  // with undef is one: ckmatrix refuses it; a name in a matrix rests on 0058, which refuses it already) give each caller's error (stock sorted them by form: median([3,1,undef]) = 3,
  // median([3,1,x]) = 3); a line passes when the input is an error (pasr 1). Then the answers that are an infinity, checked with
  // == (pc's difference of two infinities is undef): stock sorted -inf last (quartile1([5,-inf,3,1]) = 1) or wrote 0 for it.
  const g789 = [["median-nan", "median([3,1,0.0/0.0])"], ["median-unsigned-inf", "median([3,1,unsigned_inf])"], ["median-float-undef", "median([3.0,1.0,undef])"]];
  for (const f of ["median", "quartile1", "quartile3", "quantile", "quartiles"]) for (const [what, list, matrix] of [["undef", "[1,2,3,undef,5]", "[[1,2],[3,undef],[5,6]]"], ["name", "[3,g789x,1,2]", "[[1,2],[3,g789x],[5,6]]"]]) for (const [form, data] of [["list", list], ["matrix", matrix]]) g789.push([`${f}-${what}-${form}`, `${f}(${data}${f === "quantile" ? ",1/2" : ""})`]);
  for (const [k, input] of g789) {
    patched.push(`// patch ${k.endsWith("name-matrix") ? "0058-ascsort-mpfr-elements" : "0060-median-list-by-value"}.patch`, `// g789-${k}-refused (derived: no order on a value that is not real, G786f1's rule on the other path; owner, 2026-11-23)`, `Digits:=40:; pasr:=0:; try { ${input}; } catch (err) { pasr:=1; }:; pc("g789-${k}-refused",'pasr',1,1/10^30);`);
    nPatched++;
  }
  for (const [k, input, value, why] of [
    ["quartile1-neg-inf", "quartile1([5,-inf,3,1])", "-inf", "-inf < 1 < 3 < 5: the first of four"],
    ["quartiles-neg-inf-min", "quartiles([1,2,3,-inf,5,6])[0]", "-inf", "the minimum"],
    ["quartile1-matrix-neg-inf", "quartile1([[5,1],[-inf,2],[3,3],[1,4]])[0]", "-inf", "the first column's first quartile"],
    ["quartiles-matrix-inf-max", "quartiles([[1,6],[2,5],[3,4],[-inf,3],[5,inf],[6,1]])[4,1]", "inf", "the second column's maximum"],
  ]) {
    patched.push("// patch 0060-median-list-by-value.patch", `// g789-${k} (derived: ${why}; Giac's answer with -10^9 for -inf and 10^9 for inf, mapped back)`, `Digits:=40:; pc("g789-${k}",'when((${input})==${value},1,0)',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0061 (G553), written lines: the integers whole (Home shows them rounded to 12 digits), the Digits 12 runs, where _floor
  // raises a double to 100 bits, and a value just past the rounding window at Digits 40 (stock gives 10^12, -10^15, 0, 12 and 3);
  // the check line guards the window from the other side: sin(1)^2+cos(1)^2-2 is -1-9.2E-41 at Digits 40, its rounding noise
  check.push("// g553-keep-floor-pythagoras-minus-2-40 (derived: sin(1)^2+cos(1)^2 = 1)", 'Digits:=40:; pc("g553-keep-floor-pythagoras-minus-2-40",\'floor(sin(1)^2+cos(1)^2-2)\',-1,1/10^30);');
  nCheck++;
  for (const [k, digits, input, value, why] of [
    ["ceil-sqrt-1e24+1", 40, "ceil(sqrt(10^24+1))", "1000000000001", "sqrt(10^24+1) = 10^12+5E-13"],
    ["floor-neg-sqrt-1e30+1", 40, "floor(-sqrt(10^30+1))", "-1000000000000001", "sqrt(10^30+1) = 10^15+5E-16"],
    ["ceil-pi-1e-13-12", 12, "ceil(pi*10^-13)", "1", "0 < pi*10^-13 <= 1"],
    ["ceil-log10-1e12+1-12", 12, "ceil(log10(10^12+1))", "13", "log10(10^12+1) = 12+4.3E-13"],
    ["ceil-sqrt-1e24+1-12", 12, "ceil(sqrt(10^24+1))", "1000000000001", "sqrt(10^24+1) = 10^12+5E-13"],
    ["ceil-3-pi-1e-36-40", 40, "ceil(3+pi*10^-36)", "4", "3 < 3+pi*10^-36 <= 4, far above the rounding at Digits 40"],
  ]) {
    patched.push("// patch 0061-floor-mpfr-working-precision.patch", `// g553-${k} (derived: ${why})`, `Digits:=${digits}:; pc("g553-${k}",'${input}',${value},1/10^30);`);
    nPatched++;
  }
  // Patch 0062 (G551), written lines: bitand, bitor and bitxor on all 576 pairs of 24 integers from 0 to +-2^100 against the
  // table Python's int wrote (bits-table.py, bits-table.json, row a, column b); each line counts the pairs that differ (0 on our
  // build; on stock 282 of the 1728 are wrong, each a negative _INT_ beside a _ZINT)
  const bits = JSON.parse(readFileSync(new URL("bits-table.json", here), "utf8"));
  for (const op of ["bitand", "bitor", "bitxor"]) {
    const tables = `pasbv:=[${bits.values.join(",")}]:; pasbt:=[${bits[op].join(",")}]:;`;
    const count = `sum(seq(abs(sign(${op}(pasbv[iquo(m,24)],pasbv[irem(m,24)])-pasbt[m])),m,0,575))`;
    patched.push("// patch 0062-bitops-signed-small-integer.patch", `// g551-sweep-${op} (derived: Python's int ${op === "bitand" ? "&" : op === "bitor" ? "|" : "^"} on all pairs of 24 values; the count of pairs that differ)`, `Digits:=40:; ${tables} pc("g551-sweep-${op}",'${count}',0,1/10^30);`);
    nPatched++;
  }
  // Patch 0063 (G554, F305), written lines: exp of a float matrix (usual.cc numeric_matrix_exp; the golden g554-* rows are matrices,
  // which the export leaves out). Stock gave the identity above Digits 14, and at Digits 12 its 100-term series did not converge for a
  // larger norm (-155.95 for cos 40, 0.0024 for exp(-30)). Expected values: mpmath at 45 digits (expm, sin, cos, exp; oracle), rounded
  // to 38 digits at Digits 40 (G554's canary), to 12 at Digits 12.
  for (const [id, digits, input, value, tol] of [
    ["g554-exp-evalf-1234-00-40", 40, "exp(evalf([[1,2],[3,4]]))[0][0]", "51968956198705003658124484242647420628/10^36", "5/10^37"],
    ["g554-exp-evalf-rotation-01-40", 40, "exp(evalf([[0,1],[-1,0]]))[0][1]", "84147098480789650665250232163029899962/10^38", "5/10^39"],
    ["g554-exp-evalf-rotation40-00-12", 12, "exp(evalf([[0,40],[-40,0]]))[0][0]", "-666938061652/10^12", "1/10^11"],
    ["g554-exp-evalf-neg30-00-12", 12, "exp(evalf([[-30,0],[0,-30]]))[0][0]", "935762296884/10^25", "1/10^24"],
  ]) {
    patched.push("// patch 0063-matrix-exp-working-precision.patch", `// ${id} (oracle: mpmath)`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0066 (G792), written lines: sin, cos, sinh, cosh of a float matrix (usual.cc; the golden g792-* rows are matrices, which the
  // export leaves out). Stock's analytic_apply worked in doubles at any Digits and left imaginary noise (sin(evalf([[0,1],[-1,0]]))[0][0]
  // = -4.3e-32-2.9e-15*i at Digits 40). Expected values: mpmath at 60 digits (sinm, cosm; M^2 = -I gives sin M = M*sinh 1, cos M =
  // cosh 1*I, sinh M = M*sin 1, cosh M = cos 1*I; oracle) rounded to 38 digits; the zero entries within 1e-45, so the noise fails.
  for (const [id, input, value, tol] of [
    ["g792-sin-evalf-rotation-01-40", "sin(evalf([[0,1],[-1,0]]))[0][1]", "11752011936438014568823818505956008152/10^37", "5/10^38"],
    ["g792-sin-evalf-rotation-00-40", "sin(evalf([[0,1],[-1,0]]))[0][0]", "0", "1/10^45"],
    ["g792-cos-evalf-rotation-00-40", "cos(evalf([[0,1],[-1,0]]))[0][0]", "15430806348152437784779056207570616826/10^37", "5/10^38"],
    ["g792-cos-evalf-rotation-01-40", "cos(evalf([[0,1],[-1,0]]))[0][1]", "0", "1/10^45"],
    ["g792-cos-evalf-1234-00-40", "cos(evalf([[1,2],[3,4]]))[0][0]", "85542316507799776054388809715791781410/10^38", "5/10^39"],
    ["g792-sin-evalf-1234-11-40", "sin(evalf([[1,2],[3,4]]))[1][1]", "-68821817618349523238015607941325420491/10^38", "5/10^39"],
    ["g792-sinh-evalf-rotation-01-40", "sinh(evalf([[0,1],[-1,0]]))[0][1]", "84147098480789650665250232163029899962/10^38", "5/10^39"],
    ["g792-cosh-evalf-rotation-00-40", "cosh(evalf([[0,1],[-1,0]]))[0][0]", "54030230586813971740093660744297660373/10^38", "5/10^39"],
    // fix round 1: entries below the double range (0063's scan reads them as double zeros) are no zero matrix; sin and sinh
    // of a diagonal matrix are sin and sinh of its entries (mpmath sin, sinh of 10^-400 at 60 digits: 10^-400 to 40 digits)
    ["g792-sin-evalf-tiny-00-40", "sin(evalf([[10^-400,0],[0,10^-400]]))[0][0]", "1/10^400", "5/10^440"],
    ["g792-sinh-evalf-tiny-00-40", "sinh(evalf([[10^-400,0],[0,10^-400]]))[0][0]", "1/10^400", "5/10^440"],
  ]) {
    patched.push("// patch 0066-matrix-trig-series.patch", `// ${id} (oracle: mpmath)`, `Digits:=40:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0069 (G802, F481), written lines: a vector holding an MPFR float and exp(1) divided by (or plus, minus) a number
  // overflowed the wasm stack (gen.cc rdiv, sym_add, sym_sub and rpn.cc _division called themselves with the vector accurate_evalf
  // gave back unchanged), so a stock or phase-1 build dies on each line. approx(1/10) is the MPFR float a typed 0.1 is at Digits 40
  // (the golden g802-* rows are matrices and lists, which the export leaves out). Expected values: mpmath at 70 digits (expm,
  // inverse, det, e/2, e+2; oracle) rounded to 38 digits; det(exp(M)) = exp(trace M) agrees. The plus line reads Giac's
  // list-plus-number polynomial (the number goes to the last coefficient; our Home refuses that form, nonsquare.ts).
  for (const [id, input, value, tol] of [
    ["g802-div-vector-approx-half-1-40", "([approx(1/10),exp(1)]/2)[1]", "13591409142295226176801437356763312489/10^37", "5/10^38"],
    ["g802-exp-approx-entry-scaled-01-40", "exp([[approx(1/10),exp(1),pi],[5,2,7],[exp(1),7,approx(981/100)]]/10^4)[0][1]", "27196675836255845595218722617418351666/10^41", "5/10^42"],
    ["g802-inv-exp-approx-entry-scaled-00-40", "inv(exp([[approx(1/10),exp(1),pi],[5,2,7],[exp(1),7,approx(981/100)]]/10^4))[0][0]", "99999011065955788604375608492124996379/10^38", "5/10^39"],
    ["g802-det-exp-approx-entry-scaled-40", "det(exp([[approx(1/10),exp(1),pi],[5,2,7],[exp(1),7,approx(981/100)]]/10^4))", "10011917095221523354884149375157479586/10^37", "5/10^38"],
    ["g802-plus-vector-approx-float-1-40", "([approx(1/10),exp(1)]+approx(2))[1]", "47182818284590452353602874713526624978/10^37", "5/10^38"],
  ]) {
    patched.push("// patch 0069-vector-mpfr-arith-recursion.patch", `// ${id} (oracle: mpmath)`, `Digits:=40:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0070 (G804, F486), written lines: vector and matrix arithmetic (addvecteur, subvecteur, multvecteur) calls the scalar
  // operators with context0, whose Digits is the default, and gen.cc sym_add, sym_sub, sym_mult took an exact entry that accurate_evalf
  // leaves symbolic (pi/10^11, exp(1)) at that Digits, a double: ([[pi]]/10^11+evalf([[30000000]]))[0][0] was 30000000.0 at Digits 30.
  // A line subtracts the leading digits and scales the rest up, since pc()'s difference of a double and an exact value is taken in
  // doubles (0.0 on stock). Expected values (derived): the exact value, as Giac's scalar pi/10^11+evalf(30000000) gives it at Digits
  // 30; the tolerance is 10^-8, far above the MPFR rounding left after the subtraction (stock is off by pi, pi and 1).
  for (const [id, input, value, tol] of [
    ["g804-add-matrix-pi-over-1e11-30", "(([[pi]]/10^11+evalf([[30000000]]))[0][0]-30000000)*10^11", "pi", "1/10^8"],
    ["g804-sub-matrix-pi-over-1e11-30", "(30000000-(evalf([[30000000]])-[[pi]]/10^11)[0][0])*10^11", "pi", "1/10^8"],
    ["g804-mult-vector-approx-e-30", "((2*[approx(1/10),exp(1)])[1]-5)*10^14", "(2*exp(1)-5)*10^14", "1/10^8"],
  ]) {
    patched.push("// patch 0070-vector-entry-mpfr-precision.patch", `// ${id} (derived: the exact value)`, `Digits:=30:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0071 (G806, F486), written lines: rref_reduce's det of a matrix with a zero column was the exact integer 0 for a float matrix
  // too, so det(e^M), whose zero column is the rounding's (e^M's small directions need 1400 digits), read as exact; now a float 0 at the
  // matrix's precision. A line passes when the det is a float (pasr 1); stock gives DOM_INT. Expected (derived): det e^A = e^trace A, never
  // an exact 0. The warning patch 0071 prints is read by the host (golden g806-*), not here.
  for (const [id, m] of [
    ["g806-det-expm-float-40", "[[9.81,2,10!],[pi,7,pi],[0.3,pi,2.5]]"],
    ["g806-det-expm-fact-float-40", "[[1,2,3628800],[3,4,2],[1,1,1]]"],
  ]) {
    patched.push("// patch 0071-float-pivot-rounding-decision.patch", `// ${id} (derived: det e^A = e^trace A, never an exact 0)`, `Digits:=40:; pasr:=when(type(det(exp(approx(${m}))))==DOM_FLOAT,1,0):; pc("${id}",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0076 (G622f2), written lines: minv and _linsolve took a pivot that is rounding alone (kept within 2^(12-prec) of its column, patch
  // 0071's window) as one, so A = [[10!,3,0],[5,pi,0.001],[10!+5,3+pi,0.001]] (row 3 = row 1 + row 2) had an inverse of A^2 and a solution of
  // A^2*x = [3,1,pi] of 1e27 to 1e37 at Digits 40; at Digits 12 the double path inverted a zero pivot (inv(evalf([[1,2],[2,4]])) was infinity
  // entries). A line passes when the call is an error (pasr 1); stock gives a matrix or a vector. Expected (derived): det A = 0, so no inverse,
  // and every A*y has entry 3 = entry 1 + entry 2, 3+1 is not pi, so no solution. linsolve has no line: inside a try block (as one text)
  // it takes its quoted arguments another way and gives a line of solutions at 14 digits; golden g622f2-*linsolve* test it in Home and CAS.
  for (const [id, digits, input] of [
    ["g622f2-inv-evalf-square-singular-40", 40, "inv(evalf([[10!,3,0],[5,pi,0.001],[10!+5,3+pi,0.001]])^2)"],
    ["g622f2-inv-evalf-1224-12", 12, "inv(evalf([[1,2],[2,4]]))"],
  ]) {
    patched.push("// patch 0076-float-pivot-lost-not-invertible.patch", `// ${id} (derived: a singular matrix has no inverse)`, `Digits:=${digits}:; pasr:=0:; try { ${input}; } catch (err) { pasr:=1; }:; pc("${id}",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0067 (G803, F240), written lines: prog.cc _convert took the list's subtype from a last argument that is no _INT_ (its
  // pointer's or its double's bits: convert(129,2,1/2) printed [129,1/2], pnt[129,1/2] or gr2d(logo(…)) by the session); now
  // refused, as B. Parisse said it should (2026-11-24). A line passes when the input is an error (pasr 1); stock answers a list.
  // The golden g803-* rows are refusals and CAS rows, which the export leaves out. The check lines are Giac's help's own
  // examples with an integer last argument (aide_cas), unchanged by the patch.
  for (const [k, pre, input] of [
    ["half", "", "convert(129,2,1/2)"],
    ["float", "", "convert(129,2,0.5)"],
    ["name", "", "convert(129,2,g803x)"],
    ["half-after-power", "2^100:; ", "convert(129,2,1/2)"],
  ]) {
    patched.push("// patch 0067-convert-subtype-integer.patch", `// g803-convert-129-2-${k}-refused (derived: no integer subtype; Parisse, 2026-11-24: "it should probably error")`, `Digits:=40:; ${pre}pasr:=0:; try { ${input}; } catch (err) { pasr:=1; }:; pc("g803-convert-129-2-${k}-refused",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0074 (G811, F480), written lines: exp, sin, cos, sinh, cosh of an exact matrix (usual.cc; the golden g811-* rows are
  // matrices, which the export leaves out). Stock's analytic_apply found eigenvalues it cannot find exactly in doubles at any Digits:
  // exp(10^-14*M)[2][1] = 5.2976828653e-17 at Digits 30, sin(10^10*N)[1][0] 0.0007 at Digits 12, and sin(10^6*pi/180*P) threw
  // (Bad Argument Value). Expected values: mpmath at 150 digits (expm, sinm, cosm, (expm(A)-expm(-A))/2; oracle), rounded to the
  // Digits of the line; the tolerance is half a unit of the last digit (inv(sin(...)) loses about 6 digits to its condition, 1.4e6).
  for (const [id, digits, input, value, tol] of [
    ["g811-exp-exact-1e-14-21-30", 30, "exp(10^-14*[[pi,1/5,2000],[1/1000,pi,1],[981/100,1/10,7]])[2][1]", "100000000000014880796326828166/10^44", "5/10^45"],
    ["g811-exp-exact-1e-14-10-30", 30, "exp(10^-14*[[pi,1/5,2000],[1/1000,pi,1],[981/100,1/10,7]])[1][0]", "100000000004908141592653839723/10^46", "5/10^47"],
    ["g811-sin-exact-1e10-10-12", 12, "sin(10^10*[[pi,12,5040],[981/100,6020,105/100],[5,pi,5/2]])[1][0]", "576672116950/10^15", "5/10^16"],
    ["g811-sin-exact-1e10-02-40", 40, "sin(10^10*[[pi,12,5040],[981/100,6020,105/100],[5,pi,5/2]])[0][2]", "-16488811585058364250326746099011597833/10^36", "5/10^37"],
    ["g811-cos-exact-1e10-00-40", 40, "cos(10^10*[[pi,12,5040],[981/100,6020,105/100],[5,pi,5/2]])[0][0]", "81247676553507263508215060550729719271/10^38", "5/10^39"],
    ["g811-inv-sin-exact-1e6-deg-00-40", 40, "inv(sin(10^6*pi/180*[[pi,3628800,0],[12,exp(1),2],[5040,12,1]]))[0][0]", "-4529325723535555433949905596883/10^30", "5/10^30"],
    ["g811-sinh-exact-1e-3-10-40", 40, "sinh(10^-3*[[pi,12,5040],[981/100,6020,105/100],[5,pi,5/2]])[1][0]", "33577669399608937415996128769419370997/10^38", "5/10^39"],
    ["g811-cosh-exact-1e-3-00-40", 40, "cosh(10^-3*[[pi,12,5040],[981/100,6020,105/100],[5,pi,5/2]])[0][0]", "10134314758810021486077672640472177208/10^37", "5/10^38"],
  ]) {
    patched.push("// patch 0074-exact-matrix-function-series.patch", `// ${id} (oracle: mpmath)`, `Digits:=${digits}:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0072 (G791, F476), written lines: hamdist of two integers of opposite signs gave a count (mpz_hamdist's largest bit count,
  // 31 low bits of a small pair, a negative _INT_ read as 2^32+v); now refused (pasr 1). The golden g791-*-refused rows are refusals,
  // which the export leaves out.
  for (const [k, input] of [["neg1-2^40", "hamdist(-1,2^40)"], ["2^40-neg1", "hamdist(2^40,-1)"], ["neg2^40-2^40", "hamdist(-2^40,2^40)"], ["neg1-2", "hamdist(-1,2)"], ["3-neg5", "hamdist(3,-5)"], ["0-neg2^31", "hamdist(0,-2^31)"]]) {
    patched.push("// patch 0072-hamdist-signed-opposite-signs.patch", `// g791-hamdist-${k}-refused (derived: integers of opposite signs differ in infinitely many bits, two's complement)`, `Digits:=40:; pasr:=0:; try { ${input}; } catch (err) { pasr:=1; }:; pc("g791-hamdist-${k}-refused",'pasr',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0081 (G613, F428), written lines: the remainder of linear_integrate_nostep's substitution t = f(x), f linear over linear,
  // went back without f'(x), so evalf(int(tan(1/x),x,1,2)) integrated -x^2*tan(1/x) (-1.79893515090) and diff(int(tan(1/x),x),x)
  // was not tan(1/x). The golden g613-cas-* rows go through the Ans chip, which the export cannot write. Expected values: mpmath
  // quad (oracle), to 11 digits at Digits 12 with half a unit of the last; the derivative check is derived (an exact 0).
  for (const [id, input, value, tol, src] of [
    ["g613-evalf-int-tan-inv-x-1-2-12", "evalf(int(tan(1/x),x,1,2))", "86232091964/10^11", "5/10^12", "oracle: mpmath quad 0.862320919638322396878"],
    ["g613-evalf-int-tan-inv-shifted-2-5-12", "evalf(int(tan(1/(x-1/2)),x,2,5))", "11718723076/10^10", "5/10^11", "oracle: mpmath quad 1.17187230761828945045"],
    ["g613-diff-int-tan-inv-x-12", "simplify(subst(diff(int(tan(1/x),x),x)-tan(1/x),x,3/2))", "0", "0", "derived: an antiderivative's derivative is the integrand"],
  ]) {
    patched.push("// patch 0081-int-mobius-substitution-remainder-factor.patch", `// ${id} (${src})`, `Digits:=12:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // Patch 0082 (G614, F426), written lines: after assume(k>0) the residue path of in_sumab took singular(g,k) under the
  // assumption ([] for 1/k^2), so the pole at 0 was lost and g(0) = 1/0 made the sum infinity (undef for the alternating one).
  // A name of its own (g614k), assumed afresh on each line. Expected values derived: Basel pi^2/6, zeta(4) = pi^4/90, the
  // alternating sum -(1-2^(1-2))*zeta(2) = -pi^2/12, the sum from 2 pi^2/6-1, from -inf to -1 the Basel sum by k -> -k.
  for (const [id, input, value] of [
    ["g614-assumed-sum-basel-40", "sum(1/g614k^2,g614k,1,inf)", "pi^2/6"],
    ["g614-assumed-sum-zeta4-40", "sum(1/g614k^4,g614k,1,inf)", "pi^4/90"],
    ["g614-assumed-sum-alt-sq-40", "sum((-1)^g614k/g614k^2,g614k,1,inf)", "-pi^2/12"],
    ["g614-assumed-sum-basel-from-2-40", "sum(1/g614k^2,g614k,2,inf)", "pi^2/6-1"],
    ["g614-assumed-sum-basel-neg-40", "sum(1/g614k^2,g614k,-inf,-1)", "pi^2/6"],
  ]) {
    patched.push("// patch 0082-sum-residue-assumed-index.patch", `// ${id} (derived)`, `purge(g614k):; assume(g614k>0):; Digits:=40:; pc("${id}",'${input}',${value},1/10^35);`);
    nPatched++;
  }
  patched.push("purge(g614k):;");
  // Patch 0083 (G619, F433), a written line: sumab_ps left its local name " sumw" in the variable table under freed memory on every
  // return false, so a stored name lost its value and VARS() listed garbage after sum(1/(k*(5*k+3)),k,1,inf). Derived: the sum
  // stores no name, so VARS() keeps its size. (Which stored name the garbage entry hides depends on its place in the table's
  // order: A in a fresh session, golden g619-stored-name-kept, but not in this file's table, so no line for it here.)
  patched.push("// patch 0083-sum-rational-name-purge.patch", "// g619-sum-vars-size (derived: the sum stores no name, so VARS() keeps its size)", 'Digits:=40:; pasv619:=0:; pasv619:=size(VARS()):; sum(1/(k*(5*k+3)),k,1,inf):; sum(1/(k*(5*k+7)),k,1,inf):; pc("g619-sum-vars-size",\'size(VARS())-pasv619\',0,1/10^30);');
  nPatched += 1;
  // G619f1, the same patch: a rational term that falls like L/x (L a non-zero number) sums to sign(L)*infinity at once (the
  // a = 5 sums ran past Home's budget on the limit of a divergent piece). Derived: the terms are negative and fall like
  // -1/k, so the sum is -infinity; stock and the patch before G619f1 gave the unsigned infinity.
  for (const [id, input] of [["g619f1-sum-1/k-to-neg-inf", "sum(1/k,k,-inf,-1)"], ["g619f1-sum-neg-1/k-plus-1/k^2", "sum(-1/k+1/k^2,k,1,inf)"]]) {
    patched.push(`// ${id} (derived: -infinity)`, `Digits:=40:; pc("${id}",'when((${input})==-infinity,1,0)',1,1/10^30);`);
    nPatched += 1;
  }
  // Patch 0085 (G559, F312), written lines: eigenvals of a float matrix that is not symmetric, at Digits 40 (MPFR entries), was the
  // rows of the diagonalised Schur matrix (vecteur.cc egv), so element 0 was a vector ([5.37...,0] minus the eigenvalue is no 0; the
  // golden g559-* rows are lists, which the export leaves out). The values come from francis_schur with a double eps: 12 digits.
  // Expected values: (5+sqrt(33))/2 and i (derived), the 3x3's largest eigenvalue from mpmath eig at 40 digits (oracle).
  for (const [id, input, value, why] of [
    ["g559-eigenvals-evalf-1234-0-40", "eigenvals(evalf([[1,2],[3,4]]))[0]", "(5+sqrt(33))/2", "derived: the larger root of x^2-5x-2"],
    ["g559-eigenvals-evalf-rotation-0-40", "eigenvals(evalf([[0,-1],[1,0]]))[0]", "i", "derived: a root of x^2+1, Giac's order"],
    ["g559-eigenvals-evalf-3x3-0-40", "eigenvals(evalf([[1,2,0],[3,4,1],[0,1,5]]))[0]", "6093000316398813647839764704728138891141/10^39", "oracle: mpmath eig"],
  ]) {
    patched.push("// patch 0085-eigenvals-float-matrix-diagonal.patch", `// ${id} (${why})`, `Digits:=40:; pc("${id}",'${input}',${value},1/10^12);`);
    nPatched++;
  }
  // Patch 0086 (G603f1, T6a F404), written lines: the golden rows reach product as exact bounds (Home's typed decimals are
  // rationals); these give it a float bound and an irrational one, which the patch rounds inwards as _sum does. Derived: the whole
  // k in [1, 2.5] are 1 and 2 (2); in [1, sqrt(10)] (sqrt(10) = 3.16...) 1, 2, 3 (6); in [0.5, 2.5] 1 and 2 (2).
  for (const [id, input, value] of [
    ["g603f1-product-float-bound", "product(k,k,1,2.5)", "2"],
    ["g603f1-product-sqrt-bound", "product(k,k,1,sqrt(10))", "6"],
    ["g603f1-product-float-both", "product(k,k,0.5,2.5)", "2"],
  ]) {
    patched.push("// patch 0086-product-number-bounds-whole-k.patch", `// ${id} (derived)`, `Digits:=40:; pc("${id}",'${input}',${value},1/10^30);`);
    nPatched++;
  }
  // Patch 0087 (G830, F515), written lines: 0^x asks sign(x), and the root of a negative constant has real part 0, so 0 to it is
  // undef as 0^i (the golden rows are refusals, which the export leaves out). Derived: sin 4 < 0, cos 10 < 0.
  for (const [id, input] of [
    ["g830-zero-pow-sqrt-sin4-undef", "0^(sqrt(sin(4)))"],
    ["g830-zero-pow-5fact-pow-sqrt-cos10-undef", "(0^(5!))^(sqrt(cos(10)))"],
  ]) {
    patched.push("// patch 0087-sign-even-root-constant-radicand.patch", `// ${id} (derived: an exponent of real part 0)`, `Digits:=40:; pc("${id}",'when(string(${input})=="undef",1,0)',1,1/10^30);`);
    nPatched++;
  }
  // Patch 0088 (G830f1, F532), written line: 0^x asks sign(x), and exp of a constant with a non-real value is not real;
  // 0^x then has a value only when re(x) > 0, and exp(2*sqrt(sin(4))) has real part cos(1.7399) < 0, so 0 to it is undef
  // (the golden rows are refusals, which the export leaves out; 0^(exp(sqrt(sin(4)))) = 0 is a check line). Derived: sin 4 < 0.
  for (const [id, input] of [
    ["g830f1-zero-pow-exp-2sqrt-sin4-undef", "0^(exp(2*sqrt(sin(4))))"],
  ]) {
    patched.push("// patch 0088-sign-exp-constant-non-real.patch", `// ${id} (derived: a non-real exponent)`, `Digits:=40:; pc("${id}",'when(string(${input})=="undef",1,0)',1,1/10^30);`);
    nPatched++;
  }
  for (const [id, input, value] of [
    ["g803-keep-convert-129-2-8", "convert(129,2,8)", "[1,0,0,0,0,0,0,1]"],
    ["g803-keep-convert-123-base-8", "convert(123,base,8)", "[3,7,1]"],
  ]) {
    check.push(`// ${id} (derived: Giac's help example, unchanged by patch 0067)`, `Digits:=40:; pc("${id}",'when((${input})==${value},1,0)',1,1/10^30);`);
    nCheck++;
  }
  // Patch 0091 (G849), written lines: betad_icdf ran newton from its own start with random restarts and no bracket. The
  // first line must answer within 2 s of Giac's time() (stock never returned; the run's timeout 120 stops it), the others
  // are the double's value (12 digits, oracle: mpmath betainc's root): at Digits 40 stock gave 3.44 for 1-10^-12, and a
  // float t below 1e-12 was taken for 0 by is_zero and returned itself (betad_icdf(2,3,1e-13) = 1e-13).
  // Round 1: stock -2.29 on (1000,1/2,3/10) (Stirling's ln B), undef on (1000,1000,1/2) (the clamp at 1/2), digits lost as 1-z on (1/10,1000,7/10), 1.7E-12 off on 10^-200.
  for (const [id, input, value, tol, how] of [
    ["g849-betad_icdf-half-100-1-1e-13-time", "when(time(betad_icdf(1/2,100,1-10^-13))<2,betad_icdf(1/2,100,1-10^-13),-1)", "2423335290396390/10^16", "1/10^13"],
    ["g849-betad_icdf-2-3-1-1e-12-40", "betad_icdf(2,3,1-10^-12)", "9999370029553327/10^16", "1/10^13"],
    ["g849-betad_icdf-2-3-float-1e-13-40", "betad_icdf(2,3,1e-13)", "1290994559846935/10^22", "1/10^19"],
    ["g849-betad_icdf-1000-half-3-10-40", "betad_icdf(1000,1/2,3/10)", "999462912912467908632683568517/10^30", "1/10^14"],
    ["g849-betad_icdf-1000-1000-half-40", "betad_icdf(1000,1000,1/2)", "1/2", "1/10^30", "derived: symmetry"],
    ["g849-betad_icdf-tenth-1000-7-10-40", "betad_icdf(1/10,1000,7/10)", "174354696885301126424/10^25", "2/10^17"],
    ["g849-betad_icdf-tenth-1-1e-20-40", "betad_icdf(1/10,1,10^-20)", "1/10^200", "1/10^212", "derived: x^(1/10) = 10^-20"],
  ]) {
    patched.push("// patch 0091-betad-icdf-bracket.patch", `// ${id} (${how ?? "oracle"})`, `Digits:=40:; pc("${id}",'${input}',${value},${tol});`);
    nPatched++;
  }
  // G848f1, a written time line (a check line: stock Giac, which has no MPFR igamma series, is as fast): patch 0090's series
  // raised the precision by t's exponent (t = a*ln(x)-x-lngamma(a+1)) before it found exp(t) past MPFR's range, so a huge a
  // paid for an MPFR lngamma at millions of bits for the same unevaluated answer (58 s on phase-1's engine, 0.03 s now).
  check.push("// g848f1-igamma-huge-a-time-30 (derived: Giac's time() of the evaluation, in seconds, under 2)", `Digits:=40:; pc("g848f1-igamma-huge-a-time-30",'when(time(evalf(igamma(10^(10^6),1/10,1),30))<2,1,0)',1,1/10^30);`);
  nCheck++;
  // Patch 0100 (G878), written lines: int("a",x) throws inside integrate0_ and is caught; integrate0 restored keep_acosh_asinh
  // after a normal return only, so for the rest of that input acosh(-2) stayed as typed, the cut was not proved and evalf at
  // Digits 40 took the conjugate. One line is one evaluation, so caseval's reset at the start of the next cannot hide it.
  for (const [id, expr, value] of [
    ["g878-caught-integral-sqrt-exp-3acosh-neg2", "sqrt(exp(3*acosh(-2)))", "i*(2+sqrt(3))^(3/2)"],
    ["g878-caught-integral-ln-2exp-3acosh-neg2", "ln(2*exp(3*acosh(-2)))", "ln(2)+3*ln(2+sqrt(3))+pi*i"],
  ]) {
    patched.push("// patch 0100-stop-flags-and-cut-proof.patch", `// ${id} (derived: exp(3*acosh(-2)) = -(2+sqrt(3))^3, principal values)`, `Digits:=40:; try { int("a",x) } catch (err) { 0 }:; pc("${id}",'${expr}',${value},1/10^35);`);
    nPatched++;
  }
  // Patch 0101 (G873), written lines (the golden rows are lists): solve of a two-term trig equation listed one root twice mod
  // the period and missed others; in Giac's DEG its sum to product added pi radians to degrees. The DEG lines run at the end.
  const trig = (id, how, mode, eq, roots) => {
    patched.push("// patch 0101-solve-trig-one-period.patch", `// ${id} (${how})`, `${mode}Digits:=40:; pc("${id}",'(sum(abs(solve(${eq},x)-${roots})))',0,1/10^30);`);
    nPatched++;
  };
  trig("g873-solve-sin-cos2x", "derived: sin x = -1 or 1/2", "", "sin(x)=cos(2*x)", "[-pi/2,pi/6,5*pi/6]");
  trig("g873-solve-cos-sin2x", "derived: cos x*(1-2 sin x) = 0", "", "cos(x)=sin(2*x)", "[-pi/2,pi/6,pi/2,5*pi/6]");
  trig("g873-solve-sin2x-sin", "derived: sin x*(2 cos x-1) = 0", "", "sin(2*x)=sin(x)", "[-pi/3,0,pi/3,pi]");
  // G873f1, the same patch: with a condition or an assumption on x the principal values stood (sin(x)=cos(2*x) && x>0 gave [pi/6])
  trig("g873f1-solve-and-pos", "derived: -pi/2, pi/6, 5pi/6 filtered by x>0", "", "sin(x)=cos(2*x) && x>0", "[pi/6,5*pi/6]");
  trig("g873f1-solve-and-sin2x", "derived: 0, pi, +-pi/3 filtered by x>0", "", "sin(2*x)=sin(x) && x>0", "[pi/3,pi]");
  trig("g873f1-solve-and-above-minus1", "derived: 0, pi, +-pi/3 filtered by x>-1", "", "sin(2*x)=sin(x) && x>-1", "[0,pi/3,pi]");
  trig("g873f1-solve-and-below", "derived: -pi/2, pi/6, 5pi/6 filtered by x<1", "", "sin(x)=cos(2*x) && x<1", "[-pi/2,pi/6]");
  patched.push("// patch 0101-solve-trig-one-period.patch", "// g873f1-solve-where (derived: as g873f1-solve-and-pos)", `Digits:=40:; pc("g873f1-solve-where",'(sum(abs((solve(sin(x)=cos(2*x),x)|x>0)-[pi/6,5*pi/6])))',0,1/10^30);`);
  // a name of its own: its assumption stays
  patched.push("// patch 0101-solve-trig-one-period.patch", "// g873f1-solve-assume (derived: as g873f1-solve-and-pos)", `assume(g873y>0):; Digits:=40:; pc("g873f1-solve-assume",'(sum(abs(solve(sin(g873y)=cos(2*g873y),g873y)-[pi/6,5*pi/6])))',0,1/10^30);`);
  nPatched += 2;
  for (const [mode, n, tag, value] of [
    ["DEG", 0, "deg", "90+(3147292373094538001977241539068588825237/10^38)*i"],
    ["GRAD", 2, "grad", "100+(3496991525660597779974712821187320916930/10^38)*i"],
  ]) {
    patched.push("// patch 0019-atan-exact-cut.patch", `// g135-${tag}-atan-2i (${mode}, oracle)`, `angle_radian:=${n}:; Digits:=40:; pc("g135-${tag}-atan-2i",'atan(2*i)',${value},1/10^35);`);
    patched.push("// patch 0019-atan-exact-cut.patch", `// g135-${tag}-cos-atan-2i (${mode}, derived: -i/sqrt(3))`, `angle_radian:=${n}:; Digits:=40:; pc("g135-${tag}-cos-atan-2i",'cos(atan(2*i))',${negInvSqrt3},1/10^12);`);
    nPatched += 2;
  }
  trig("g873-solve-sin-cos2x-deg", "DEG, derived: sin x = -1 or 1/2", "angle_radian:=0:; ", "sin(x)=cos(2*x)", "[-90,30,150]");
  trig("g873-solve-sin2x-sin-deg", "DEG, derived: sin x*(2 cos x-1) = 0", "angle_radian:=0:; ", "sin(2*x)=sin(x)", "[-60,0,60,180]");
  patched.push("angle_radian:=1:;");
  check.push('print("n62-check: "+pasfail+" of "+pasn+" failed");');
  known.push(...KNOWN_LINES.flat(), 'print("n62-known: "+pasfail+" of "+pasn+" failed (all must fail)");');
  patched.push('print("n62-patched: "+pasfail+" of "+pasn+" failed (none may fail on our patched build)");');
  return { check: check.join("\n") + "\n", known: known.join("\n") + "\n", patched: patched.join("\n") + "\n", nCheck, nKnown, nPatched, leftOut };
}

export function loadCases() {
  const golden = new URL("../../tests/golden/", import.meta.url);
  const out = [];
  for (const file of ["home.yaml", "precision.yaml"]) {
    const doc = YAML.parse(readFileSync(new URL(file, golden), "utf8"));
    for (const c of doc.cases) out.push([file, c]);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cases = loadCases();
  const r = build(cases);
  writeFileSync(new URL("n62-check.cas", here), r.check);
  writeFileSync(new URL("n62-known.cas", here), r.known);
  writeFileSync(new URL("n62-patched.cas", here), r.patched);
  const left = Object.entries(r.leftOut);
  console.log(`cases ${cases.length}: exported ${r.nCheck + r.nKnown} (check ${r.nCheck}, known ${r.nKnown}, patched ${r.nPatched}), left out ${left.reduce((a, [, n]) => a + n, 0)}`);
  for (const [why, n] of left) console.log(`  left out ${n}: ${why}`);
}

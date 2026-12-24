// SPDX-License-Identifier: GPL-3.0-or-later
// G505: each code of the info line words to the English the engine used to build as a sentence (copied from the strings of
// engine/analysis.ts, solve.ts and solve1.ts before the change), so the screen text does not change; a code without an entry
// fails to compile here (`satisfies Record<InfoCode, …>`) and the key check below.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { info, type Info, type InfoCode, type InfoPart } from "../engine/infoCodes.ts";
import { enInfo, infoText, partText } from "./enInfo.ts";

const tried: Info = [info("triedNoResult", { method: "hybridsj" }), info("triedPolishFailed", { method: "hybrids" }), info("triedResidual", { method: "giac-newton", residual: "1.2e+0" })];

/** Each code: a part and what it said (the sentence of today's strings). */
const WORDS = {
  badVariable: [info("badVariable", { name: "1x" }), "bad variable name 1x"],
  knownAndUnknown: [info("knownAndUnknown"), "a variable is both known and unknown"],
  needAsMany: [info("needAsMany"), "need as many equations and guesses as unknowns"],
  guessesNotReal: [info("guessesNotReal"), "guesses must be real numbers"],
  giacError: [info("giacError", { text: "GIAC_ERROR: syntax error" }), "GIAC_ERROR: syntax error"],
  notPolynomial: [info("notPolynomial", { name: "x" }), "not a polynomial in x with numeric coefficients"],
  constantNoRoots: [info("constantNoRoots"), "constant: no roots"],
  prootCount: [info("prootCount", { n: 2, deg: 3 }), "found 2 roots for degree 3"],
  rootsCount: [info("rootsCount", { count: 2, deg: 3 }), "found 2 roots for degree 3"],
  note: [info("note", { text: "fake engine" }), "fake engine"],
  triedNoResult: [info("triedNoResult", { method: "hybridsj" }), "no result"],
  triedPolishFailed: [info("triedPolishFailed", { method: "hybrids" }), "did not settle"],
  triedResidual: [info("triedResidual", { method: "giac-newton", residual: "1.2e+0" }), "off by 1.2e+0"],
  closedFormRefused: [info("closedFormRefused", { via: "hybrids", why: "The integral does not converge" }), "a solution was refused as typed (The integral does not converge)"],
  noSolutionFromGuesses: [info("noSolutionFromGuesses", { tried }), "no solution found from your guesses (no result; did not settle; off by 1.2e+0)"],
  solvedVia: [info("solvedVia", { via: "hybridsj" }), "found from your guesses, checked by putting it back in"],
  solvedViaAfter: [info("solvedViaAfter", { via: "giac-newton", before: tried }), "found on a later try from your guesses, checked by putting it back in"],
  allRoots: [info("allRoots", { count: 3, deg: 3 }), "all 3 roots of a degree 3 polynomial, checked by putting them back in"],
  badEquation: [info("badEquation"), "bad equation"],
  guessNotReal: [info("guessNotReal"), "guess is not a real number"],
  noRootFound: [info("noRootFound"), "no root found"],
  exactZero: [info("exactZero", { at: "1.64" }), "f(1.64)=0"],
  signChange: [info("signChange", { a: "1.32", b: "1.64" }), "sign change in [1.32, 1.64]"],
  narrowedDouble: [info("narrowedDouble"), "narrowed on the signs of f (f is a double)"],
  narrowedNoDerivative: [info("narrowedNoDerivative"), "narrowed on the signs of f (f′ or f″ has no number there)"],
  exactRoot: [info("exactRoot"), "exact root (checked by CAS)"],
  zeroOnInterval: [info("zeroOnInterval"), "f is 0 on a whole interval here"],
  removableSingularity: [info("removableSingularity", { at: "0" }), "no root (removable singularity at 0)"],
  signChangesUndecided: [info("signChangesUndecided", { n: 2 }), "2 sign change(s) not decided (f has no number inside, or no time left)"],
  signChangesNoRoot: [info("signChangesNoRoot", { n: 3 }), "3 sign change(s) without a root (pole, jump or underflow)"],
  closedFormRootsRefused: [info("closedFormRootsRefused", { why: ["a", "b"] }), "root(s) refused as typed (a; b)"],
  noSignChange: [info("noSignChange"), "no sign change, Newton did not converge"],
  newtonRoot: [info("newtonRoot"), "no sign change (even-multiplicity root or touch)"],
  windowNotReal: [info("windowNotReal"), "window is not real"],
  xNotReal: [info("xNotReal"), "x is not a real number"],
  boundsNotReal: [info("boundsNotReal"), "bounds must be real numbers"],
  derivZero: [info("derivZero", { inner: [info("signChange", { a: "-0.28", b: "0.36" }), info("exactRoot")] }), "f'=0 (sign change in [−0.28, 0.36]; exact root (checked by CAS))"],
  inflection: [info("inflection"), "not a minimum or maximum (inflection)"],
  derivNotDefined: [info("derivNotDefined", { text: "undef" }), "f' is not defined here (undef)"],
  cornerExtremum: [info("cornerExtremum", { at: "0" }), "corner: f' changes sign at 0, where it is not defined"],
  derivMatches: [info("derivMatches"), "exact derivative, matches a central difference"],
  derivDisagrees: [info("derivDisagrees"), "exact derivative and central difference disagree (kink or jump?)"],
  equalBounds: [info("equalBounds"), "a = b"],
  integralDiverges: [info("integralDiverges"), "The integral does not converge"],
  noValue: [info("noValue"), "No value found"],
  romberg: [info("romberg"), "Romberg"],
  rombergNoValue: [info("rombergNoValue"), "Romberg found no value"],
  rombergDisagree: [info("rombergDisagree"), "Romberg and Gauss quadrature disagree"],
  rombergNoConverge: [info("rombergNoConverge"), "Romberg did not converge"],
  exactIntegral: [info("exactIntegral"), "exact integral"],
  divergenceUnfinished: [info("divergenceUnfinished"), "divergence check did not finish"],
  gaussDouble: [info("gaussDouble"), "Gauss quadrature (double precision)"],
  homeIntegral: [info("homeIntegral"), "Home's integral"],
  homeIntegralUnverified: [info("homeIntegralUnverified"), "Home's integral (unverified)"],
  rombergParts: [info("rombergParts"), "Romberg, against Romberg on two parts"],
  rombergAgainstGauss: [info("rombergAgainstGauss"), "Romberg, against Gauss quadrature"],
  noSecondEstimate: [info("noSecondEstimate"), "no second estimate"],
  matchesGauss: [info("matchesGauss"), "matches Gauss quadrature"],
  disagreesGauss: [info("disagreesGauss"), "disagrees with Gauss quadrature"],
} as const satisfies Record<InfoCode, readonly [InfoPart, string]>;

describe("G505: the words of every info code", () => {
  it("the table has an entry for each code, and each says its English (R579: plain words, a true minus)", () => {
    expect(Object.keys(WORDS).sort()).toEqual(Object.keys(enInfo).sort());
    for (const [code, [part, said]] of Object.entries(WORDS)) {
      expect(part.code, code).toBe(code);
      expect(partText(part), code).toBe(said);
    }
  });

  it("says a try that repeats once, and no engine names (R579)", () => {
    const same: Info = [info("triedPolishFailed", { method: "hybridsj" }), info("triedPolishFailed", { method: "hybrids" })];
    expect(partText(info("noSolutionFromGuesses", { tried: same }))).toBe("no solution found from your guesses (did not settle)");
    expect(partText(info("triedResidual", { method: "hybrids", residual: "1.2e-3" }))).toBe("off by 1.2e\u22123");
    const all = Object.values(WORDS).map(([p]) => partText(p)).join(" ");
    expect(all.replace("Newton did not converge", "")).not.toMatch(/GSL|proot|hybrid|Newton|polish|Giac['\s]/);
  });

  it("the parts are joined with `; `, and `, ` before the matches/disagrees/narrowed parts (as the strings were built)", () => {
    const j = (...ps: InfoPart[]): string => infoText(ps);
    expect(j(info("rombergNoConverge"), info("exactIntegral"), info("matchesGauss"))).toBe("Romberg did not converge; exact integral, matches Gauss quadrature");
    expect(j(info("romberg"), info("exactIntegral"), info("divergenceUnfinished"), info("disagreesGauss"))).toBe(
      "Romberg; exact integral; divergence check did not finish, disagrees with Gauss quadrature",
    );
    expect(j(info("rombergParts"), info("noSecondEstimate"), info("matchesGauss"))).toBe("Romberg, against Romberg on two parts; no second estimate, matches Gauss quadrature");
    expect(j(info("signChange", { a: "5.8", b: "6.6" }), info("narrowedNoDerivative"), info("exactRoot"))).toBe(
      "sign change in [5.8, 6.6], narrowed on the signs of f (f′ or f″ has no number there); exact root (checked by CAS)",
    );
    expect(j(info("removableSingularity", { at: "0" }), info("signChangesNoRoot", { n: 2 }))).toBe("no root (removable singularity at 0); 2 sign change(s) without a root (pole, jump or underflow)");
    expect(infoText([])).toBe("");
  });

  it("reads only the start's part of the engine table, so the worker's part stays out of the start chunk (G505f1)", () => {
    // enEngine.ts is in the start chunk (en.ts spreads enEngineShown); reading the worker's whole table `enEngine` from this
    // lazy chunk kept its worker-only part in the start: +1.6 kB raw, 62.96 kB gzip on a pin of 62.35 kB (run 2325's audit).
    const src = readFileSync(new URL("./enInfo.ts", import.meta.url), "utf8");
    expect(src).toMatch(/import \{ enEngineShown \} from "\.\/enEngine\.ts";/);
    expect(src.replace(/\/\/.*$/gm, "")).not.toMatch(/\benEngine\b(?!Shown|\.ts)/);
    expect(enInfo.integralDiverges).toBe("The integral does not converge");
    expect(enInfo.noValue).toBe("No value found");
  });
});

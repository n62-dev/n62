// SPDX-License-Identifier: GPL-3.0-or-later
// G505: the words of the info line of Solve and of the Function app's analysis. The engine gives codes (engine/infoCodes.ts); the
// views word them here, so a second language, or a rewording (R579), is a table edit. One entry per code, `{name}` a value of its args;
// the joins between parts (`; ` and `, `) are here too. English only so far; loaded with the apps' chunks.
import type { Info, InfoCode, InfoPart, ViaMethod } from "../engine/infoCodes.ts";
// enEngineShown, not enEngine: the start chunk carries enEngine.ts for en.ts; reading the worker's whole table from here kept
// its worker-only part in the start (G505f1, +1.6 kB raw)
import { enEngineShown } from "./enEngine.ts";

export const enInfo: Readonly<Record<InfoCode, string>> = {
  badVariable: "bad variable name {name}",
  knownAndUnknown: "a variable is both known and unknown",
  needAsMany: "need as many equations and guesses as unknowns",
  guessesNotReal: "guesses must be real numbers",
  giacError: "{text}",
  notPolynomial: "not a polynomial in {name} with numeric coefficients",
  constantNoRoots: "constant: no roots",
  prootCount: "proot returned {n} roots for degree {deg}",
  rootsCount: "found {count} roots for degree {deg}",
  note: "{text}",
  triedNoResult: "{method}: no result",
  triedPolishFailed: "{method}: polish failed",
  triedResidual: "{method}: residual {residual}",
  closedFormRefused: "{via}: solution of Giac's closed form refused as typed ({why})",
  noSolutionFromGuesses: "no solution found from the guesses ({tried})",
  solvedVia: "{via}, polished and substituted back",
  solvedViaAfter: "{via}, polished and substituted back (before: {before})",
  allRoots: "all {count} roots of a degree {deg} polynomial (Giac proot), polished and substituted back",
  badEquation: "bad equation",
  guessNotReal: "guess is not a real number",
  noRootFound: "no root found",
  exactZero: "f({at})=0",
  signChange: "sign change in [{a}, {b}]",
  narrowedDouble: "narrowed on the signs of f (f is a double)",
  narrowedNoDerivative: "narrowed on the signs of f (f′ or f″ has no number there)",
  exactRoot: "exact root (checked by CAS)",
  zeroOnInterval: "f is 0 on a whole interval here",
  removableSingularity: "no root (removable singularity at {at})",
  signChangesUndecided: "{n} sign change(s) not decided (f has no number inside, or no time left)",
  signChangesNoRoot: "{n} sign change(s) without a root (pole, jump or underflow)",
  closedFormRootsRefused: "root(s) of Giac's closed form refused as typed ({why})",
  noSignChange: "no sign change, Newton did not converge",
  newtonRoot: "no sign change: Newton + polish (even-multiplicity root or touch)",
  windowNotReal: "window is not real",
  xNotReal: "x is not a real number",
  boundsNotReal: "bounds must be real numbers",
  derivZero: "f'=0 ({inner})",
  inflection: "not a minimum or maximum (inflection)",
  derivNotDefined: "f' is not defined here ({text})",
  cornerExtremum: "corner: f' changes sign at {at}, where it is not defined",
  derivMatches: "exact derivative, matches a central difference",
  derivDisagrees: "exact derivative and central difference disagree (kink or jump?)",
  equalBounds: "a = b",
  integralDiverges: enEngineShown["error.integralDiverges"],
  noValue: enEngineShown["error.noValue"],
  romberg: "Romberg",
  rombergNoValue: "Romberg found no value",
  rombergDisagree: "Romberg and Gauss quadrature disagree",
  rombergNoConverge: "Romberg did not converge",
  exactIntegral: "exact integral",
  divergenceUnfinished: "divergence check did not finish",
  gaussDouble: "Gauss quadrature (double precision)",
  homeIntegral: "Home's integral",
  homeIntegralUnverified: "Home's integral (unverified)",
  rombergParts: "Romberg, against Romberg on two parts",
  rombergAgainstGauss: "Romberg, against Gauss quadrature",
  noSecondEstimate: "no second estimate",
  matchesGauss: "matches Gauss quadrature",
  disagreesGauss: "disagrees with Gauss quadrature",
};

/** A system solve's method, as words (`via` in the args). */
export const enInfoVia: Readonly<Record<ViaMethod, string>> = {
  hybridsj: "GSL hybridsj (exact Jacobian)",
  hybrids: "GSL hybrids",
  "giac-newton": "Giac Newton",
};

/** What sits between a part and the one before it: `, ` for these, `; ` for every other. */
const COMMA: ReadonlySet<InfoCode> = new Set<InfoCode>(["narrowedDouble", "narrowedNoDerivative", "matchesGauss", "disagreesGauss"]);

const isInfo = (v: unknown): v is Info => Array.isArray(v) && v.every((p) => typeof p === "object" && p !== null && "code" in p);

/** One value of a part's args, as text. */
function arg(key: string, v: unknown): string {
  if (isInfo(v)) return infoText(v);
  if (Array.isArray(v)) return v.join("; ");
  return key === "via" ? enInfoVia[v as ViaMethod] : String(v);
}

/** One part, as words. */
export function partText(p: InfoPart): string {
  const args: Record<string, unknown> = p.args ?? {};
  return enInfo[p.code].replace(/\{(\w+)\}/g, (m, k: string) => (k in args ? arg(k, args[k]) : m));
}

/** An info line, as words: its parts in order, `; ` between them (`, ` before the parts of COMMA). */
export function infoText(parts: Info): string {
  return parts.map((p, i) => (i === 0 ? "" : COMMA.has(p.code) ? ", " : "; ") + partText(p)).join("");
}

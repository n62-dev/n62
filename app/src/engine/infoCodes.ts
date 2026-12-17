// SPDX-License-Identifier: GPL-3.0-or-later
// G505: the info line of Solve and of the Function app's analysis, as codes. The engine says what happened ({ code, args }, a closed
// union); the views word it through the i18n table (i18n/enInfo.ts), the joins between parts included. No English here.

/** The method of a system's solve (GSL's two solvers, then Giac's own Newton): as a name in a `tried` part, as words in `via`. */
export type ViaMethod = "hybridsj" | "hybrids" | "giac-newton";

/** Each code and the values its words splice in. `undefined`: no values. A point, a bound or a residual is the text it has
 *  today (R516 moves those numbers to our formatter); `text` is Giac's or Home's own words, never ours. */
export interface InfoArgs {
  // refusals and failures of the request
  badVariable: { name: string };
  knownAndUnknown: undefined;
  needAsMany: undefined;
  guessesNotReal: undefined;
  giacError: { text: string };
  notPolynomial: { name: string };
  constantNoRoots: undefined;
  prootCount: { n: number; deg: number };
  rootsCount: { count: number; deg: number };
  /** an already worded message (a refusal's note, the fake engine's line) */
  note: { text: string };
  // a system's solve
  triedNoResult: { method: ViaMethod };
  triedPolishFailed: { method: ViaMethod };
  triedResidual: { method: ViaMethod; residual: string };
  closedFormRefused: { via: ViaMethod; why: string };
  noSolutionFromGuesses: { tried: Info };
  solvedVia: { via: ViaMethod };
  solvedViaAfter: { via: ViaMethod; before: Info };
  allRoots: { count: number; deg: number };
  // one equation (solve1)
  badEquation: undefined;
  guessNotReal: undefined;
  noRootFound: undefined;
  exactZero: { at: string };
  signChange: { a: string; b: string };
  narrowedDouble: undefined;
  narrowedNoDerivative: undefined;
  exactRoot: undefined;
  /** G844: f is 0 on a whole interval around the root (floor(x) on [0, 1)) */
  zeroOnInterval: undefined;
  removableSingularity: { at: string };
  signChangesUndecided: { n: number };
  signChangesNoRoot: { n: number };
  closedFormRootsRefused: { why: readonly string[] };
  noSignChange: undefined;
  newtonRoot: undefined;
  // the Function app's analysis
  windowNotReal: undefined;
  xNotReal: undefined;
  boundsNotReal: undefined;
  derivZero: { inner: Info };
  inflection: undefined;
  derivNotDefined: { text: string };
  /** G844: the extremum is a corner: f′ changes sign at `at`, where it has no value (abs(x) at 0) */
  cornerExtremum: { at: string };
  derivMatches: undefined;
  derivDisagrees: undefined;
  equalBounds: undefined;
  integralDiverges: undefined;
  noValue: undefined;
  romberg: undefined;
  rombergNoValue: undefined;
  rombergDisagree: undefined;
  rombergNoConverge: undefined;
  exactIntegral: undefined;
  divergenceUnfinished: undefined;
  gaussDouble: undefined;
  homeIntegral: undefined;
  homeIntegralUnverified: undefined;
  rombergParts: undefined;
  rombergAgainstGauss: undefined;
  noSecondEstimate: undefined;
  matchesGauss: undefined;
  disagreesGauss: undefined;
}

export type InfoCode = keyof InfoArgs;

/** One part of an info line. */
export type InfoPart = { [C in InfoCode]: { code: C; args: InfoArgs[C] } }[InfoCode];

/** An info line: its parts in order; the view joins them (the `;` and `,` are the view's, enInfo.ts). */
export type Info = readonly InfoPart[];

/** A part: `info("signChange", { a, b })`, `info("romberg")`. */
export function info<C extends InfoCode>(code: C, ...args: InfoArgs[C] extends undefined ? [] : [InfoArgs[C]]): InfoPart {
  return { code, args: args[0] } as InfoPart;
}

/** One part, as the list a result carries. */
export const only = <C extends InfoCode>(code: C, ...args: InfoArgs[C] extends undefined ? [] : [InfoArgs[C]]): Info => [info(code, ...args)];

/** The part of `parts` with `code`, if any (a caller branches on the code, never on the words). */
export const hasCode = (parts: Info, code: InfoCode): boolean => parts.some((p) => p.code === code);

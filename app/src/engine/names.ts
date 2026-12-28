// SPDX-License-Identifier: GPL-3.0-or-later
// G315: the lists of Giac's names and the prints of names, read by numeric.ts, complex.ts, converge.ts, literalPrec.ts and
// degrees.ts. Split from numeric.ts and converge.ts so none of those imports another for a name (the one value-import cycle,
// night review 2026-11-09 ca-7, 2026-11-14 ca-5). Synchronous, UI-free; only erasable TypeScript.
import type { Giac } from "./numeric.ts";
import { closing, KEYWORDS, names } from "./giacPrint.ts";
import { isAlias } from "./decisionAlias.ts";

/**
 * Functions whose floats the agreement check may trust without a second routine (docs/04 section 2.4 rule 3): the
 * decimal conversion itself and the elementary functions, which Giac evaluates with MPFR at any precision and which
 * every `≈` result of home.yaml already goes through (checked against the oracle). Every other function that returns
 * a float on the exact path is "unaudited" and gets ⚠ until it is in Find's tier 0 with a golden case (G4, EN7).
 * Audited for real arguments and for complex ones (G50, `tools/probes/complex-audit.ts`: sqrt, exp, ln, log,
 * log10, sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, asinh, acosh, atanh, abs, arg and sign on 12 complex
 * arguments at 12, 30 and 50 digits). Giac's complex atan takes the other side of its cut, so it is evaluated through
 * COMPLEX_DEFINITIONS (complex.ts); complex tanh was coth until patch 0003 (G75), and ln of a negative MPFR real and
 * acos met pi as a double until patch 0005 (G60). Any part Giac still prints as a double where MPFR digits were asked
 * confirms one digit fewer than it prints (shortDigits). Giac runs in radians in every mode (G46), so DEG reads
 * the same routines (the probe's DEG rows). G223f1: linreg and stats1 (G223, tier 0) and the word ops shl, shr, rotl,
 * rotr, bnot (G229's golden rows; Find tier 0 comes with G235) are ours, exact for exact data: a float comes from approx.
 */
export const AUDITED_FUNCTIONS: ReadonlySet<string> = new Set([
  "evalf", "approx",
  "sqrt", "exp", "ln", "log", "log10", "sin", "cos", "tan", "asin", "acos", "atan",
  "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
  "abs", "re", "im", "conj", "arg", "sign", "floor", "ceil", "round", "frac", "max", "min",
  "sigfig", "par", "eseries", "pasmedian", "paspercentile", "passem", "linreg", "stats1", "linterp", "shl", "shr", "rotl", "rotr", "bnot",
]);

/** The periodic functions: the trig names, the one list of them (converge.ts, degrees.ts and literalPrec.ts read it, G307f2). */
export const PERIODIC: ReadonlySet<string> = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);

// --- G53: the prints of names (the G38 decision code is in decisions.ts) ---------------------------------------------

/** G93: Giac's words whose lexer token is T_RETURN (define_unary_function_ptr5(…, T_RETURN) in the pinned tarball): the
 *  word alone parses as a call with no argument, so evaluating it to read its print runs it (`restart` alone is
 *  restart(), which purges every name; Home's complex audit asked it of `restart(1)`). Each is a built-in: its print is
 *  `'word'`, never asked. */
const RUNS_BARE: ReadonlySet<string> = new Set([
  "Archive", "Circle", "CopyVar", "CyclePic", "del", "DelFold", "DelVar", "deSolve", "DrawFunc", "DrawInv", "DrawParm",
  "DrawPol", "DrawSlp", "DrwCtour", "Exec", "EXPORT", "Fill", "Get", "GetCalc", "giac_assert", "goto", "Graph", "hasard",
  "Input", "InputStr", "label", "Line", "LineHorz", "LineTan", "LineVert", "lis", "lis_phrase", "NewFold", "NewPic",
  "Output", "Pause", "PopUp", "Prompt", "PtOff", "PtOn", "PtText", "PxlOff", "PxlOn", "RANDOM", "RandSeed", "RANDSEED",
  "RclPic", "read", "repete", "restart", "restart_modes", "restart_vars", "resultat", "RplcPic", "SetFold", "SortA",
  "SortD", "srand", "StoPic", "throw", "Unarchiv", "VIEWS", "ZoomRcl", "ZoomSto",
]);

/** G53: the prints of names that never change, per Giac instance (a fresh engine starts empty). */
const FIXED_PRINTS = new WeakMap<Giac, Map<string, string>>();

/** Giac's print of `name`, trimmed (`'sin'`, a stored function's definition, the name itself when free). A built-in
 *  (printed quoted) is reserved, Giac refuses to store into it: its print is asked once per Giac instance (G53:
 *  notBuiltin and callsStateful asked them on every Enter). G223f1: a keyword cannot be stored into either, and is
 *  answered as a built-in without asking: a bare `local`, `catch` or `else` is a Giac parse error, which the host's
 *  strict eval turns into the whole input's syntax error (`inc(1)` of a body with try/catch, through decidingStored); G360: a spelling of our alias lists too (decisionAlias.ts isAlias: rpn.cc's bare `CEILING` is a parse error). */
export function namePrint(giac: Giac, name: string): string {
  let fixed = FIXED_PRINTS.get(giac);
  if (!fixed) FIXED_PRINTS.set(giac, (fixed = new Map()));
  const known = fixed.get(name);
  if (known !== undefined) return known;
  if (askedBare(name)) return `'${name}'`;
  const out = giac.eval(name).trim();
  if (out === `'${name}'`) fixed.set(name, out);
  return out;
}

/** G847f1 (run 2138): the words of Giac's help (aide_cas) its parser refuses alone, beyond KEYWORDS and the aliases: a
 *  bare `LQ` or `SVD` (their lexer token wants the call) is a parse error, which Home's strict eval made the whole
 *  input's syntax error once icdfForms.ts asked every name of `LQ([[1,2],[3,4]])` before the run. Each is a built-in.
 *  names.test.ts checks every entry against Giac. */
export const PARSE_BARE: ReadonlySet<string> = new Set([
  "ASINH", "ATANH", "COND", "COSH", "EXP", "EndDlog", "LQ", "LSQ", "REDIM", "REPLACE", "SCALE", "SCALEADD", "SCHUR", "SVD", "SVL",
  "SWAPCOL", "SWAPROW", "WAIT", "alors", "begin", "by", "de", "end", "end_for", "end_if", "end_while", "faire", "ffaire", "ffonction",
  "ffunction", "fi", "fonction", "fpour", "fsi", "ftantque", "function", "intersect", "jusqu_a", "jusqua", "jusque", "non", "od",
  "option", "otherwise", "pas", "proc", "sinon", "stack", "union", "var",
]);

/** G394: a word Giac must never be asked alone (namePrint): it runs (RUNS_BARE), or Giac's parser refuses it bare. */
export const askedBare = (name: string): boolean => RUNS_BARE.has(name) || KEYWORDS.has(name) || PARSE_BARE.has(name) || isAlias(name);

/** A predicate for "`name` is not a Giac built-in" (a stored function, or a name Giac does not know): Giac prints a
 *  built-in quoted (`sin` → `'sin'`) and a stored function as its definition (`f` → `(x)->floor(x*10^12)`). */
export function notBuiltin(giac: Giac): (name: string) => boolean {
  return (name) => namePrint(giac, name) !== `'${name}'`;
}

// --- G924 (F647): the all-caps spellings Home cannot read -----------------------------------------------------------

export type SpellingRefusal = "upperSpelling";

/**
 * All-caps spelling → the command named. Census (G924): every command of the Find index whose all-caps spelling Home
 * answered with a syntax error while the command itself is read. Each is a Giac token that wants its call, and Home
 * asks Giac for the bare word (namePrint). CAS does not, and reads the line. G304's spellings (angles.ts ANGLE_ALIAS)
 * and the other spellings Home reads (CEILING, ABS: decisionAlias.ts; EXP, SVD: PARSE_BARE) are not here. Giac refuses
 * to store into each, so none is a user's name.
 */
const UPPER_SPELLING: Readonly<Record<string, string>> = {
  COLNORM: "colNorm", CONCAT: "concat", CONJ: "conj", CROSS: "cross", DELTALIST: "deltalist", DET: "det", DOT: "dot",
  IM: "im", INVERSE: "inverse", LINE: "line", MAKELIST: "makelist", MAKEMAT: "makemat", NOT: "not", PERM: "perm",
  PRINT: "print", QUOTE: "quote", RANK: "rank", RE: "re", RECT: "rect", ROWNORM: "rowNorm", RREF: "rref",
  SINH: "sinh", SIZE: "size", TANH: "tanh", TAYLOR: "taylor", TRACE: "trace", TRN: "trn",
};

/** Home's refusal in `words` (i18n error.upperSpelling, {name}: the host's), when `input` (typed Giac text) calls one
 *  of UPPER_SPELLING with an argument; else null. */
export function refusedSpelling(input: string, words: string): { code: SpellingRefusal; text: string } | null {
  for (const { name, call, open } of names(input, "typed")) {
    if (call && Object.hasOwn(UPPER_SPELLING, name) && input.slice(open + 1, closing(input, open, "typed")).trim() !== "")
      return { code: "upperSpelling", text: words.replace("{name}", UPPER_SPELLING[name]!) };
  }
  return null;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// The parser's tables (parse.ts): names, functions, relations, and its option and result types (R72 moved them out
// of parse.ts).
import type { ChipTable } from "./chips.ts";
import type { Json } from "./emit.ts";
import { GREEK_NAMES, LETTER_NAMES } from "../engine/standIns.ts";
import { CALL_NAME, isOwnName } from "../engine/ourNames.ts";
import { parseError } from "../i18n/enParser.ts";
import type { Names } from "../engine/nameRegistry.ts";
// G311: the letter tables live in engine/ (the library reader takes their stand-ins as the user's names)
export { LETTER_NAMES } from "../engine/standIns.ts";
/**
 * Greek letters are variable names (R18), never units (μ, Ω) or Giac's own names. Giac reads most of them as plain
 * names, but some are taken: `epsilon` is a setting (it evaluates to 1e-12), `Gamma` is the Gamma function and cannot
 * be stored, `beta`, `gamma` stay clear of the Beta and Euler names, and `Phi`, `Psi` are reserved (`Psi:=3` is
 * refused, R18f1). Those get a trailing `_`, which Giac's latex()
 * draws as the letter and a stray `_` (render/tidy.ts removes it). One letter is one name: \epsilon and \varepsilon,
 * \phi and \varphi, \theta and \vartheta are the same variable.
 */
export const GREEK: Readonly<Record<string, string>> = Object.fromEntries([
  // R260f1: read off engine/standIns.ts GREEK_NAMES, one table (the start chunk holds that file, not this map): each
  // name's command is the name without its `_`, and the three var forms are the same letters
  ...GREEK_NAMES.filter((n) => n !== "-").map((n) => [n.replace(/_$/, ""), n]),
  ["varepsilon", "epsilon_"], ["vartheta", "theta"], ["varphi", "phi"],
]);
export const letterName = (v: string): string => LETTER_NAMES[v] ?? v;
export const CONSTS: Record<string, string> = {
  pi: "Pi", exponentialE: "ExponentialE", imaginaryI: "ImaginaryUnit", infty: "PositiveInfinity",
};
/** R550: the constants as the key draws them, by their MathJSON atom: no store target (Giac keeps pi, i, exp(1) and inf). */
export const CONST_TARGETS: Readonly<Record<string, string>> = { Pi: "π", ImaginaryUnit: "i", ExponentialE: "e", PositiveInfinity: "∞" };
/** The refusal for a ▶ or := target that is one of those atoms (read from the tree the parser built, not from text). */
export const refuseConstTarget = (target: Json): Json => {
  if (typeof target === "string" && Object.hasOwn(CONST_TARGETS, target)) throw parseError("parse.builtInName", { name: CONST_TARGETS[target] as string });
  return target;
};
/** LaTeX function command -> MathJSON head. */
export const FUNCS: Record<string, string> = {
  sin: "Sin", cos: "Cos", tan: "Tan", cot: "Cot", sec: "Sec", csc: "Csc",
  arcsin: "Arcsin", arccos: "Arccos", arctan: "Arctan",
  sinh: "Sinh", cosh: "Cosh", tanh: "Tanh",
  ln: "Ln", log: "Log", lg: "Lg", exp: "Exp", det: "Determinant",
  gcd: "Gcd", lcm: "Lcm", max: "Max", min: "Min", arg: "Arg", Re: "Re", Im: "Im",
};
export const INVERSE: Record<string, string> = {
  Sin: "Arcsin", Cos: "Arccos", Tan: "Arctan", Sinh: "Arsinh", Cosh: "Arcosh", Tanh: "Artanh",
};
export const RELATION: Record<string, string> = {
  "=": "Equal", "<": "Less", ">": "Greater", lt: "Less", gt: "Greater",
  ne: "NotEqual", neq: "NotEqual", le: "LessEqual", leq: "LessEqual", ge: "GreaterEqual", geq: "GreaterEqual",
};
/** Names that become function calls when followed by parentheses (single letters need to be listed). */
export const NAMED_FUNCS = new Set(["abs", "sqrt", "floor", "ceil", "round", "sign", "gcd", "lcm", "max", "min", "det", "mod"]);
/** R18: the logic words of the Shift + 6 palette written as calls, by their name in \operatorname. EQ is the G2's
 *  list command (G2 item 32): equality of the two whole objects, Giac's == (Giac has no EQ). */
export const LOGIC_FUNCS: Readonly<Record<string, { head: string; args: number }>> = {
  NOT: { head: "Not", args: 1 },
  EQ: { head: "EqualTest", args: 2 },
};
export const ABS_LIKE: Record<string, string> = { abs: "Abs", sign: "Sign", floor: "Floor", ceil: "Ceil", round: "Round" };
export const FACTOR_CMDS = new Set([
  "frac", "dfrac", "tfrac", "sqrt", "binom", "overline", "int", "sum", "prod", "lim", "begin",
  "operatorname", "mathrm", "mathit", "res", "ans", "const",
]);

/** R281, R804f1: a name after ▶ (the store sheet's `\operatorname{rate}`) that is one of N62's own (`sigfig:=7` would replace our
 *  definition, ourNames.ts isOwnName: the library reader's test too) or a word of these tables (`sin`, `pi`) is refused
 *  with the reason. Giac's other functions are not listed here: Giac answers `mean:=5` with a value (its warning and 5),
 *  not an error, and stores nothing, which the engine host refuses with these words (G354, host.ts unstored); a name
 *  Giac lets take a value (`D`, `E`, `I`, `O`) stores. */
export const storeRefusal = (name: string): ["parse.ourName" | "parse.builtInName", { name: string }] | undefined => {
  const own = isOwnName(name);
  if (own || [FUNCS, CONSTS, LOGIC_FUNCS, ABS_LIKE, CALL_NAME].some((t) => Object.hasOwn(t, name)) || NAMED_FUNCS.has(name)) return [own ? "parse.ourName" : "parse.builtInName", { name }];
};
/** The refusal as the parser throws it (storeRefusal), at Enter. */
export const refuseStore = (name: string): void => {
  const [key, vars] = storeRefusal(name) ?? [];
  if (key) throw parseError(key, vars);
};

/** Letters that start a base prefix after a lone 0 (0x, 0b, 0o, docs/04 5.4), and their base; parse.ts reads the
 *  capital as the same prefix (R304). */
export const BASE_PREFIX: Readonly<Record<string, number>> = { x: 16, b: 2, o: 8 };

export interface ParseOptions {
  /** Single letters that name functions when followed by parentheses. Default f, g, h. */
  userFunctions?: ReadonlySet<string>;
  /** R258: the stored values `\operatorname{name}` names (latex-to-giac.ts userValuesOf); absent where stored names are
   *  not read (Function, Solve). */
  userValues?: ReadonlySet<string>;
  /** R630: the stored values that hold a list or matrix (latex-to-giac.ts userArraysOf): a bracket after one gives its element. */
  userArrays?: ReadonlySet<string>;
  /** R356: the name registry (engine/nameRegistry.ts), through which a name token (`\operatorname{…}`, its subscript) is read;
   *  without it a name token not stored is refused, as in Function and Solve (input/parseNames.ts). */
  registry?: Names;
  /** Not read (R57f1: parsing never depends on the decimal mark); kept for the golden rows' options. */
  decimalComma?: boolean;
  /** The entry's chip table: the values of its \res, \ans and \const chips (input/chips.ts). */
  chips?: ChipTable;
  /** R65 (Home): a result chip that is not exact goes in as its name `pasr_<k>` (chip-giac.ts chipName), listed in
   *  ParseInfo.named for the engine (G49), not as its value. */
  chipNames?: boolean;
  /** R28, the unit view (docs/04 4.3): a prompt after a number is its unit slot, `\pm` after a number its standard
   *  uncertainty, a constant chip stays a constant and `\to` before the last prompt marks the end slot. */
  units?: boolean;
}

/** R28: what units mode found besides the formula, for G16's UnitRequest. */
export interface UnitsInfo {
  /** The prompt ids of the unit slots in the order written: `pasu<i>` is slots[i-1]. */
  slots: string[];
  /** Find constant ids without "const:": `pask<j>` is consts[j-1]; a constant used twice is one entry. */
  consts: string[];
  /** The prompt id of the end slot after `\to`, if there is one. */
  end?: string;
  /** R271: the result chips read as a σ after ±, in the order written (`pasws<j>` is sigmas[j-1]): the chip's key, and
   *  the index in `slots` of the value's unit slot (null: the value has none). */
  sigmas?: { key: string; slot: number | null }[];
  /** R365: each typed value ± σ (σ a number or a result chip, R271) in the order read, which is the order of its input
   *  among the terms (units/build.ts uncertainValues): its place in the parsed LaTeX from the value's first character to
   *  the σ's last (its % with it, R104; a sign before it not), the prompt id of the unit slot right after it, and `neg`
   *  when a unary minus went inside it (negateUncertain: -20 ± 0.5 is pasupm(-20,0.5)). The sheet's labels (budget/rows.ts). */
  typed?: { from: number; to: number; slot?: string; neg?: true }[];
  /** R346: the free names (a letter, with its subscript, a Greek letter, a name token; never a call's name or a name bound by
   *  ∫, ∑, ∏, d/dx, lim, → or |ₓ₌ₐ) that appear outside a script (an exponent, a root's index, a log's base, a bound), in
   *  written order: the engine name, `at` the LaTeX index right after its first such appearance (where the unit view puts its
   *  slot, unitFormula.ts slotFormula), and the prompt id of the slot read right after a name, if any. */
  names?: { name: string; at: number; slot?: string }[];
  /** R346: the whole formula is one name times its slot: that slot's index in `slots` (G387's `lone`). */
  lone?: number;
  /** R348: the line has one top-level `=` (an equation: the unit view gives it no end slot). */
  equation?: true;
}

/** What the parser found besides the expression. */
export interface ParseInfo {
  json: Json;
  /** A chip whose value is not exact was used, so the result cannot be marked "=" (docs/04 2.4). */
  inexact: boolean;
  /** R63: a chip's unit was dropped (Home has no units); a ratio unit is not, its chip is its pure number (G782). */
  unitDropped?: true;
  /** R1060: with `unitDropped`: the line stores that chip alone, so the name keeps the unit (G371). */
  unitStored?: true;
  /** With `chipNames`: the chips that went in by name, keyed by that name (`pasr_<k>`, R40 `pasc_<id>`). */
  named?: ChipTable;
  /** G914: without `chipNames` (CAS): the inexact chips and constants put in as values, keyed as `named`. */
  loose?: ChipTable;
  /** Units mode only. */
  units?: UnitsInfo;
  /** R356: the displays read as name tokens that the registry does not hold yet, under their proposed engine names; the
   *  caller allocates them (input/parseNames.ts withNames) before the Giac text is final. */
  names?: Record<string, string>;
}

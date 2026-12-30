// SPDX-License-Identifier: GPL-3.0-or-later
// The unit evaluator's input and output (P15, docs/04 4.2 and 8.2). R24a's slot model and R28's units mode produce
// a UnitRequest; Calc.units() builds it into a UnitJob with the Find index's factors (main thread) and the Giac
// worker evaluates the job. Types only.
import type { PrecisionWarn } from "../engine/format.ts";
import type { HomeResult } from "../engine/homeEval.ts";
import type { CheckRefusal } from "../engine/converge.ts";
import type { Chip } from "../input/chips.ts";

/** One factor of a slot: a Find unit id with an optional Find prefix id and a power. */
export interface UnitToken {
  /** A prefix id without "pfx:" ("k", "u", "Mi"). */
  prefix?: string;
  /** A unit id without "unit:" ("m", "h", "ohm", "km/h"). */
  unit: string;
  /** An integer or p/q ("2", "-1", "1/2" for √); default "1". The prefix is inside the power: km² = (km)². */
  power?: string;
}

/** A unit slot: its factors in order; from index `per` on they are below the ÷ (absent: no ÷). */
export interface UnitSlot {
  tokens: UnitToken[];
  per?: number;
}

export interface UnitRequest {
  /** Giac text from our parser in units mode: `pasu1`, `pasu2`, … for the slots, `pask1`, … for the constants. A
   *  slot multiplies the number before it (`72*pasu1`). An uncertain value is `pasupm(value,sigma)` (G18): sigma is
   *  the standard uncertainty in the same unit, and each one is an independent input; a result chip's is
   *  `pasupm(value,sigma,key)`, one input per key (R115: one chip used twice is one input, decisions R61). */
  formula: string;
  /** slots[i] is `pasu<i+1>`. */
  slots: UnitSlot[];
  /** Find constant ids without "const:"; consts[i] is `pask<i+1>`. A constant carries its dimension. */
  consts?: string[];
  /** The end slot "→ should be". */
  end?: UnitSlot;
  /** R271: the result chips after ±, `pasupm(value,sigma,pasws<j>)` is sigmas[j-1]. */
  sigmas?: SigmaChip[];
  /** R271f1: the facts of the σ chips that went in as values (Chip.uncFacts): they limit σ as a chip after ± does. */
  uncChips?: SigmaFacts[];
  /** R315f1: the stored names with a unit read as result chips with a slot (input/unitFormula.ts SlotFormula.names), for
   *  the row (units/row.ts UnitRow.slotNames) and the job (UnitJob.names). */
  names?: string[];
  /** G387: a formula result is asked for (R346's parser sets it; nothing in the app does before): letters with units and
   *  no values give a FormulaResult instead of "Not a number". Calc.units types the answer by it (calc/port.ts). */
  letters?: true;
  /** G387: the names that took a slot (R346's parser): a free one has that unit, a free one not in it is a pure number
   *  (FormulaResult.free); R121's note leaves out a stored one. */
  slotted?: string[];
  /** G387: the whole formula is one name times slots[lone] (R346's parser): °C or °F alone in that slot read the name as
   *  their number (`T*{oC}` → K is T + 5463/20), as they read a typed number. */
  lone?: number;
}

/** G387: a request typed without the formula result (every request until R346): Calc.units answers it with a Quantity. */
export type NumberRequest = UnitRequest & { letters?: never };

/** R271: a result chip as the σ of a typed value: the value's unit slot (index in `slots`, null for none), the chip's
 *  unit (absent: none, so σ is in the value's unit) and the facts it was shown with. */
export interface SigmaChip {
  slot: number | null;
  unit?: UnitSlot;
  reliableDigits: number | null;
  warn?: PrecisionWarn;
}

/** What the worker evaluates: Giac text with every unit and constant replaced by factor × dimension symbols. */
export interface UnitJob {
  expr: string;
  /** G319: `expr`'s number part, each slot and constant as its factor (no dimension symbols; rad as 1/pasdeg, so the
   *  parser's degree factor reads an angle in rad as pasua does): the text Home's refusals are asked of. */
  number: string;
  /** G35: `expr` with each number beside a slot or constant replaced by its own symbol pasz<n>, for the dimension check:
   *  a term worth 0 (`0 m + 1 s`) or terms that cancel (`5 m − 5 m + 1 s`) keep their dimension there. */
  check?: string;
  /** G35: `check` has a sum, where a term can vanish: it is evaluated with the value. Without one it is needed only
   *  when the value is 0 (its dimension). */
  checkSum?: true;
  /** The end slot's factor × dimension symbols. */
  end?: string;
  /** The end slot is an absolute temperature (°C, °F): the offset b in K = a·x + b, as exact text (end holds a). */
  endOffset?: string;
  /** The end slot is a logarithmic unit: the level as Giac text of `pasux`, the ratio to the end slot's reference
   *  (end holds the reference, 1 mW for dBm): `20*log10(pasux)` for dB. */
  endLog?: string;
  /** The source is an absolute temperature (°C, °F), already in K: a value below 0 K is refused. */
  absTemp?: true;
  /** G370, G385: the job holds temperature differences T1 − T2 (the whole formula or bracketed groups, their slots
   *  intervals): each temperature as a number in K; one below 0 K is refused. */
  kelvin?: string[];
  /** G316: the dimension key of an absolute temperature source (K1). Its job has no `check`, and at absolute zero its
   *  value is an exact 0, which holds no dimension symbol: the 0 has this dimension, not a pure number's. */
  sourceDim?: string;
  /** The end slot as text ("m/s", "cm²"), the unit of the result then. */
  endUnit?: string;
  /** R60: the end slot's tokens, the unit the result is in (Quantity.shownSlot). */
  endSlot?: UnitSlot;
  /** Without an end slot: the typed units the result may be shown in, best first (G25). The first whose `dim` is the
   *  result's dimension is used; none: SI with an SI prefix. */
  shows?: ShownUnit[];
  /** G801: without an end slot, the constants' own units (J·s for h, constUnits in build.ts), best first: the first whose
   *  `dim` is the result's dimension is used when that dimension has no named or single-base SI unit (J, m). */
  constUnits?: ShownUnit[];
  /** G32: the symbol of an rpm or rev typed in a slot (a count of cycles, not an angle), for the refusal that names it. */
  cycle?: string;
  /** G161: the kinds of power (W, VA, var) the slots and the end slot name, when there are two or more: refused. */
  powers?: string[];
  /** G40: a cycle unit (rpm, rev, Hz or a unit made of them) in a slot or the end slot: no rad is dropped at the end
   *  slot (G32's refusal, or the mismatch, stays). */
  cycles?: true;
  /** A constant with an uncertainty went in: never "=" (decisions M4-4), as in Home. */
  inexact: boolean;
  /** Uncertain inputs (G18): `expr` is the formula with a free symbol per uncertain value, which the worker
   *  differentiates; `expr` above has them replaced by their values. */
  unc?: { expr: string; vars: UncVar[]; chip?: SigmaFacts };
  /** R315f2: UnitRequest.names, the stored names read as result chips with their unit: R121's note leaves out exactly these
   *  (engine/host.ts units), so a name the view read as a plain number (no unit stored, or one it cannot read) is named. */
  names?: string[] | undefined;
  /** G387: UnitRequest.letters; UnitRequest.slotted (R121's note leaves them out, a formula result's `free` too). */
  letters?: true | undefined;
  slotted?: string[] | undefined;
  /** G387, with `letters`: the symbols of the constants with a σ, once per use (FormulaResult.sigmaConsts). */
  sigmaConsts?: string[];
  /** G388: the formula is an equation (a top-level `=`, which the host reads from the bridge's tree): each side's job of
   *  its own slots and constants (equationJob.ts), shown in the same units. `expr` is `(left)=(right)`. */
  sides?: [UnitJob, UnitJob];
}

/** R271: the worst facts of the result chips read as a σ: the fewest confirmed digits, and a ⚠ reason. */
export interface SigmaFacts {
  reliableDigits: number | null;
  warn?: PrecisionWarn;
}

/** A unit typed in the formula's slots, as a unit to show the result in. */
export interface ShownUnit {
  /** "N·m", "km/h". */
  text: string;
  /** Its dimension key, as the index writes it. */
  dim: string;
  /** Its exact factor to SI base units as Giac text ("1", "1000", "pi/180"). */
  factor: string;
  /** R60: the tokens it came from, merged as `text` reads (the positive powers, then the ones below the ÷). */
  slot: UnitSlot;
}

/** An uncertain input: the symbol `pasv<n>` stands for a value with a standard uncertainty (Giac text of both). */
export interface UncVar {
  name: string;
  value: string;
  sigma: string;
  /** R271: σ is a result chip's value: the evaluator checks it is real and not below 0. */
  chip?: true;
  /** G271: the input's key for this answer: `pasl_<leaf>` a basis leaf (G81), `pasr_<k>` a result chip (R115, k the
   *  row of one run), else a constant's id; absent for a typed ± (and a typed value with a chip as σ). */
  key?: string;
}

export interface Quantity {
  /** The number in `unit`. Home's facts (display at the digits
   *  setting, value, exactRational, reliableDigits, full, warn, exact), so markOf() marks it as Home. */
  value: HomeResult;
  /** The dimension key, as the index writes it ("kg1m1s-2"; "" for a pure number). A result 0 keeps the
   *  dimension of its terms (G35); null only for a 0 with no slot or constant in it. */
  dimension: string | null;
  /** The unit `value` is in (G25): the end slot as typed; without one the units typed in the slots when they fit the
   *  result's dimension (`5 N × 2 m`: "N·m"), else the SI unit with an SI prefix ("µs", "kJ", "m/s"). "" for a pure
   *  number and a 0 with no unit in it. */
  unit: string;
  /** The dimension as text ("L·T⁻¹", "M·L²·T⁻²", "1" for a pure number); null when `dimension` is. */
  dimensionText: string | null;
  /** R60: `unit` as tokens: the end slot, the typed unit chosen (ShownUnit.slot), else the SI unit with its prefix (° in
   *  DEG, K for an absolute temperature). Absent for a pure number and a 0 with no unit in it. */
  shownSlot?: UnitSlot;
  /** R60: the SI unit with the SI prefix that puts this value from 1 to 999 ("mm", "kJ", "µs"; a unit that takes
   *  no prefix as it is: "m/s", "m²"), whatever unit is shown: the alternatives' second chip. "" without a dimension. */
  siPrefixed: string;
  /** Giac's exact text of the number in SI base units. Absent for an exact 0, or when the text is too long to keep. */
  si?: string;
  /** G18, G41: the uncertainty (first and second order) of a result with uncertain inputs (the value is then never "="). */
  unc?: Uncertainty;
  /** G40: a note on how the result was read (i18n, messages.ts unitNoteText): one rad dropped at the end slot, or a
   *  cycle unit (rpm, rev) in a product, whose value counts turns and has no 2π. */
  note?: UnitNote;
  /** R121: the user names (the definitions log's values) the formula read as pure numbers, in the order they appear: a
   *  name stands for a value typed earlier, which Home keeps without a unit. Absent when it read none. */
  names?: string[];
  ms: number;
}

/** G387 (docs/04 4.2): the answer to a request with `letters` whose value holds free names only: the formula in the shown
 *  unit, never a number. */
export interface FormulaResult {
  /** Giac's text of the value in `unit`, as Giac left it: in radians, DEG's angles written out (`sin(pi*t/180)`). */
  expression: string;
  /** As Quantity's (a formula is never 0, so never null). */
  dimension: string;
  dimensionText: string;
  /** The end slot, else the typed unit that fits, else coherent SI without a prefix (a formula has no size). */
  unit: string;
  shownSlot?: UnitSlot;
  /** No constant with a σ, no float in the expression, no stored name with inexact facts. */
  exact: boolean;
  /** The free names with no unit (not slotted), in the order they appear: each a pure number (the note says so). */
  free: string[];
  /** R347: the formula calls sin, cos or tan (the bridge's heads of its print, evaluate.ts formulaOf): in RAD its key says
   *  "angles in rad". */
  trig?: true;
  /** The symbols of the constants with a σ: σ needs values (the note says so). */
  sigmaConsts?: string[];
  note?: UnitNote;
  /** R121: as Quantity's. */
  names?: string[];
  ms: number;
}

/** G387: the answer is a formula, not a Quantity. */
export function isFormula(r: Quantity | FormulaResult | UnitCheck | UnitError): r is FormulaResult {
  return "expression" in r;
}

/** G388 (docs/04 4.3): an equation's verdict. Both sides have `dimension`; `unit` is the left side's shown unit ("" for a
 *  pure number). `values`: each side as it alone would show (the right one in the left one's unit when it has it), absent
 *  when a side holds free letters. `equal`: the two exact values compared exactly; absent when they are not compared (a
 *  side not exact: a float, a σ, an inexact constant; or a difference Giac could not decide). */
export interface UnitCheck {
  kind: "check";
  dimension: string;
  dimensionText: string;
  unit: string;
  values?: [Quantity, Quantity];
  equal?: boolean;
  /** R121: as Quantity's, the stored names the equation read as pure numbers. */
  names?: string[];
  ms: number;
}

/** G388: the answer is an equation's verdict. */
export function isCheck(r: object): r is UnitCheck {
  return "kind" in r && r.kind === "check";
}

/** G40 (decisions.md "Angles in the unit view"). */
export type UnitNote =
  /** The end slot's dimension differs from the result's by one rad (ω·r → m/s, τ·θ → J): rad = 1 was dropped. */
  | { note: "radDropped" }
  /** rpm or rev times another dimension: the value counts turns (a feed per turn is right, a speed at a radius needs
   *  2π·r·n); `unit` is its symbol. */
  | { note: "cycle"; unit: string };

/** G41: why a σ is shown with ⚠ (i18n, messages.ts unitWhyText). */
export type UncWhy =
  /** The second-order part is more than 10 % of σ²: first order does not hold here. */
  | "order2"
  /** An input's x ± 2σ reaches a point where f or its derivative is not defined. */
  | "singular"
  /** G143: an input's x ± 2σ reaches a jump of a step function (floor, ceil, round, trunc, frac, sign, Heaviside). */
  | "jump";

/** σ² = Σᵢ (∂f/∂xᵢ)² uᵢ² + Σᵢ Σⱼ [½ (∂²f/∂xᵢ∂xⱼ)² + ∂f/∂xᵢ · ∂³f/∂xᵢ∂xⱼ²] uᵢ² uⱼ² over independent inputs (G18, G41;
 *  GUM 5.1.2, note), in the same unit as the value. */
export interface Uncertainty {
  /** σ with Home's facts (display at the digits setting). */
  value: HomeResult;
  /** σ to 2 significant digits (docs/04 2.6), trailing zero kept: "1.2", "0.10". */
  text: string;
  /** The value rounded to σ's last digit, then " ± " and σ: "39.5 ± 1.2". */
  shown: string;
  /** G273: U = 2σ at 2 significant digits, from the unrounded σ ("2.5" where 2 × the shown 1.2 would give 2.4); absent for a σ of 0. */
  expanded?: string;
  /** G273: σ/|y| in per cent at 2 significant digits; absent for a value of 0, a σ of 0, and where the zero is arbitrary
   *  (an absolute temperature, °C and °F, or a level). */
  relative?: string;
  /** G273: the short form "39.5(12)": the value rounded to σ's last place with the standard uncertainty σ in brackets;
   *  absent for a σ of 0 and when the value's digits do not reach σ's last place (uncertainty.ts shortForm). */
  short?: string;
  /** G41: present when σ carries ⚠, with the reason. */
  why?: UncWhy;
  /** R271: σ took a result chip's facts; the result's mark is then the worse of the value's and σ's. R271f1: σ's facts
   *  (its confirmed digits, its ⚠ reason), decided once here; the value's facts hold them (units/sigmaFacts.ts). */
  chip?: SigmaFacts;
  /** G271: each input's share of σ², in the order of UnitJob.unc.vars, the dimension symbols set to 1, in the shown
   *  unit: `t` = (∂f/∂xᵢ)² uᵢ², `uy` = |∂f/∂xᵢ · uᵢ| (decimal text, 30 digits); `key` the input's (UncVar.key). With
   *  `second` (the second-order part of σ², GUM 5.1.2 note) σ² = Σ t + second when that is above 0. Both absent when a
   *  term is not a plain decimal. The row keeps them (units/row.ts). */
  terms?: { key?: string; t: string; uy: string }[];
  second?: string;
  /** R286: with `chip`, the value's confirmed digits σ's limit gives (sigmaFacts.ts limitDigits): the view's ⚠ sits before
   *  σ when the value's facts hold this one. */
  limit?: number | null;
}

/** A refusal. The message is built by messages.ts from the i18n table. */
export type UnitError =
  /** Terms or the end slot do not fit: the dimension keys (two or more; the end slot's last). G391: with the end slot,
   *  `units` names both sides: the unit the result is shown in without the end slot ("" for a pure number), the end slot as typed. */
  | { error: "dimension"; dims: string[]; end?: true; units?: [string, string] }
  /** An absolute temperature (°C, °F) or a logarithmic unit anywhere but alone (G17: alone it converts), a unit with
   *  no exact factor (G13); `unit` is its symbol. */
  | { error: "temperature" | "logarithmic" | "nofactor"; unit: string }
  /** G370: T1 − T2 of two temperature scales (K − °C, °C − °F): their symbols, as typed. */
  | { error: "scales"; units: [string, string] }
  /** G385: T1 − T2 of one scale among more terms without brackets (80 °C − 20 °C + 5 K): brackets make it a difference. */
  | { error: "bracket" }
  /** G577: an absolute temperature (°C, °F) refused in a formula that holds a sum (20 °C + 30 °C): `unit` its symbol. */
  | { error: "absoluteInSum"; unit: string }
  /** G32: rpm or rev against an angle (rad); `unit` is its symbol. */
  | { error: "cycle"; unit: string }
  /** G161: W, VA and var meet (a conversion or a sum): they differ by the power factor, not by a unit factor. */
  | { error: "power" }
  /** The level of a value at or below 0, or an absolute temperature below 0 K. */
  | { error: "level" | "belowzero" }
  /** A function of a quantity with units (sin, cos and tan take an angle or a pure number). */
  | { error: "function" }
  /** R1086: the value is a list, vector or matrix. */
  | { error: "list" }
  /** G35: a division by 0 (Giac's infinity or undef). */
  | { error: "divzero" }
  /** G35: a ± in the power of a unit (m^(2 ± 0.1)): σ would need ln of a unit. */
  | { error: "uncpower" }
  /** R271: a result chip after ± is negative or not a real number. */
  | { error: "sigma" }
  /** R271: a result chip after ± has another dimension than the value's unit: the two dimension keys, σ's first. */
  | { error: "sigmadim"; dims: [string, string]; units?: never }
  /** G35: a minus before a bracketed °C, °F or level quantity, −(5 °C): the minus belongs on the number. */
  | { error: "minus"; unit: string }
  /** G387: a formula result with a ± (typed, a chip's or a stored name's σ) beside a free letter: σ needs every value. */
  | { error: "uncletters" }
  /** G387: a formula result whose text passes FULL_LIMIT (state/results.ts). */
  | { error: "toolong" }
  /** The number part is not a number (a free name): Giac's text of it. */
  | { error: "symbolic"; detail: string }
  /** G394: the formula reads a name Giac holds now (the name registry's re-check, calc/readRefusal.ts): its note. */
  | { error: "owned"; note: string }
  /** G319: Home's refusal of the formula's number part (a division by zero through an infinity, a divergent integral or
   *  series, no limit, no value found): worded with Home's message (`error.<code>`, enEngine.ts). */
  | { error: "refused"; code: CheckRefusal }
  /** G388: a relation other than `=` (<, ≤, >, ≥, ≠, ==) at the top: the view checks equations only. */
  | { error: "relation" }
  /** G388: an equation with an end slot: both sides are shown in one unit already. */
  | { error: "equationEnd" }
  /** G388: two `=` or more (a = b = c): an equation has two sides. */
  | { error: "equationMany" }
  /** G390: the line stores a name (`x:=3 m`, `3 m ▶ x`, sto, purge): the unit view does not store, it would leave our dimension symbols in the name. */
  | { error: "store" }
  /** G234: a unit of your own that no definition has (deleted, or a restore without it): `name` is its name. */
  | { error: "own"; name: string }
  /** Anything else (a syntax error, a timeout, a bad request): the detail is for the log, not for the user. */
  | { error: "engine"; detail: string };

export function isUnitError<T extends object>(r: T | UnitError): r is UnitError {
  return "error" in r;
}

/** R63 (docs/04 4.3 "The way back"): what a unit-view result keeps as a Home history row (HistoryItem.units) besides
 *  Home's own fields, which hold the number and its facts (Quantity.value, by Home's rule). Stored with the history and
 *  read back unchecked: the chip is checked where it is used (session.chipFor: validChips; its unit through
 *  input/chipUnit.ts), the slots by units/row.ts rowSlots, and the two LaTeX texts are drawn as a stored result is. */
export interface UnitRow {
  /** The request's filled slots and end slot by prompt id (`u2`, `end`): the units key on the row shows them again. */
  slots: Record<string, UnitSlot>;
  /** G932: a store from Units (state/storeRow.ts), a Home run: its `unc` has no `terms`, the row's own are its σ's
   *  shares, as Home's (budget/rows.ts). */
  stored?: true;
  /** Quantity.unit, .dimension and .dimensionText. */
  unit: string;
  dim: string | null;
  dimText: string | null;
  /** σ as the view showed it: all of Uncertainty but its `value` (G273: text, shown, expanded, relative, short, why,
   *  terms, second; R271f1: a σ from a result chip with its facts, Uncertainty.chip, which the row's own facts already hold:
   *  readValueFacts checks those when the history is read back). A row stored before G273 has text and shown only. */
  unc?: Omit<Uncertainty, "value">;
  note?: UnitNote;
  /** R121: the note on the names the formula read as pure numbers, as the view showed it (messages.ts unitNamesText). */
  names?: string;
  /** R315f1: the stored names with a unit the formula read as result chips, each with its slot (input/unitFormula.ts
   *  SlotFormula.names): Giac names in the order they first appear. The slot ids in `slots` follow from them. */
  slotNames?: string[];
  /** R346: the request had a name slot (UnitRequest.letters), so `slots` has R346's ids: every name's slot after the
   *  numbers' (input/unitFormula.ts rowIds). A row without it is R315's (or has no name slot), whose slotNames[k] had u(N+k+1). */
  letters?: true;
  /** R886: σ's warning as the view showed it (messages.ts unitWhyText of `unc.why`): the row's reason line. */
  why?: string;
  /** What the row draws after Home's number: ± σ (± ⚠σ with a `why`, R886), then the unit set apart (smaller, muted, upright). */
  latex: string;
  /** The same as plain text (R63f1: ` ± σ m²`), joined to Home's number for Copy as shown and the row's data-text. */
  text: string;
  /** The request as the row draws it: the line with each filled slot's unit after its number, and → the end slot. */
  input: string;
  /** R61's quantityChip; absent when the result gives none (the row then goes on the line as drawn). */
  chip?: Chip;
}

/** G500 (S45): the worker's answer to Solve's dimension read (engine/unitDims.ts, MathEngine.unitDims): the dimension keys
 *  of the unknowns, in request order, and of the equations; or a refusal, whose `eq` counts from 1. */
export type UnitDims = { unknowns: string[]; equations: string[] } | SolveUnitError;

/** G500: why Solve's unit job is refused (units/solveJob.ts solveUnitErrorText words it). `eq` is the equation's place in
 *  the request, from 1. */
export type SolveUnitError =
  /** Two terms without an unknown of equation `eq` differ: the first two, as dimension texts ("L", "T"; "1" a pure number). */
  | { error: "dimension"; eq: number; dims: [string, string] }
  /** No dimension of the unknowns fits equation `eq`, though no two terms without one differ (X² + X = 4 m²). */
  | { error: "nofit"; eq: number; name: string }
  /** The equations leave the unit of `name` open; `system` with more than one equation. */
  | { error: "unfixed"; name: string; system?: true }
  /** `name` stands only inside functions, so it was read as a pure number, and `fn` then refuses its argument. */
  | { error: "inside"; name: string; fn: string }
  /** A ± in an equation: Solve has no σ yet. */
  | { error: "uncertainty" }
  /** A refusal in the unit view's words; no `eq`: it is a known's or an unknown's own unit, or the engine's. */
  | { error: "unit"; eq?: number; why: UnitError };

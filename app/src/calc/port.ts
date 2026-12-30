// SPDX-License-Identifier: GPL-3.0-or-later
// What the views need from the maths engine. The real implementation (calc/engine.ts) wraps MathEngine;
// the UI never talks to Giac directly (CLAUDE.md).

import type { ComplexValue, NumberFormat as EngineFormat } from "../engine/format.ts";
import type { AnalysisRequest, AnalysisResult, HomeResult, SolveOutcome, SolveRequest, StoredRead, StoredUse, TableRequest, UncTerm, ValueFacts } from "../engine/types.ts";
import type { ChipFactsTable } from "../engine/chipFacts.ts";
import type { ConstTable } from "../engine/constUnc.ts";
export type { ChipEntry, ChipFactsTable } from "../engine/chipFacts.ts";
export type { ConstEntry, ConstTable } from "../engine/constUnc.ts";

export type { AnalysisRequest, AnalysisResult, HomeResult, KnownValue, SolveOutcome, SolveRequest, SolveRoot, StoredRead, TableRequest, UncTerm, ValueFacts } from "../engine/types.ts";
export type { UserName } from "../engine/defs.ts";
import type { UserName } from "../engine/defs.ts";
import type { LibraryReply } from "../engine/library.ts";
import type { MathEngine } from "../engine/types.ts";
import type { Allocation, NamePair } from "../engine/nameRegistry.ts";
export type { Allocation, NamePair } from "../engine/nameRegistry.ts";
export type { LibraryReply } from "../engine/library.ts";
import type { Refusal } from "../engine/converge.ts";
import type { StoreRefusal } from "../engine/stores.ts";
import type { CaptureRefusal } from "../engine/capture.ts";
import type { WordSetting } from "../state/wordSetting.ts";
import type { FormulaResult, NumberRequest, Quantity, UnitCheck, UnitDims, UnitError, UnitRequest } from "../units/types.ts";
export type { FormulaResult, NumberRequest, Quantity, UnitCheck, UnitDims, UnitError, UnitRequest, UnitSlot, UnitToken } from "../units/types.ts";
export { CAS_SOFT_BUDGET_MS, IDENT } from "../engine/types.ts";

export type AngleUnit = "rad" | "deg";
export type NumberFormat = "std" | "sci" | "eng" | "pfx";

const ENGINE_FORMAT = { std: "STD", sci: "SCI", eng: "ENG", pfx: "PFX" } as const satisfies Record<NumberFormat, EngineFormat>;

/** The engine formatter's name for a Number format setting ("std" → "STD"). */
export function engineFormat(f: NumberFormat): (typeof ENGINE_FORMAT)[NumberFormat] {
  return ENGINE_FORMAT[f];
}

export interface CalcSettings {
  /** Significant digits shown in Home: 1–30 (docs/04 section 2.5; the engine works at max(30, digits+10)). */
  digits: number;
  angle: AngleUnit;
  format: NumberFormat;
}

export type CalcError = "syntax" | "timeout" | "engine" | Refusal | StoreRefusal | CaptureRefusal;

export interface HomeOutcome {
  ok: boolean;
  /** The formatted result (decimal), or the error text when !ok. */
  display: string;
  /** The shown value came from floating point, not from an exact computation. */
  approximate: boolean;
  /** The numeric value, so the view can re-format it (STD/SCI/ENG) without calling the engine. */
  value?: ComplexValue;
  /** The exact result when it is a plain integer or fraction (`3`, `-7/3`): the Format key's fraction modes. */
  exact?: string;
  /** Why it failed, for the app's own translated message. */
  error?: CalcError;
  /** How far the value can be trusted, as the engine sent it (G76): `exact` with the format decides "="; `warn` ⚠
   *  although the digits agree (markOf, format.ts), with `why` its reasons; `uncDigits` the digits a constant's
   *  uncertainty leaves. */
  facts: ValueFacts;
  /** The text to copy and the `\res` chip value: the exact text or P digits. */
  full: string;
  /** What a stateful input defined (Find live items). */
  defined?: { name: string; kind: "var" | "fn" };
  /** Elements of a numeric list or matrix (rows flattened, with `shape` for a matrix). */
  items?: HomeResult[];
  shape?: [number, number];
  /** G109: a value of Giac's list type, shown with braces; `full` keeps Giac's `list[…]` (chips), the copy has braces. */
  braces?: true;
  /** The digits the input asked for (`evalf(e,n)`, decisions M4-6): drawn with these, not the digits setting. */
  digits?: number;
  /** Giac latex() of a result that is not a number (raw; the view tidies it and draws it, as in CAS). */
  latex?: string;
  /** G67: the input changed one of the engine's settings, which was put back: the result line says it was not kept. */
  settingReset?: true;
  /** G213f1: the stored names the input read, with their values (HomeResult.reads). */
  reads?: StoredRead[];
  /** G212: the stored variables the input read, as CasOutcome's (HomeResult.uses); absent when there is none. */
  uses?: StoredUse[];
  /** G392: the stored names with a unit the input reached (HomeResult.unitNames): the row says the unit was dropped. */
  unitNames?: string[];
  /** G932: the unit the stored name now holds (HomeResult.storedUnit). */
  storedUnit?: HomeResult["storedUnit"];
  /** R552f1: the definitions of the stored functions the input reaches (HomeResult.programs). */
  programs?: string[];
  /** G274: each uncertain input's share of σ² (HomeResult.uncTerms). */
  uncTerms?: UncTerm[];
  /** G211: the word (R194) the request carried, the engine's own (64 bits, unsigned) while none is set; the port gives it. */
  word?: WordSetting;
}

export interface CasOutcome {
  ok: boolean;
  /** Giac's printed result, or the error text when !ok. */
  text: string;
  /** Giac `latex()` of the result (raw); empty when !ok. */
  latex: string;
  /** G46: the radian text Ans and chips carry when `text` shows it in degrees (DEG); absent when they are the same. */
  full?: string;
  /** G918: the exact text Ans and chips carry where the row draws its value (DEG). */
  exactFull?: string;
  /** G918f1: `exactFull` as the mode reads it (degrees, braces). */
  exactShown?: string;
  error?: CalcError;
  /** The result as a number, when it is one. */
  numeric?: HomeResult;
  /** A true or false that rests on a float (an == or ≠ test, R18f1), or a non-number with a float in it (G27). */
  approximate?: boolean;
  /** The facts of a non-number (G76): `warn` ⚠ when its float comes from an unaudited function (R18f2) or sits in a
   *  non-number nobody checked (G27), `why` its reasons. A number's are `numeric.facts`. */
  facts: ValueFacts;
  /** The stored variables the input read, with the view that stored each (F28); absent when there is none. */
  uses?: StoredUse[];
  /** G213f1: as HomeOutcome's. */
  reads?: StoredRead[];
  /** G874: as HomeOutcome's. */
  unitNames?: string[];
  /** R552f1: as HomeOutcome's. */
  programs?: string[];
  /** G67: the input changed one of the engine's settings, which was put back: the result line says it was not kept. */
  settingReset?: true;
  /** G211: as HomeOutcome's. */
  word?: WordSetting;
}

/** Thrown by home()/cas() when Cancel stopped the job. */
export class CalcCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "CalcCancelled";
  }
}

/** G315: why a call (or the start) failed, in the port's words, so a view reads its kind and never the engine's error
 *  classes: `memory`, the engine ran out of memory (restarted); `crashed`, it stopped on the input (a wasm trap, a stack
 *  overflow; restarted, G183); `load`, it could not start (G318); `engine`, any other failure. The message is the kind, the
 *  engine's error its cause (G183: the row says its own line, never the error's text). */
export class CalcFailure extends Error {
  readonly kind: "memory" | "crashed" | "load" | "engine";
  constructor(kind: CalcFailure["kind"], cause?: unknown) {
    super(kind, { cause });
    this.kind = kind;
  }
}

export interface Calc {
  /** Resolves when the engine can take calls; `safeStart` when it started without the stored definitions (G19). */
  ready(): Promise<{ safeStart?: { skipped: number } } | void>;
  /** `chips`: the result chips the input holds by name (`pasr_<k>`), with their values and facts (G49, R65). `consts`
   *  (R40): the constants it holds by name (`pasc_<id>`), with value, σ and basis; a result from them carries `uncDigits`.
   *  `valueOnly` (R367f1, an app's value line): an input that stores, by the engine's own form, is refused before it runs.
   *  `src` (G507, Home and CAS): the LaTeX of the line `giac` was parsed from; a function it defines keeps it for the Plot. */
  home(giac: string, settings: CalcSettings, chips?: ChipFactsTable, consts?: ConstTable, valueOnly?: boolean, src?: string): Promise<HomeOutcome>;
  /** `lent` (G914): the inexact chips and constants the line holds by value (`pasr_<k>`, `pasc_<id>`), whose facts the
   *  result and a name it stores take. */
  cas(giac: string, settings: CalcSettings, src?: string, lent?: ChipFactsTable): Promise<CasOutcome>;
  /** Solve app: equations from guesses (1-D or a system), or all roots of a polynomial. */
  solve(req: SolveRequest, settings: CalcSettings): Promise<SolveOutcome>;
  /** The variables in the equations, constants excluded, in order of appearance. */
  unknowns(equations: string[]): Promise<string[]>;
  /** Function app Plot menu: root, extremum, intersection, slope, signed area. */
  analyze(req: AnalysisRequest, settings: CalcSettings): Promise<AnalysisResult>;
  /** Function app Num table and trace: rows by x, cells as Home shows them. One engine call. */
  table(req: TableRequest, settings: CalcSettings): Promise<HomeResult[][]>;
  /** The user's variables and functions (Vars, Find's live items; docs/04 3.4), stored ones included once read. */
  names(): Promise<UserName[]>;
  /** G394: the engine name for a new display (G393's allocation): the registry's pairs, the stored names and N62's own are
   *  taken, and Giac's free test is asked once for every candidate (state/nameStore.ts, a lazy chunk). The store sheet's
   *  (R356, R357). `earlier`: the fresh pairs the same line's displays were given, taken too (R356). */
  allocate(display: string, earlier?: readonly NamePair[]): Promise<Allocation>;
  /** The unit view (G16, docs/04 4.2): the formula with its unit slots, evaluated exactly with the Find index's
   *  factors (loaded on the first call, never at start) in the Giac worker; Cancel stops it as it stops Home. G387: a
   *  request typed without `letters` (NumberRequest, every request until R346) is answered with a Quantity or a
   *  refusal; one that may carry it may also get a FormulaResult (letters with units and no values). G388: an equation
   *  (a top-level `=`) gets its verdict (UnitCheck), either way. */
  units(req: NumberRequest, settings: CalcSettings): Promise<Quantity | UnitCheck | UnitError>;
  units(req: UnitRequest, settings: CalcSettings): Promise<Quantity | FormulaResult | UnitCheck | UnitError>;
  /** G500: Solve with units: the engine call of units/solveJob.ts, which builds Solve's plain request from equations with units. */
  unitDims(equations: string[], unknowns: string[]): Promise<UnitDims>;
  /** Stop the running job. Variables survive. Resolves when the engine can take calls again. */
  cancel(): Promise<void>;
  /** R59: the engine behind the port, for the library's jobs (calc/library.ts jobs), which load on the first use and
   *  post their own requests; absent where there is no Giac (the fake engine). A field, so the start chunk carries no
   *  code for it. */
  readonly engine?: MathEngine;
}

/** R59 (calc/library.ts): what Settings › Data › Library does with the engine. */
export interface LibraryJobs {
  /** A library file (its bytes, or a text from the clipboard) checked and imported as a whole; the log keeps it when it
   *  is taken, and nothing changes when it is refused. `replace`: the user agreed to the own names it replaces. */
  importLibrary(input: Uint8Array | string, replace: boolean): Promise<LibraryReply>;
  /** The definitions log as a library file, with what was left out and why. */
  exportLibrary(): Promise<{ text: string; skipped: { name: string; why: string }[] }>;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// R965 (a start-chunk cut): the part of the Format and a b/c keys' model (R10) the start reads without drawing a number: the
// modes and their checks (the settings' read), the decimal comma's rewrite, how a mark is written, and the shapes the session
// and the history keep. How a result and its mark are drawn is state/displayMode.ts, with engine/format.ts, a lazy chunk the
// history's start read and each job wait for (Session's drawCode). Plain logic, no Svelte.
import type { ValueFacts } from "../engine/types.ts";
import type { ComplexValue, DecimalValue, FormattedComplex, FormatOptions, MarkInfo, PrecisionFacts } from "../engine/format.ts";
import type { NumberFormat } from "../calc/port.ts";
import type { GroupSep, Mute } from "../render/home.ts";
import type { AppRow } from "../apps/appRow.ts";

export type FmtMode = "std" | "sci" | "eng" | "pfx" | "fix" | "frac" | "mixed" | "polar" | "hex" | "bin" | "oct";

/** The modes a cycle can reach, in canonical order. "mixed" is reached by neither key since R10 (the mixed number is a
 *  Tmpl template); it stays so a stored result drawn mixed before keeps its drawing. The bases (R192: hex, bin, oct)
 *  are in no cycle: the Base menu sets them, cycleForms.ts (baseDrawn) draws them. */
export const FMT_MODES: readonly FmtMode[] = ["std", "sci", "eng", "pfx", "fix", "frac", "mixed", "polar"];
/** The Format key's modes (the order of its Settings ticks): the notations. */
export const NOTATION_MODES: readonly FmtMode[] = ["std", "sci", "eng", "pfx", "fix"];
export const DEFAULT_FMT_CYCLE: readonly FmtMode[] = ["std", "sci", "eng"];

/** The a b/c key's forms: fraction as on the G2 (2.5 ↔ 5/2, no mixed number: owner, 2026-10-13); polar is ours. */
export type FormMode = "frac" | "polar";
export const FORM_MODES: readonly FormMode[] = ["frac", "polar"];
/** A step of the a b/c cycle on an item: a form, or "dec" = the decimal of a CAS result (whose base is exact). */
export type FormStep = FormMode | "dec";
export const isFormStep = (x: unknown): x is FormStep => x === "dec" || (FORM_MODES as readonly unknown[]).includes(x);

export const isFmtMode = (x: unknown): x is FmtMode => typeof x === "string" && (FMT_MODES as readonly string[]).includes(x);

/** A rational result as the engine printed it: numerator and denominator (denominator > 0), as decimal strings. */
export interface Rational {
  n: string;
  d: string;
}

/** r∡θ, computed by the engine (abs and arg) in the angle unit that was set at the time. */
export interface Polar {
  r: DecimalValue;
  theta: DecimalValue;
  angle: "rad" | "deg";
  /** G312: the significant digits of r and θ (the fewer of the two) that the value's confirmed digits confirm
   *  (engine/polarDigits.ts, set where r and θ are computed); null for a value with no count (an exact one). Absent in a
   *  polar form stored before G312: it is not drawn, and the a b/c key computes it again. */
  confirmed?: number | null;
}

/** R57: a result's text (or its LaTeX, `{,}` for the mark) with the decimal comma: every decimal point between digits
 *  becomes the mark and the commas that separated elements become `;`, so `1,5` is never read as two numbers. */
export function commaResult(s: string, latex: boolean): string {
  if (s.includes('"')) return s; // a string result is drawn as it is
  const mark = latex ? "{,}" : ",";
  return s.replace(/(?<!\\),/g, ";").replace(/(\d)\.(?=\d)/g, `$1${mark}`);
}

/** What the engine said about how far a result can be trusted (docs/04 2.4); `value` of a scalar is the item's own. */
export interface ResultFacts extends ValueFacts {
  /** A numeric list or matrix: its elements, each with its own value and facts. */
  items?: PrecisionFacts[];
  shape?: [number, number];
  /** G109: a list of Giac's list type, drawn with braces. */
  braces?: true;
  /** The digits the input asked for (CAS `evalf(e,n)`, decisions M4-6): drawn with these, not the digits setting. */
  digits?: number;
}

/** What a history item knows about its number. */
export interface NumericResult {
  value?: ComplexValue;
  /** R368: an app's row (apps/appRow.ts): drawn from its own parts (renderNumeric). */
  app?: AppRow;
  /** The facts behind the mark; absent for an item stored before marks existed (it then shows none). */
  facts?: ResultFacts;
  /** An inexact chip went into the input: the result is never marked "=" (decisions M4-4). */
  inexactInput?: boolean;
  /** G914: a CAS row whose facts only mark it (state/results.ts): drawn as written until the Format key picks a mode. */
  asWritten?: true;
  /** The engine called the result approximate; read for a non-number only (a true or false from a float, R18f1). */
  approximate?: boolean;
  rational?: Rational;
  polar?: Polar;
  /** The mode chosen with the Format key for this result; undefined: the global setting (Home) or exact (CAS). */
  fmt?: FmtMode;
  /** R327f1: a unit row's σ (units/types.ts UnitRow.unc): its "value ± σ" is drawn after the number, and counts for the mark. */
  units?: { unc?: { shown?: unknown; text?: unknown }; chip?: unknown };
  /** R347: a unit view's formula row (units/formulaRow.ts isFormulaRow) has no value: it is drawn as its text and LaTeX. */
  status?: string;
  full?: string;
  text?: string;
  resultLatex?: string;
}

/** The Format key's ticked modes, in canonical order, keeping only notations; never empty. */
export function normalizeCycle(modes: readonly unknown[] | undefined): FmtMode[] {
  const picked = NOTATION_MODES.filter((m) => modes?.includes(m));
  return picked.length > 0 ? picked : [...DEFAULT_FMT_CYCLE];
}

export interface DisplayContext {
  /** The global Number format setting. */
  format: NumberFormat;
  digits: number;
  fixDecimals: number;
  angle: "rad" | "deg";
  /** R57: the decimal comma is on; numbers are drawn `1,5` and list elements are separated by `;`. */
  decimalComma?: boolean;
  /** R125: the digit-group separator of a grouped row (absent: the thin space; a comma under the decimal comma draws as
   *  the thin space, groupSepFor). */
  groupSep?: GroupSep;
  /** R40: the muted digits' code (render/uncMute.ts muter), once loaded; absent: every digit drawn plain. */
  mute?: (r: NumericResult) => Mute | undefined;
  /** R885: the σ drawing rule's code (render/sigmaForm.ts sigmaRow), once loaded: a unit row's value drawn with `o`, and
   *  σ in its form; absent, or undefined for a row without σ: drawn by the digits setting (its stored ` ± σ` after it). */
  sigma?: (r: NumericResult, o: FormatOptions, group: string | undefined, round?: boolean) => { c: FormattedComplex; sigma: { text: string; latex: string } } | undefined;
  /** R884: Settings › Numbers › Uncertainty "Rounded to σ": a value with σ drawn to σ's last digit, no digit muted, on
   *  a grouped row only (the screen's row; Copy as shown takes its text, Session.display). */
  round?: boolean;
}

/** The mode an item is drawn in: the a b/c form when one is chosen, else the Format key's notation (`dec`: the notation,
 *  or the global format). The one rule the screen and Copy session share. */
export function modeOf(item: { fmt?: FmtMode; form?: FormStep }, settings: { format: NumberFormat }): FmtMode | undefined {
  if (item.form === "dec") return item.fmt ?? settings.format;
  return item.form ?? item.fmt;
}

/** A result as drawn: `wrap` (R158) is set for a plain number (a real with a grouped mantissa of two or more groups): the
 *  one-line `latex` cut at its group gaps into pieces, each unbreakable, so a row too narrow for the number wraps at a gap.
 *  `gap`: the pieces are set apart by the thin space (with the apostrophe or the comma the separator ends each piece). */
export interface Drawn {
  text: string;
  latex: string;
  wrap?: string[];
  gap?: true;
  /** R885: a unit row's σ drawn in the value's form, the point as `.` (render/sigmaForm.ts sigmaRow); its withSigma puts
   *  it in place of the row's stored σ text. */
  sigma?: { text: string; latex: string };
}

/** The mark as drawn: `=`, `≈`, `⚠ 7`, or a bare `⚠` for an un-audited or unchecked float (decisions M4-5). */
export function markText(m: MarkInfo): string {
  return m.mark === "⚠" && m.n !== undefined && !m.warn ? `⚠ ${m.n}` : m.mark;
}

/** A result with no confirmed digit (a bare ⚠ with n = 0): it is drawn without its number, in the history and as a chip. */
export const noDigit = (m: MarkInfo | null): boolean => m?.mark === "⚠" && m.n === 0 && !m.warn;

export const isBase = (m: FmtMode | undefined): m is "hex" | "bin" | "oct" => m === "hex" || m === "bin" || m === "oct";

/** G915 (F610): the row as a chip and a frozen Ans draw it. A negative value's base form is the word's two's complement
 *  (-1 is 0xFF in a signed byte), which typed is another number (255, R191), so such a row goes on in its decimal. */
export const asChipRow = <T extends { fmt?: FmtMode; rational?: { n: string } }>(item: T): T =>
  isBase(item.fmt) && item.rational?.n.startsWith("-") ? { ...item, fmt: undefined } : item;

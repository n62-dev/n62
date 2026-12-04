// SPDX-License-Identifier: GPL-3.0-or-later
// Two keys change how the last result is drawn (R10, the owner's split of 2026-10-13):
// - the Format key (fmt) cycles its notation: Standard, Scientific, Engineering, Prefixes, Fixed;
// - the a b/c key (on an empty line) toggles its form: decimal ↔ fraction (as on the G2), a+bi ↔ polar; one cycle per
//   result type, so the key needs no setting (P12).
// Plain logic, no Svelte: which modes apply to a result, what comes next, and how a result is drawn in a mode.
// All number formatting is engine/format.ts (our own formatter), never JS Number.toString.
import type { ValueFacts } from "../engine/types.ts";
import {
  confirmedOptions,
  formatComplex,
  formatConfirmed,
  formatFraction,
  formatPolar,
  isZero,
  markOf,
  type ComplexValue,
  type DecimalValue,
  type FormattedComplex,
  type FormatOptions,
  type MarkInfo,
  type PrecisionFacts,
} from "../engine/format.ts";
import type { NumberFormat } from "../calc/port.ts";
import { shownDigits } from "./sigmaDigits.ts";
import { complexToLatex, fractionToLatex, GROUP_LATEX, groupSepFor, homeResultToLatex, polarToLatex, type GroupSep, type Mute } from "../render/home.ts";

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
  /** The facts behind the mark; absent for an item stored before marks existed (it then shows none). */
  facts?: ResultFacts;
  /** An inexact chip went into the input: the result is never marked "=" (decisions M4-4). */
  inexactInput?: boolean;
  /** The engine called the result approximate; read for a non-number only (a true or false from a float, R18f1). */
  approximate?: boolean;
  rational?: Rational;
  polar?: Polar;
  /** The mode chosen with the Format key for this result; undefined: the global setting (Home) or exact (CAS). */
  fmt?: FmtMode;
  /** R327f1: a unit row's σ (units/types.ts UnitRow.unc): its "value ± σ" is drawn after the number, and counts for the mark. */
  units?: { unc?: { shown?: unknown; text?: unknown } };
}

export interface Facts {
  numeric: boolean;
  complex: boolean;
  rational: boolean;
  /** A rational that is not whole (its fraction differs from the integer). */
  properFraction: boolean;
}

export function factsOf(r: NumericResult): Facts {
  const numeric = r.value !== undefined;
  const rational = r.rational !== undefined && !(numeric && !isZero((r.value as ComplexValue).im));
  const d = rational ? BigInt((r.rational as Rational).d) : 1n;
  return {
    numeric,
    complex: numeric && !isZero((r.value as ComplexValue).im),
    rational,
    properFraction: rational && d !== 1n,
  };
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

const BASE: Record<"std" | "sci" | "eng" | "pfx" | "fix", FormatOptions["format"]> = {
  std: "STD",
  sci: "SCI",
  eng: "ENG",
  pfx: "PFX",
  fix: "FIX",
};

/** The precision facts of a result with its value filled in, as markOf and formatConfirmed read them. */
function precisionOf(r: NumericResult): (PrecisionFacts & { shape?: [number, number] }) | undefined {
  const f = r.facts;
  if (!f) return undefined;
  const { digits: _d, ...facts } = f;
  return {
    ...facts,
    ...(r.value ? { value: r.value } : {}),
    ...(r.approximate ? { approximate: true } : {}),
  };
}

/** The polar form drawn in mode `m`, as the facts markOf and confirmedOptions read: r and θ as the parts (FIX reads each part's
 *  exponent) and their confirmed digits. Only one computed in the angle unit set now, with its counts (G312; one stored
 *  before them is not). */
function polarShown(r: NumericResult, m: FmtMode, ctx: DisplayContext): { value: ComplexValue; reliableDigits: number | null } | undefined {
  const p = r.polar;
  if (m === "polar" && p?.angle === ctx.angle && p.confirmed !== undefined) return { value: { re: p.r, im: p.theta }, reliableDigits: p.confirmed };
}

/** The mode a result is drawn in, once the global setting stands in for none. */
function baseMode(mode: FmtMode | undefined, ctx: { format: NumberFormat }): "std" | "sci" | "eng" | "pfx" | "fix" {
  return mode === "fix" || mode === "sci" || mode === "eng" || mode === "std" || mode === "pfx" ? mode : ctx.format;
}

/** The format a number of `r` is drawn with in `mode`, before only its confirmed digits are kept: the base notation, the
 *  input's own digits (`evalf(e,n)`) or the setting, FIX's decimals (absent: 4, as an app's Num view draws). markFor's,
 *  and Copy's count of the digits a warned row draws (G796f1, clipboard/text.ts). */
export function drawnFormat(r: { facts?: { digits?: number } }, mode: FmtMode | undefined, ctx: DrawnSettings): FormatOptions {
  return { format: BASE[baseMode(mode, ctx)], digits: r.facts?.digits ?? ctx.digits, fixed: ctx.fixDecimals };
}
/** The settings drawnFormat reads (DisplayContext's; an app passes its own, without FIX's decimals). */
export type DrawnSettings = { format: NumberFormat; digits: number; fixDecimals?: number };

/**
 * A result drawn in `mode` (undefined: the global setting). Undefined when the item has no number.
 * Only the digits the engine confirmed are drawn (docs/04 2.4): re-formatting a ⚠ value with the plain digits setting
 * would show digits nobody checked. `grouped` (R55): the LaTeX has digit groups, with the separator of `ctx.groupSep`
 * (R125); only the screen's row asks for it, never a chip, the entry line or Copy.
 */
export function renderNumeric(
  r: NumericResult,
  mode: FmtMode | undefined,
  ctx: DisplayContext,
  grouped = false,
): Drawn | undefined {
  const out = renderPoint(r, mode, ctx, grouped);
  if (!out || !ctx.decimalComma) return out;
  return { ...out, text: commaResult(out.text, false), latex: commaResult(out.latex, true), ...(out.wrap ? { wrap: out.wrap.map((p) => commaResult(p, true)) } : {}) };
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

/** R158: the pieces of a plain number's one-line `latex` (the sign, the exponent and the separators are its own: one
 *  drawing, cut): undefined for every other result, which keeps the one scrolling line. */
function wrapPieces(c: FormattedComplex, latex: string, sep: string | undefined): string[] | undefined {
  if (c.im || c.re.prefix || sep === undefined) return undefined;
  const parts = latex.split(sep);
  if (parts.length < 2) return undefined;
  return sep === GROUP_LATEX.thin ? parts : parts.map((p, i) => (i < parts.length - 1 ? p + sep : p));
}

/** R578: a matrix result (a shape of r × c, r and c at least 1, and its elements) drawn as the grid the entry line draws, a
 *  pmatrix, each element as Home draws a number (its confirmed digits, the digit groups); "" for any other result, which
 *  keeps its text's drawing. The text, Copy and Ans stay the brackets. */
function gridLatex(p: PrecisionFacts & { shape?: [number, number] }, o: FormatOptions, group: string | undefined): string {
  const [rows, cols] = p.shape ?? [0, 0];
  const items = p.items;
  if (!items || rows < 1 || cols < 1 || items.length !== rows * cols) return "";
  const cells: string[] = [];
  for (const it of items) {
    if (!it.value) return "";
    cells.push(complexToLatex(formatComplex(it.value, confirmedOptions(it.value, it.reliableDigits, o)), group));
  }
  const lines = Array.from({ length: rows }, (_, r) => cells.slice(r * cols, (r + 1) * cols).join("&"));
  return `\\begin{pmatrix}${lines.join("\\\\")}\\end{pmatrix}`;
}

function renderPoint(r: NumericResult, mode: FmtMode | undefined, ctx: DisplayContext, grouped: boolean): Drawn | undefined {
  const m = mode ?? ctx.format;
  const digits = r.facts?.digits ?? ctx.digits;
  const opts = (f: keyof typeof BASE): FormatOptions => ({ format: BASE[f], digits, fixed: ctx.fixDecimals });
  const base = baseMode(mode, ctx);
  const group = grouped ? GROUP_LATEX[groupSepFor(ctx.groupSep, ctx.decimalComma)] : undefined;
  if (!r.value) {
    // a numeric list or matrix: our formatter draws every element
    const p = precisionOf(r);
    const text = p?.items ? formatConfirmed(p, opts(base)) : null;
    return text === null || text === undefined ? undefined : { text, latex: (p && gridLatex(p, opts(base), group)) || homeResultToLatex(text) };
  }
  if ((m === "frac" || m === "mixed") && r.rational) {
    const f = formatFraction(BigInt(r.rational.n), BigInt(r.rational.d), m === "mixed");
    return { text: f.text, latex: fractionToLatex(f) };
  }
  const pol = polarShown(r, m, ctx);
  if (pol) {
    // G312: the digits of r and θ that the value's confirmed digits confirm, read from r and θ themselves, as in markFor
    const p = formatPolar(pol.value, confirmedOptions(pol.value, pol.reliableDigits, opts(ctx.format)));
    return { text: p.text, latex: polarToLatex(p, group) };
  }
  const o = confirmedOptions(r.value, r.facts?.reliableDigits ?? null, opts(base));
  // R885: a unit row's ± σ draws the value and σ by one rule (render/sigmaForm.ts): never cut above σ, the same form
  const round = grouped && ctx.round;
  const ps = ctx.sigma?.(r, o, group, round);
  const c = ps?.c ?? formatComplex(r.value, o);
  // R40: only the screen's row mutes the digits past a constant's σ (`grouped`): the text, chips and Copy keep them all;
  // R884: none past σ's last digit to mute when rounded to it
  const mute = grouped && !round ? ctx.mute?.(r) : undefined;
  const latex = complexToLatex(c, group, mute);
  // muted digits (R40) draw markup of their own: that row keeps the one line
  const wrap = latex === complexToLatex(c, group) ? wrapPieces(c, latex, group) : undefined;
  return { text: c.text, latex, ...(wrap ? { wrap } : {}), ...(wrap && group === GROUP_LATEX.thin ? { gap: true as const } : {}), ...(ps ? { sigma: ps.sigma } : {}) };
}

/**
 * The mark before a result (docs/04 2.4): `=`, `≈` or `⚠`, for the form the result is drawn in; null for a
 * non-number and for an item stored before marks existed. A fraction is the exact value, so `=` (a result from
 * an inexact chip never gets `=`, decisions M4-4); polar form rounds, so it never gets `=`.
 */
export function markFor(r: NumericResult, mode: FmtMode | undefined, ctx: DisplayContext): MarkInfo | null {
  const p = precisionOf(r);
  if (!p) return null;
  const m = mode ?? ctx.format;
  const o = drawnFormat(r, mode, ctx);
  let info: MarkInfo | null;
  if ((m === "frac" || m === "mixed") && r.rational && r.value) info = p.exact && !p.warn && !p.inexact ? { mark: "=" } : markOf(p, o);
  else {
    const polar = polarShown(r, m, ctx);
    // G312: r and θ drawn, so their confirmed digits count, and their digits shown (polarShown)
    info = markOf({ ...p, ...polar }, o);
    if (info?.mark === "=" && polar) info = { mark: "≈" };
  }
  // R327f1: a unit row's ± σ claims the value to σ's last place, whatever the digits setting (units/result.ts as well)
  return withSigmaText(info?.mark === "=" && r.inexactInput ? { mark: "≈" } : info, p.reliableDigits, shownDigits(r.units?.unc));
}

/** R327f1: the mark of a row with σ, whose "value ± σ" or short form rounds the value to σ's last place: ⚠ with the
 *  value's confirmed digits when that text shows more of them (`shown`, state/sigmaDigits.ts shownDigits) than are
 *  confirmed (principle 3), as markOf does for the digits the format shows; `m` itself otherwise. */
export function withSigmaText(m: MarkInfo | null, reliableDigits: number | null | undefined, shown: number | null): MarkInfo | null {
  if (!m || m.mark === "⚠" || reliableDigits === null || reliableDigits === undefined || shown === null || shown <= reliableDigits) return m;
  return { mark: "⚠", n: Math.max(0, reliableDigits) };
}

/** The mark as drawn: `=`, `≈`, `⚠ 7`, or a bare `⚠` for an un-audited or unchecked float (decisions M4-5). */
export function markText(m: MarkInfo): string {
  return m.mark === "⚠" && m.n !== undefined && !m.warn ? `⚠ ${m.n}` : m.mark;
}

/** A result with no confirmed digit (a bare ⚠ with n = 0): it is drawn without its number, in the history and as a chip. */
export const noDigit = (m: MarkInfo | null): boolean => m?.mark === "⚠" && m.n === 0 && !m.warn;

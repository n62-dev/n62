// SPDX-License-Identifier: GPL-3.0-or-later
// Two keys change how the last result is drawn (R10, the owner's split of 2026-10-13):
// - the Format key (fmt) cycles its notation: Standard, Scientific, Engineering, Prefixes, Fixed;
// - the a b/c key (on an empty line) toggles its form: decimal ↔ fraction (as on the G2), a+bi ↔ polar; one cycle per
//   result type, so the key needs no setting (P12).
// Plain logic, no Svelte: how a result and its mark are drawn in a mode. The modes, their checks and the shapes are
// state/fmtModes.ts (R965: the start reads them; this module, with engine/format.ts, is a lazy chunk, Session's drawCode),
// re-exported here for the lazy chunks that draw. All number formatting is engine/format.ts (our own formatter), never JS
// Number.toString.
import {
  confirmedOptions,
  formatComplex,
  formatConfirmed,
  formatFraction,
  formatPolar,
  isZero,
  itemsText,
  markOf,
  type ComplexValue,
  type FormattedComplex,
  type FormatOptions,
  type MarkInfo,
  type PrecisionFacts,
} from "../engine/format.ts";
import type { NumberFormat } from "../calc/port.ts";
import { shownDigits } from "./sigmaDigits.ts";
import { complexToLatex, fractionToLatex, GROUP_LATEX, groupSepFor, homeResultToLatex, polarToLatex } from "../render/home.ts";
import { setDraw } from "./drawFront.ts";
import { isFormulaRow } from "../units/formulaRow.ts";
import { commaResult, type DisplayContext, type Drawn, type FmtMode, type NumericResult, type Rational } from "./fmtModes.ts";
export {
  commaResult,
  DEFAULT_FMT_CYCLE,
  FMT_MODES,
  FORM_MODES,
  isFmtMode,
  isFormStep,
  markText,
  modeOf,
  noDigit,
  normalizeCycle,
  NOTATION_MODES,
  type DisplayContext,
  type Drawn,
  type FmtMode,
  type FormMode,
  type FormStep,
  type NumericResult,
  type Polar,
  type Rational,
  type ResultFacts,
} from "./fmtModes.ts";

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
  if (r.app) return rows?.rowShown(r.app, ctx.decimalComma === true); // R368f1: an app's row from its parts, in the exports' decimal mark
  if (r.asWritten && mode === undefined) return; // G914: its facts only mark it, so the engine's own text stays
  const out = renderPoint(r, mode, ctx, grouped);
  if (!out || !ctx.decimalComma) return out;
  return { ...out, text: commaResult(out.text, false), latex: commaResult(out.latex, true), ...(out.wrap ? { wrap: out.wrap.map((p) => commaResult(p, true)) } : {}) };
}

/** R158: the pieces of a plain number's one-line `latex` (the sign, the exponent and the separators are its own: one
 *  drawing, cut): undefined for every other result, which keeps the one scrolling line. */
function wrapPieces(c: FormattedComplex, latex: string, sep: string | undefined): string[] | undefined {
  if (c.im || c.re.prefix || sep === undefined) return undefined;
  const parts = latex.split(sep);
  if (parts.length < 2) return undefined;
  return sep === GROUP_LATEX.thin ? parts : parts.map((p, i) => (i < parts.length - 1 ? p + sep : p));
}

/** R578: a matrix result drawn as the grid the entry line draws, a pmatrix, each element as Home draws a number (itemsText;
 *  only called once the text was written, so every element has its value); "" for a result with no shape, which keeps its
 *  text's drawing. The text, Copy and Ans stay the brackets. */
const gridLatex = (p: PrecisionFacts & { shape?: [number, number] }, o: FormatOptions, group: string | undefined): string =>
  (p.shape && itemsText(p, (it) => complexToLatex(formatComplex(it.value as ComplexValue, confirmedOptions(it.value as ComplexValue, it.reliableDigits, o)), group), true)) || "";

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
    // R347: a formula row is drawn as itself, so Session.display adds its unit and key
    if (isFormulaRow(r)) return { text: r.text ?? "", latex: r.resultLatex ?? "" };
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

const draw = { renderNumeric, markFor };
setDraw(draw);
/** R368f1: an app's row drawn from its parts (apps/appRow.ts), loaded by this chunk (a static import put its chunk's name in
 *  the start chunk's preload lists, +60 B); handed in again once in, so the session draws its rows again. Until then (or
 *  if it never loads) a row's result is the stored text in the decimal mark and its input the stored request (Session). */
let rows: typeof import("../apps/appRow.ts") | undefined;
import("../apps/appRow.ts").then(
  (m) => {
    rows = m;
    setDraw({ ...draw, rowRequest: m.rowRequest });
  },
  () => undefined,
); // R965: the session draws with this once it is in (state/drawFront.ts)

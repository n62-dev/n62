// SPDX-License-Identifier: GPL-3.0-or-later
// R63: the way back from the unit view (docs/04 4.3 "The way back", 2.8; docs/archive/r17-unit-result.md section 2). A
// unit-view result is a Home history row: Home's own fields hold the number and its facts by Home's rule (results.ts
// homeItem on Quantity.value, as R61's chip), and `units` (types.ts UnitRow) keeps the request (the line, its filled
// slots and end slot), the Quantity summary (unit, dimension, σ, note) and R61's chip. One row per visit of the view: a
// later result of the same visit (an alternative tapped, a slot changed) takes its place. Loaded with the unit view.
import type { ChipTable } from "../input/chips.ts";
import { unitLatex, validSlots } from "../input/chipUnit.ts";
import { homeResultToLatex } from "../render/home.ts";
import { HISTORY_LIMIT } from "../state/results.ts";
import { homeItem, placed, readsAngleOf } from "../state/resultItem.ts";
import { uncDigitsOf } from "../engine/constUnc.ts";
import { decimalToString } from "../engine/format.ts";
import type { AngleUnit } from "../calc/port.ts";
import type { AnsSnapshot, HistoryItem, Session } from "../state/session.svelte.ts";
import { quantityChip } from "./chip.ts";
import { unitNamesText, unitWhyText } from "./messages.ts";
import { isFormula, type FormulaResult, type Quantity, type UnitRow, type UnitSlot } from "./types.ts";
import { formulaShownOf } from "./formulaShown.ts";

export interface RowIn {
  /** The entry line the view was opened on, and its chips. */
  line: string;
  chips: ChipTable;
  /** R347: a formula result (G387) makes a row with no value (formulaRow). */
  q: Quantity | FormulaResult;
  /** R347: a formula result's key line (formulaShown.ts formulaKey), which its row keeps beside the formula. */
  key?: string | undefined;
  /** The filled slots and end slot by prompt id (UnitView.filled). */
  slots: Record<string, UnitSlot>;
  /** The request as drawn (UnitView.drawn). */
  input: string;
  /** The digits setting the result was worked out at (σ's `uncDigits` counts the shown value's digits). */
  digits: number;
  /** R915: the request's angle mode and Giac text: the row keeps the angle it ran in, and reads the angle (the tag in the
   *  other mode, R265) by the line's rule (state/resultItem.ts readsAngleOf); R315f1: the stored names with a unit that took a
   *  slot (UnitRequest.names), which the row keeps (UnitRow.slotNames). */
  job?: { angle: AngleUnit; formula: string; names?: string[] | undefined };
  /** R963 (bu-3): the Ans the line read, when it holds `\ans` (Session.ansOf, at the view's opening): the row draws, copies
   *  and translates the value Ans had, as a Home row does (G642). */
  ans?: AnsSnapshot | undefined;
}

/** The row of a unit result (no id yet: putRow gives it one). */
export function unitRow(r: RowIn): Omit<HistoryItem, "id"> {
  const { line, chips, q, slots, input, digits, job, ans } = r;
  if (isFormula(q)) return formulaRow(r, q);
  // a σ (an uncertain input or a constant with one) or a value flagged inexact went in: never "=" (as quantityChip)
  const inexact = q.unc !== undefined || q.value.facts.inexact === true;
  const chip = quantityChip(q);
  // R886: σ's ⚠ (G41: the view's `why`) stands before σ, as the view draws it, and its reason goes with the row (its
  // reason line, Session.reason)
  const w = q.unc?.why;
  const sigma = q.unc ? (w ? "⚠" : "") + q.unc.text : ""; // never "" with a σ (Uncertainty.text is "0" for a σ of 0)
  const units: UnitRow = {
    slots,
    slotNames: job?.names,
    unit: q.unit,
    dim: q.dimension,
    dimText: q.dimensionText,
    ...(q.unc ? { unc: (({ value: _, ...rest }) => rest)(q.unc) } : {}),
    ...(q.note ? { note: q.note } : {}),
    ...(q.names?.length ? { names: unitNamesText(q.names) } : {}),
    why: w && unitWhyText(w),
    latex: (sigma && `\\pm${sigma}`) + (q.unit ? unitLatex(q.unit) : ""),
    text: (sigma && ` ± ${sigma}`) + (q.unit ? ` ${q.unit}` : ""),
    input,
    ...(chip ? { chip } : {}),
  };
  // σ's digits (R61): the shown value's digits past σ's first are not confirmed, as for a chip with σ in Home. R271f1:
  // the mark is the worse of the value's and σ's, as q.value's facts hold it (evaluate.ts done, units/sigmaFacts.ts).
  // R883: σ itself too (`uncSigma`, as constUnc.ts gives a constant's row), so R40's muter, σ line, the row's chip and a
  // name stored from it read the one σ whatever its source (a typed ±, a name or chip that carries one)
  const home = homeItem(q.value, inexact);
  const sd = q.unc?.value.value?.re;
  const n = q.value.value && sd ? uncDigitsOf(q.value.value.re, sd, Math.trunc(q.value.digits ?? digits)) : null;
  if (n !== null && sd && home.facts) home.facts = { ...home.facts, uncDigits: n, uncSigma: decimalToString(sd) };
  return {
    view: "home",
    latex: line,
    status: "done",
    resultLatex: homeResultToLatex(q.value.display),
    text: q.value.display,
    ...home,
    ...(inexact ? { inexactInput: true } : {}),
    ...(Object.keys(chips).length ? { chips } : {}),
    ...(ans ? { ans } : {}),
    units,
    ...(job ? { angle: job.angle } : {}),
    ...(readsAngleOf(job?.formula) ? { readsAngle: true as const } : {}),
    startedAt: performance.now(),
  };
}

/** R347: the row of a formula result (docs/04 4.3 "The way back"): no chip, no value, no `full`, so nothing reads it as a
 *  number (Ans is refused after it, a tap puts its request back, clipboard/actions.svelte.ts insertResult). Its text is the
 *  formula as Copy writes it; `units` keeps the unit and the key line after it, drawn and copied with it (Session.display:
 *  `m*v^2/25920 J (m in g, v in km/h)`). The drawing is Giac's text in radians (DEG's angles written out), so it reads the
 *  same in either angle mode and after a relaunch. */
function formulaRow({ line, chips, slots, input, job, ans, key = "" }: RowIn, f: FormulaResult): Omit<HistoryItem, "id"> {
  const s = formulaShownOf(f, key);
  const tail = key ? ` (${key})` : "";
  const units: UnitRow = {
    slots,
    slotNames: job?.names,
    unit: f.unit,
    dim: f.dimension,
    dimText: f.dimensionText,
    ...(f.note ? { note: f.note } : {}),
    ...(s.names ? { names: s.names } : {}),
    latex: (f.unit ? unitLatex(f.unit) : "") + (tail ? unitLatex(tail.trim()) : ""),
    text: (f.unit ? ` ${f.unit}` : "") + tail,
    input,
  };
  return {
    view: "home",
    latex: line,
    status: "done",
    resultLatex: s.latex,
    text: s.text,
    approximate: !f.exact,
    ...(f.exact ? {} : { inexactInput: true }),
    ...(Object.keys(chips).length ? { chips } : {}),
    ...(ans ? { ans } : {}),
    units,
    ...(job ? { angle: job.angle } : {}),
    ...(readsAngleOf(job?.formula) ? { readsAngle: true as const } : {}),
    startedAt: performance.now(),
  };
}

/** Put `row` in Home's history: in place of the row `id` while that is still there, else as a new last row. Saved
 *  with the history. Returns the row's id. G211: the row it replaces gives its uid (one per visit; resultItem.ts placed). */
export function putRow(s: Session, row: Omit<HistoryItem, "id">, id?: number): number {
  const list = s.home;
  const k = id === undefined ? -1 : list.findIndex((i) => i.id === id);
  const item = placed(s, row, list[k]);
  if (k < 0) list.push(item);
  else list[k] = item;
  if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
  s.saveHistory();
  return item.id;
}

/** A unit row's slots, read back checked (a stored row is kept as read): the well-formed ones by prompt id; undefined
 *  for a row that is no unit row or holds none. */
export const rowSlots = (item: HistoryItem | undefined): Record<string, UnitSlot> | undefined =>
  validSlots((item?.units as { slots?: unknown } | undefined)?.slots);


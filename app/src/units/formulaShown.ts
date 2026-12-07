// SPDX-License-Identifier: GPL-3.0-or-later
// R347: a formula result (G387's FormulaResult: letters with units and no values) as the unit view shows it (docs/04 4.3
// "Result"): the formula drawn as Home draws Giac's text (MathPrint, render/home.ts homeResultToLatex), its unit set apart,
// the dimension, the mark (`=` exact, `≈` otherwise), and its key: each letter's unit ("m in g, v in km/h"), and "angles in
// rad" when the formula ran in RAD and calls sin, cos or tan. The formula never goes anywhere without its key: Home's row
// keeps both (formulaRow). Loaded with the unit view.
import { mapNames, names } from "../engine/giacPrintStart.ts";
import { isStandIn, typedName } from "../engine/standIns.ts";
import { unitText } from "../i18n/enUnits.ts";
import { unitLatex } from "../input/chipUnit.ts";
import { homeResultToLatex } from "../render/home.ts";
import { mathlive } from "../render/mathlive.svelte.ts";
import { readsAngleOf } from "../state/resultItem.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import type { Alternative } from "./alternatives.ts";
import { formulaNotesText } from "./formulaNotes.ts";
import { unitNamesText, unitNoteText } from "./messages.ts";
import type { RowIn } from "./row.ts";
import type { FormulaResult, UnitRow } from "./types.ts";

export interface FormulaShown {
  kind: "formula";
  /** The formula drawn (Home's drawing of Giac's text, π and sin, cos, tan as LaTeX's own). */
  latex: string;
  /** The formula as Copy writes it (Giac's text, a stand-in as its letter: `m*v^2/25920`). */
  text: string;
  unit: string;
  mark: "=" | "≈";
  markText: string;
  /** "m in g, v in km/h" (each letter with a unit, and "angles in rad"); "" when there is nothing to say. */
  key: string;
  /** The free names' note (a letter with no unit is a pure number) and the σ constants' (formulaNotes.ts). */
  notes: string[];
  note?: string;
  names?: string;
  /** "M·L²·T⁻²". */
  dim?: string;
  /** The dimension key ("" for a pure number, which has no row of other units). */
  dimension: string;
  alts: readonly Alternative[];
}

const TRIG = new Set(["sin", "cos", "tan"]);

/** Whether Giac's text `expression` calls sin, cos or tan. */
export const callsTrig = (expression: string): boolean => [...names(expression, "printed")].some((n) => n.call && TRIG.has(n.name));

/** The key line: each letter with its unit as typed (`[Giac name, unit text]`, in the order they first appear), then
 *  "angles in rad" when `rad` (the formula ran in RAD and calls sin, cos or tan); "" for none. */
export function formulaKey(units: readonly (readonly [string, string])[], rad: boolean): string {
  const parts = units.map(([name, unit]) => unitText("units.key.name", { name: typedName(name), unit }));
  if (rad) parts.push(unitText("units.key.rad"));
  return parts.join(", ");
}

/** The functions drawn upright as LaTeX's own (`\sin`), and π as its letter, before Home's drawing of Giac's text. */
const UPRIGHT = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "exp", "ln", "log"]);
const drawnLatex = (expression: string): string =>
  homeResultToLatex(mapNames(expression, (n) => (n.name === "pi" && !n.call ? "\\pi " : n.call && UPRIGHT.has(n.name) ? `\\${n.name}` : null), "printed"));

/** Giac's text with each stand-in as the letter typed (`beta_` as β), as Copy writes a result (clipboard/text.ts copyNames). */
const typedText = (expression: string): string => mapNames(expression, (n) => (isStandIn(n.name) ? typedName(n.name) : null), "printed");

/** A formula result as the view shows it; `key` is formulaKey's, `alts` the row (alternatives.ts, no SI with a prefix). */
export function formulaShownOf(f: FormulaResult, key: string, alts: readonly Alternative[] = []): FormulaShown {
  const mark = f.exact ? "=" : "≈";
  const dim = f.dimensionText !== "" && f.dimensionText !== "1" ? f.dimensionText : undefined;
  return {
    kind: "formula",
    latex: drawnLatex(f.expression),
    text: typedText(f.expression),
    unit: f.unit,
    mark,
    markText: mark,
    key,
    notes: formulaNotesText(f),
    ...(f.note ? { note: unitNoteText(f.note) } : {}),
    ...(f.names?.length ? { names: unitNamesText(f.names) } : {}),
    ...(dim ? { dim } : {}),
    dimension: f.dimension,
    alts,
  };
}

/** What the panel lends the drawing (units/panel.ts): its element maker, the unit's runs, the row of other units and the hold. */
export interface PanelParts {
  el(tag: string, cls: string, testid?: string, text?: string): HTMLElement;
  unit(unit: string): HTMLElement;
  alts(): HTMLElement;
  held(node: HTMLElement): HTMLElement;
}

/** The panel's rows of a formula result: its mark, the formula drawn as Home draws Giac's text (its text until MathLive is
 *  in), the unit set apart and the dimension, then its key line, the notes and the row of other units. No Store ▶: a formula
 *  has no value. */
export function formulaRows(s: FormulaShown, p: PanelParts): HTMLElement[] {
  const { el } = p;
  const r = p.held(el("div", "result formula", "unit-result"));
  Object.assign(r.dataset, { text: s.text, unit: s.unit, kind: "formula" });
  const mark = el("span", "mark", "unit-mark", s.markText);
  mark.dataset["mark"] = s.mark;
  const value = el("span", "value", "unit-formula");
  value.dataset["latex"] = s.latex;
  const lib = mathlive.mod;
  let drawn: string | undefined;
  try {
    drawn = lib?.convertLatexToMarkup(s.latex, mathlive.options?.(lib));
  } catch {
    drawn = undefined; // (its text instead)
  }
  if (drawn) value.innerHTML = drawn;
  else value.textContent = s.text;
  r.append(mark, value);
  if (s.unit) r.append(p.unit(s.unit));
  if (s.dim) r.append(el("span", "dim", "unit-dim", s.dim));
  const out = [r];
  if (s.key) out.push(el("div", "note key", "unit-key", s.key));
  for (const n of s.notes) out.push(el("div", "note", "unit-free", n));
  if (s.note) out.push(el("div", "note", "unit-note", s.note));
  if (s.names) out.push(el("div", "note", "unit-names", s.names));
  if (s.dimension !== "") out.push(p.alts());
  return out;
}

/** The row of a formula result (docs/04 4.3 "The way back"): no chip, no value, no `full`, so nothing reads it as a number
 *  (Ans is refused after it, a tap puts its request back, clipboard/actions.svelte.ts insertResult). Its text is the formula
 *  as Copy writes it; `units` keeps the unit and the key line after it, drawn and copied with it (state/displayMode.ts
 *  renderNumeric, Session.display: `m*v^2/25920 J (m in g, v in km/h)`). The drawing is Giac's text in radians (DEG's angles
 *  written out), so it reads the same in either angle mode and after a relaunch. */
export function formulaRow({ line, chips, slots, input, job, ans, key = "" }: Omit<RowIn, "q">, f: FormulaResult): Omit<HistoryItem, "id"> {
  const s = formulaShownOf(f, key);
  const tail = key ? `(${key})` : "";
  const units: UnitRow = {
    slots,
    slotNames: job?.names,
    unit: f.unit,
    dim: f.dimension,
    dimText: f.dimensionText,
    ...(f.note ? { note: f.note } : {}),
    ...(s.names ? { names: s.names } : {}),
    latex: (f.unit ? unitLatex(f.unit) : "") + (tail ? unitLatex(tail) : ""),
    text: (f.unit ? ` ${f.unit}` : "") + (tail ? ` ${tail}` : ""),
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

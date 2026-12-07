// SPDX-License-Identifier: GPL-3.0-or-later
// R347: a formula result (G387's FormulaResult: letters with units and no values) as the unit view shows it (docs/04 4.3
// "Result"): the formula drawn as Home draws Giac's text (MathPrint, render/home.ts homeResultToLatex), its unit set apart,
// the dimension, the mark (`=` exact, `≈` otherwise), and its key: each letter's unit ("m in g, v in km/h"), and "angles in
// rad" when the formula ran in RAD and calls sin, cos or tan. The formula never goes anywhere without its key: Home's row
// keeps both (units/row.ts formulaRow). Plain TS; loaded with the unit view.
import { callsOf } from "../engine/giacPrint.ts";
import { mapNames } from "../engine/giacPrintStart.ts";
import { isStandIn, typedName } from "../engine/standIns.ts";
import { unitText } from "../i18n/enUnits.ts";
import { homeResultToLatex } from "../render/home.ts";
import type { Alternative } from "./alternatives.ts";
import { formulaNotesText } from "./formulaNotes.ts";
import { unitNamesText, unitNoteText } from "./messages.ts";
import type { FormulaResult } from "./types.ts";

export interface FormulaShown {
  kind: "formula";
  /** The formula drawn (homeResultToLatex of Giac's text). */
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
  /** The dimension key (never "": a formula has a dimension, G387). */
  dimension: string;
  alts: readonly Alternative[];
}

/** The trig functions whose argument is an angle read in the mode's unit (in RAD as given, the key says so). */
const TRIG = ["sin", "cos", "tan"] as const;

/** Whether Giac's text `expression` calls sin, cos or tan. */
export const callsTrig = (expression: string): boolean => callsOf(expression, TRIG, "printed").length > 0;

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

// SPDX-License-Identifier: GPL-3.0-or-later
// The message for a unit-view refusal (docs/04 4.3), from the i18n table. Plain TS.
import { unitText } from "../i18n/enUnits.ts";
import { t } from "../i18n/index.ts";
import { SUM_UNCHECKED } from "../i18n/sumWords.ts";
import { typedName } from "../render/home.ts";
import { dimensionText } from "./dims.ts";
import { markOf, type FormatOptions } from "../engine/format.ts";
import { precisionFacts } from "../engine/precisionFacts.ts";
import type { Quantity, UncWhy, UnitCheck, UnitError, UnitNote } from "./types.ts";

/** G391: the sides of a mismatch ("L vs T"), a pure number's ("") in words: dimensionText keeps "1" for the panel and a row. */
const vs = (list: readonly string[], text: (s: string) => string = dimensionText): string =>
  list.map((s) => (s ? text(s) : unitText("units.pure"))).join(unitText("units.mismatchSep"));

export function unitErrorMessage(e: UnitError): string {
  switch (e.error) {
    case "dimension":
    case "sigmadim":
      // G391: the end slot's names both units first (the unit view's chunk has no room for a template of its own)
      return unitText(e.error === "dimension" ? "units.mismatch" : "units.sigmadim", { dims: e.units ? `${vs(e.units, String)} (${vs(e.dims)})` : vs(e.dims) });
    case "cycle":
      return unitText(e.unit === "rpm" ? "units.cycle.rpm" : "units.cycle.rev", { unit: e.unit });
    case "scales":
      return unitText("units.scales", { a: e.units[0], b: e.units[1] });
    case "logarithmic":
      return unitText("units.logarithmic", { unit: e.unit });
    case "absoluteInSum":
      return unitText("units.absoluteInSum", { unit: e.unit });
    case "nofactor":
      return unitText("units.nofactor", { unit: e.unit });
    case "minus":
      return unitText("units.minus", { unit: e.unit });
    case "symbolic":
      return unitText("units.symbolic", { detail: e.detail });
    case "refused":
      // Home's words (en.ts holds enEngine): the start chunk's table, so enEngine is no chunk of its own (G319 fix 1);
      // G618's words are in no app table (the start chunk's pin), so they come from their own module
      return e.code === "sumUnchecked" ? SUM_UNCHECKED : t(`error.${e.code}`);
    case "owned":
      return e.note; // G394: the re-check's own words (state/nameStore.ts)
    case "own":
      return unitText("units.own.gone", { name: e.name });
    // the refusals without a value (power, temperature, …, G387's uncletters and toolong): their key is the error's
    default:
      return unitText(`units.${e.error}`);
  }
}

/** G40: the note under a unit-view result. */
export function unitNoteText(n: UnitNote): string {
  return n.note === "radDropped" ? unitText("units.note.radDropped") : unitText("units.note.cycle", { unit: n.unit });
}

/** R121: the note on the names a result read as pure numbers: at most three, then …; each as typed (R260: β, not beta_). */
export function unitNamesText(names: readonly string[]): string {
  const list = names.slice(0, 3).map(typedName).join(", ") + (names.length > 3 ? ", …" : "");
  return unitText(names.length === 1 ? "units.note.name" : "units.note.names", { names: list });
}

/** G41: the why-line of a σ shown with ⚠. */
export function unitWhyText(w: UncWhy): string {
  return unitText(w === "order2" ? "units.why.order2" : w === "jump" ? "units.why.jump" : "units.why.singular");
}

/** G388: an equation's verdict (docs/04 4.3): the units match, then both sides' values; letters leave the values out.
 *  A value carries its mark whenever it is not "=" (as the view marks a value: ≈ with a σ, ⚠ kept): 1/3 m shown as
 *  0.333333333333 m is ≈; values not compared exactly carry theirs, "=" too. R121's note on the names read as pure
 *  numbers follows the verdict. */
export function unitCheckText(c: UnitCheck, o: FormatOptions = { format: "STD", digits: 12 }): string {
  const verdict = checkVerdict(c, o);
  return c.names?.length ? unitText("units.check.names", { verdict, note: unitNamesText(c.names) }) : verdict;
}

function checkVerdict(c: UnitCheck, o: FormatOptions): string {
  const unit = c.unit || unitText("units.pure");
  if (!c.values) return unitText("units.check.letters", { unit });
  const side = (q: Quantity, always: boolean): string => {
    const m = markOf(precisionFacts(q.value), o)?.mark;
    const mark = m === "⚠" ? "⚠" : q.unc ? "≈" : (m ?? "≈");
    return `${always || mark !== "=" ? `${mark} ` : ""}${q.unc?.shown ?? q.value.display}${q.unit ? ` ${q.unit}` : ""}`;
  };
  const [a, b] = c.values;
  if (c.equal === true) return unitText("units.check.equal", { unit, value: side(a, false) });
  if (c.equal === false) return unitText("units.check.differ", { unit, a: side(a, false), b: side(b, false) });
  return unitText("units.check.inexact", { unit, a: side(a, true), b: side(b, true) });
}

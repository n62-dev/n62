// SPDX-License-Identifier: GPL-3.0-or-later
// The message for a unit-view refusal (docs/04 4.3), from the i18n table. Plain TS.
import { unitText } from "../i18n/enUnits.ts";
import { t } from "../i18n/index.ts";
import { SUM_UNCHECKED } from "../i18n/sumWords.ts";
import { typedName } from "../render/home.ts";
import { dimensionText } from "./dims.ts";
import type { FormulaResult, UncWhy, UnitError, UnitNote } from "./types.ts";

export function unitErrorMessage(e: UnitError): string {
  switch (e.error) {
    // the refusals without a value: their key is the error's
    case "power":
    case "temperature":
    case "bracket":
    case "level":
    case "belowzero":
    case "function":
    case "divzero":
    case "uncpower":
    case "sigma":
    case "uncletters":
    case "toolong":
    case "store":
    case "engine":
      return unitText(`units.${e.error}`);
    case "dimension":
      return unitText("units.mismatch", { dims: e.dims.map(dimensionText).join(unitText("units.mismatchSep")) });
    case "cycle":
      return unitText(e.unit === "rpm" ? "units.cycle.rpm" : "units.cycle.rev", { unit: e.unit });
    case "scales":
      return unitText("units.scales", { a: e.units[0], b: e.units[1] });
    case "logarithmic":
      return unitText("units.logarithmic", { unit: e.unit });
    case "nofactor":
      return unitText("units.nofactor", { unit: e.unit });
    case "sigmadim":
      return unitText("units.sigmadim", { dims: e.dims.map(dimensionText).join(unitText("units.mismatchSep")) });
    case "minus":
      return unitText("units.minus", { unit: e.unit });
    case "symbolic":
      return unitText("units.symbolic", { detail: e.detail });
    case "refused":
      // Home's words (en.ts holds enEngine): the start chunk's table, so enEngine is no chunk of its own (G319 fix 1);
      // G618's words are in no app table (the start chunk's pin), so they come from their own module
      return e.code === "sumUnchecked" ? SUM_UNCHECKED : t(`error.${e.code}`);
    case "own":
      return unitText("units.own.gone", { name: e.name });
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

/** G387: a formula result's notes: its free letters with no unit (pure numbers), then its constants with a σ. */
export function formulaNotesText(r: Pick<FormulaResult, "free" | "sigmaConsts">): string[] {
  const list = (ns: readonly string[]): string => ns.map(typedName).join(", ");
  const sc = r.sigmaConsts ?? [];
  return [
    ...(r.free.length ? [unitText(r.free.length === 1 ? "units.note.free" : "units.note.frees", { names: list(r.free) })] : []),
    ...(sc.length ? [unitText(sc.length === 1 ? "units.note.constSigma" : "units.note.constSigmas", { names: sc.join(", ") })] : []),
  ];
}

/** G41: the why-line of a σ shown with ⚠. */
export function unitWhyText(w: UncWhy): string {
  return unitText(w === "order2" ? "units.why.order2" : w === "jump" ? "units.why.jump" : "units.why.singular");
}

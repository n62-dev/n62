// SPDX-License-Identifier: GPL-3.0-or-later
// G932 (F679): the unit part of a store from Units (▶, :=), whose row the Home path makes: what units/row.ts unitRow gives a
// unit view's row (UnitRow), from the unit the stored name now holds (HomeResult.storedUnit) and the row's own facts. With it
// the row draws "± σ unit" and Ans and a tap give the chip with its unit. No slot: the line reads no box (R1009). A σ with ⚠
// keeps it, and its reason (R886), from the stored unit (ChipUnit.uncWhy). In the item chunk, with jobRun.ts.
import { decimalToString, isZero } from "../engine/format.ts";
import { chipUnit, unitLatex } from "../input/chipUnit.ts";
import { expandedText, relativeSigma, shortForm, shownWithUncertainty, uncertaintyText } from "../units/uncertainty.ts";
import { unitWhyText } from "../units/messages.ts";
import type { UnitRow } from "../units/types.ts";
import type { NameUnit } from "../engine/defs.ts";
import { chipOf } from "./results.ts";
import type { HistoryItem } from "./session.svelte.ts";

/** σ as the unit view forms it (evaluate.ts): σ at 2 digits, "value ± σ", U, σ/|y| and the short form. None for a row with no
 *  σ or no real value. */
function uncOf(row: HistoryItem, unit: string): UnitRow["unc"] {
  const sigma = row.facts?.uncSigma;
  if (sigma === undefined || !row.value || !isZero(row.value.im)) return undefined;
  const value = decimalToString(row.value.re);
  const [text, shown] = [uncertaintyText(sigma), shownWithUncertainty(value, sigma, row.text)];
  if (text === null || shown === null) return undefined;
  if (text === "0") return { text, shown };
  // no σ/|y| where the zero is arbitrary (°C, °F) or the scale is not linear (dB), as the unit view
  const arbitraryZero = ["°C", "°F", "B"].includes(unit) || unit.startsWith("dB") || unit.includes("Np");
  const [expanded, relative, short] = [expandedText(sigma), arbitraryZero ? null : relativeSigma(value, sigma), shortForm(value, sigma, 30)];
  return { text, shown, ...(expanded !== null ? { expanded } : {}), ...(relative !== null ? { relative } : {}), ...(short !== null ? { short } : {}) };
}

/** `row` with its result assigned (status "done"); undefined for a unit that does not read back (chipUnit): the row then
 *  stays the number's. */
export function storeRow(row: HistoryItem, stored: NameUnit): UnitRow | undefined {
  const unit = chipUnit({ value: "", exact: true, unit: stored as { text: string; dim: string; slot: never } });
  if (!unit) return undefined;
  let unc = uncOf(row, unit.text);
  const why = unc && unit.uncWhy; // σ's reason, as the view gave it
  if (unc && why) unc = { ...unc, why };
  const sigma = unc ? (why ? "⚠" : "") + unc.text : ""; // as units/row.ts unitRow writes it
  const chip = chipOf(row);
  return {
    slots: {},
    stored: true,
    unit: unit.text,
    dim: unit.dim,
    dimText: null,
    ...(unc ? { unc } : {}),
    ...(why ? { why: unitWhyText(why) } : {}),
    latex: (sigma && `\\pm${sigma}`) + unitLatex(unit.text),
    text: (sigma && ` ± ${sigma}`) + ` ${unit.text}`,
    input: row.latex,
    ...(chip ? { chip: { ...chip, unit } } : {}),
  };
}

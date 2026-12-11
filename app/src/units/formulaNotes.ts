// SPDX-License-Identifier: GPL-3.0-or-later
// G387: the notes under a formula result (docs/04 4.2), from i18n/formulaWords.ts: its constants with a σ. R1005: a free
// name (its slot left empty) is a pure number with no note; FormulaResult.free stays for the probe, Copy and the σ refusal.
// Plain TS; imported by the gate and the probe.
import { FORMULA_WORDS } from "../i18n/formulaWords.ts";
import type { FormulaResult } from "./types.ts";

const fill = (m: string, names: string): string => m.replace("{names}", names);

export function formulaNotesText(r: Pick<FormulaResult, "sigmaConsts">): string[] {
  const sc = r.sigmaConsts ?? [];
  return sc.length ? [fill(sc.length === 1 ? FORMULA_WORDS.constSigma : FORMULA_WORDS.constSigmas, sc.join(", "))] : [];
}

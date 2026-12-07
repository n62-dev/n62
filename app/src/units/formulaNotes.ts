// SPDX-License-Identifier: GPL-3.0-or-later
// G387: the notes under a formula result (docs/04 4.2), from i18n/formulaWords.ts: its free letters with no unit (each a
// pure number, as typed: Δ, not Delta), then its constants with a σ. Plain TS; imported by the gate and the probe until
// R346 shows a formula result.
import { FORMULA_WORDS } from "../i18n/formulaWords.ts";
import { typedName } from "../engine/nameRegistry.ts";
import type { FormulaResult } from "./types.ts";

const fill = (m: string, names: string): string => m.replace("{names}", names);

export function formulaNotesText(r: Pick<FormulaResult, "free" | "sigmaConsts">): string[] {
  const sc = r.sigmaConsts ?? [];
  return [
    ...(r.free.length ? [fill(r.free.length === 1 ? FORMULA_WORDS.free : FORMULA_WORDS.frees, r.free.map(typedName).join(", "))] : []),
    ...(sc.length ? [fill(sc.length === 1 ? FORMULA_WORDS.constSigma : FORMULA_WORDS.constSigmas, sc.join(", "))] : []),
  ];
}

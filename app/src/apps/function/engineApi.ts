// SPDX-License-Identifier: GPL-3.0-or-later
// What the Function app needs from the engine: tables (Num, trace) and the analysis menu (Plot), both on
// the Calc port (gorge's MathEngine.table / analyze).
export type { AnalysisRequest, AnalysisResult as AnalysisOutcome } from "../../calc/port.ts";
import type { ComplexValue } from "../../engine/format.ts";
import type { HomeResult, ValueFacts } from "../../calc/port.ts";

/** One engine number as Home would show it (a HomeResult, or the part of it the views use). */
export interface Cell {
  ok: boolean;
  display: string;
  value?: ComplexValue;
  /** G365: the engine's kind of a cell with no number (Giac's undef, or an infinity at a pole): shown as NaN. */
  kind?: HomeResult["kind"];
  /** R1073: the answer is no number (noNumber.ts): the cell says so, and its print is never shown or copied. */
  noNumber?: true;
  /** What the engine confirmed, whole (a HomeResult has it; G86); drawn digits are cut to it and a ⚠ marks fewer
   *  (docs/04 2.4). */
  facts: ValueFacts;
  /** The engine's full value, for Copy and the CSV table. */
  full?: string;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// R371: the pure parts of Plot ☰ › Window: which label a typed value is asked under, the x values Fit y samples, the y range
// that fits the engine's values, and the window moved to hold an x. No engine, no state.
import { decText, parseDec, type Dec } from "../decimal.ts";
import type { Cell } from "./engineApi.ts";
import type { PlotWindow } from "./app.svelte.ts";

/** What Plot's entry line is asked for: an x or y range (`max`: its second value, `min` the first) or Go to x. */
export interface PlotEdit {
  kind: "x" | "y" | "goto";
  max?: boolean;
  min?: number;
}

/** The i18n key of the label under which `e` is asked. */
export const editLabelKey = (e: PlotEdit): "plot.goToLabel" | "plot.xmin" | "plot.xmax" | "plot.ymin" | "plot.ymax" =>
  e.kind === "goto" ? "plot.goToLabel" : e.kind === "x" ? (e.max ? "plot.xmax" : "plot.xmin") : e.max ? "plot.ymax" : "plot.ymin";

/** n + 1 x values from xmin to xmax as plain decimals (the engine gets "0.3", not 0.30000000000000004). */
export const sampleXs = (xmin: number, xmax: number, n: number): string[] =>
  Array.from({ length: n + 1 }, (_, k) => decText(parseDec(String(Number((xmin + ((xmax - xmin) * k) / n).toPrecision(12)))) as Dec));

/** y from the least to the greatest finite value (the engine's cells, `value` as a number) with a margin of 5 % of the span on each side
 *  (a flat curve: 5 % of its height, at least 1); undefined when no cell holds a number. */
export function fitRange(rows: readonly (readonly Cell[])[], num: (c: Cell | undefined) => number | undefined): { ymin: number; ymax: number } | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of rows)
    for (const c of row) {
      const y = c.ok && !c.kind ? num(c) : undefined;
      if (y !== undefined && Number.isFinite(y)) {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
  if (!Number.isFinite(lo)) return undefined;
  const pad = hi > lo ? (hi - lo) * 0.05 : Math.max(Math.abs(lo) * 0.05, 1);
  return { ymin: lo - pad, ymax: hi + pad };
}

/** `w`, moved sideways to centre on x when it does not hold x (the same width); w itself when it does. */
export function holding(w: PlotWindow, x: number): PlotWindow {
  if (x >= w.xmin && x <= w.xmax) return w;
  const half = (w.xmax - w.xmin) / 2;
  return { ...w, xmin: x - half, xmax: x + half };
}

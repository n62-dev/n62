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

/** y from the least to the greatest finite value (the engine's cells, `value` as a number; a complex value or a pole counts for none) with a margin of 5 % of the span on each side
 *  (a flat curve: 5 % of its height, at least 1); undefined when no cell holds a number. Values near ±1.1e308 make the span or the margin
 *  Infinity: the caller (fitY, R371f1) refuses such a window. */
export function fitRange(rows: readonly (readonly Cell[])[], num: (c: Cell | undefined) => number | undefined): { ymin: number; ymax: number } | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of rows)
    for (const c of row) {
      // a complex value is not drawn (the plot has real y only), so its real part is no y
      const real = c.ok && !c.kind && (c.value?.im.digits ?? "") === "";
      const y = real ? num(c) : undefined;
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

/** Why a typed number cannot be this edit's value (the i18n key of the notice), or undefined: it is a double the board can hold, a
 *  range's max is above its min with a span that is a double, and Go to x leaves a window whose edges are doubles. */
export function typedProblem(e: PlotEdit, v: number, win: PlotWindow | null): "plot.tooBig" | "plot.notAbove" | undefined {
  if (!Number.isFinite(v)) return "plot.tooBig"; // (1e999 is Infinity as a number)
  if (e.kind === "goto") {
    const moved = win ? holding(win, v) : undefined;
    return moved && !(Number.isFinite(moved.xmin) && Number.isFinite(moved.xmax)) ? "plot.tooBig" : undefined;
  }
  if (!e.max) return undefined;
  const min = e.min as number;
  return !(v > min) ? "plot.notAbove" : Number.isFinite(v - min) ? undefined : "plot.tooBig";
}

/** The window of a board's bounding box [x1, ytop, x2, ybottom], undefined when it is missing or not finite. */
export const boxWindow = (b: readonly number[] | undefined): PlotWindow | undefined =>
  b && b.length >= 4 && b.every(Number.isFinite) ? { xmin: b[0] as number, xmax: b[2] as number, ymin: b[3] as number, ymax: b[1] as number } : undefined;

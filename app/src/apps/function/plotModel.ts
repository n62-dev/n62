// SPDX-License-Identifier: GPL-3.0-or-later
// The Function app's shapes and constants: curve colours, the plot window, marks, the readout, the stored record and the
// engine cell as a drawn number. Split from app.svelte.ts (R969), which re-exports them.
import type { Info } from "../../engine/infoCodes.ts";
import type { DecimalValue } from "../../engine/format.ts";
import { brightness, family } from "../../theme.svelte.ts";
import type { SlotsJson } from "../slots.svelte.ts";
import type { Cell } from "./engineApi.ts";

/** Curve colours (our own palette), one list per brightness and one for N62 Light: each at least 3:1 on its --bg (src/style.test.ts). */
export const CURVE_COLORS_DARK = ["#e8743b", "#3fa7d6", "#59c36a", "#d65db1", "#f2c14e", "#8f7ee6", "#e46262", "#4fc1b5", "#b0b8c4", "#c4884f"];
export const CURVE_COLORS_LIGHT = ["#e56120", "#2a93c3", "#389c48", "#d65db1", "#b1800d", "#8b7ae5", "#e05d5d", "#36988e", "#7d8a9e", "#bb7b3f"];
/** R153: N62 Light's pale teal screen (#cae6e5) is darker than the other Light screens: the Light list, each colour darkened (hue kept) to 3.2:1 on it. */
export const CURVE_COLORS_N62_LIGHT = ["#cc561c", "#2583ae", "#328c41", "#be539e", "#9f730c", "#7c6dcc", "#ca5454", "#30877e", "#707c8e", "#a66d38"];
/** The list for the family and brightness the page is in (reactive). */
export const curveColors = (): readonly string[] => (brightness() === "light" ? (family() === "n62" ? CURVE_COLORS_N62_LIGHT : CURVE_COLORS_LIGHT) : CURVE_COLORS_DARK);

export interface PlotWindow {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  /** R928: the board's height in px the window was drawn at; Plot opening in another height keeps the units per pixel. */
  h?: number;
}
/** Default window: x from -10 to 10, y at the same scale as x, centred on 0 (assumed, docs/decisions.md). */
export const DEFAULT_X: readonly [number, number] = [-10, 10];

export interface Mark {
  x: number;
  y: number;
  slot: number;
}
export interface Readout {
  /** Label and value pairs, already formatted. */
  lines: { label: string; value: string; /** ⚠: the value behind the line is warned (M4-10) */ warn?: boolean; /** The engine number behind the line, for Copy. */ cell?: Cell; /** The line ☰ → Copy copies. */ primary?: boolean }[];
  /** The engine's info line, as codes (G505); the view words it (infoLine.ts). */
  info: Info;
  /** A message of the app before it (working, the area hint, "No result"); the info follows. */
  lead?: string;
  warn: boolean;
  /** R369: what To Home writes on the answer's Home row: the function, its slot, the readout's name and x (plain decimals). */
  row?: { fn: string; slot: string; name: string; x: string };
}

export interface Stored {
  slots: SlotsJson;
  win: PlotWindow | null;
  num: { start: string; step: string };
  trace: { slot: number; x: string };
}

const valueToNumber = (v: DecimalValue): number =>
  v.digits === "" ? 0 : Number(`${v.neg ? "-" : ""}0.${v.digits}e${v.exp + 1}`);
/** For drawing marks only (never shown). */
export const cellNumber = (c: Cell | undefined): number | undefined =>
  c?.value ? valueToNumber(c.value.re) : undefined;

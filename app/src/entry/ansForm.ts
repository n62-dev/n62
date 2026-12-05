// SPDX-License-Identifier: GPL-3.0-or-later
// R963 (bu-1): a row's frozen Ans (G642, R836) is kept in one fixed form, the point and no digit groups, and drawn, copied and
// spoken through the decimal mark and the groups in force at that time, as a unit row's number is (Session.display): a
// switch of the mark never turns 12,345 into 12345 or the reverse. `fixed` stamps the form ("grouped": the screen drew the
// value with digit groups, so its drawing has them in today's separator). A snapshot stored before R963 has no stamp: its
// `shown` was drawn in the mark of Enter's moment, and is read by its own `value` (legacyShown).
import { GROUP_LATEX, groupSepFor, type GroupSep } from "../render/home.ts";
import { commaResult } from "../state/displayMode.ts";
import { freezeAns } from "./macros.ts";

/** The stamp of a fixed `shown`: "plain" drawn as it stands, "grouped" with the digit groups in force. */
export type AnsFixed = "plain" | "grouped";
export const isAnsFixed = (x: unknown): x is AnsFixed => x === "plain" || x === "grouped";

/** What a frozen Ans keeps of its drawing: `value` (the chip's Giac text) reads a `shown` stored without a stamp. */
export interface FrozenAns {
  value?: string;
  shown?: string;
  fixed?: AnsFixed;
}

/** The look of the moment: the decimal comma, and `groupSep` for a drawing with groups (the screen's row); without it none
 *  (Copy and the text writers, which drop groups anyway). */
export interface AnsLook {
  decimalComma?: boolean;
  groupSep?: GroupSep;
}

/** A thin-space digit group (render/home.ts groupDigits), also before R40's muted tail (`\class{unc}{…}`). */
const THIN_GAP = /(?<=\d)\\,(?=\d|\\class\{unc\}\{\d)/g;

/** The fixed form of a value drawn in point mode with thin-space groups (Session.ansOf): the groups dropped, and the stamp. */
export function fixedShown(latex: string): { shown: string; fixed: AnsFixed } {
  const shown = latex.replace(THIN_GAP, "");
  return { shown, fixed: shown === latex ? "plain" : "grouped" };
}

/** The numbers a text holds, each with its rounding step (half its last place), so a value drawn to fewer digits still
 *  matches. `latex`: `a\times10^{e}` is one number; else Giac's `1.5e-05`. */
function numbersOf(s: string, latex: boolean): { x: number; tol: number }[] {
  const re = latex ? /(\d+)(?:\.(\d+))?(?:\\times10\^\{(-?\d+)\})?/g : /(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?/gi;
  const flat = latex ? s.replace(/\\class\{unc\}\{([^{}]*)\}/g, "$1") : s;
  return [...flat.matchAll(re)].map(([, i, f = "", e = "0"]) => ({ x: Number(`${i}.${f || 0}e${e}`), tol: 0.5 * 10 ** (Number(e) - f.length) * (1 + 1e-9) }));
}

/** The drawn value's numbers are the value's, in order, each within its rounding (an exact quotient `1/3` as one number). */
function agrees(latex: string, value: string): boolean {
  const a = numbersOf(latex, true);
  const q = /^-?(\d+)\/(\d+)$/.exec(value.trim());
  const b = q ? [{ x: Number(q[1]) / Number(q[2]) }] : numbersOf(value, false);
  return a.length > 0 && a.length === b.length && a.every((n, k) => Math.abs(n.x - (b[k]?.x ?? NaN)) <= n.tol);
}

/** A plain decimal of Giac's (`12.345`, `-1.5e-05`) as LaTeX; undefined for any other value. */
const plainLatex = (v: string): string | undefined => {
  const m = /^(-?\d+(?:\.\d+)?)(?:e([+-]?\d+))?$/i.exec(v.trim());
  return m ? (m[2] === undefined ? m[1] : `${m[1]}\\times10^{${Number(m[2])}}`) : undefined;
};

/** Every `{,}` stands in a digit group's shape (1-3 digits, then `{,}` and 3 digits, as groupDigits draws it: 12{,}345). */
const GROUP_SHAPE = /(?<!\d)\d{1,3}(?:\{,\}\d{3})+(?!\d)/g;

/** A `shown` stored before R963, drawn in the mark of its Enter: its groups dropped; a `{,}` (or a list's `;`) read as the
 *  decimal comma or as a digit group, whichever gives the snapshot's own `value`; when neither does, a plain-decimal value
 *  itself, else the group when every `{,}` has a group's shape and the decimal comma when not. */
export function legacyShown(a: { shown: string; value?: string }): { shown: string; grouped: boolean } {
  const bare = a.shown.replace(THIN_GAP, "").replace(/\\text\{'\}/g, "");
  const grouped = bare !== a.shown;
  if (!/\{,\}|;/.test(bare)) return { shown: bare, grouped };
  const asMark = bare.replace(/\{,\}/g, ".").replace(/;/g, ",");
  if (bare.includes(";")) return { shown: asMark, grouped }; // a list or point of the comma mode: the point mode has no `;`
  const asGroup = bare.replace(/\{,\}/g, "");
  const v = a.value ?? "";
  if (agrees(asMark, v)) return { shown: asMark, grouped };
  if (agrees(asGroup, v)) return { shown: asGroup, grouped: true };
  const own = plainLatex(v);
  if (own !== undefined) return { shown: own, grouped: false };
  return bare.replace(GROUP_SHAPE, "").includes("{,}") ? { shown: asMark, grouped } : { shown: asGroup, grouped: true };
}

/** A LaTeX value's digits in groups of three, as groupDigits draws a mantissa: from the decimal mark outward, on a side with
 *  five or more digits; `both` false (the apostrophe, the comma) groups only the digits before the mark. */
export const groupLatex = (s: string, sep: string, both: boolean): string =>
  s.replace(/(\.|\{,\})?(\d{5,})/g, (m, mark: string | undefined, d: string) =>
    mark ? (both ? mark + d.replace(/(\d{3})(?=\d)/g, (g) => g + sep) : m) : d.replace(/\B(?=(\d{3})+$)/g, () => sep));

/** The value Ans had, as LaTeX in `look`; undefined when the snapshot kept no drawing (the word Ans stays). */
export function ansShown(a: FrozenAns | undefined, look: AnsLook): string | undefined {
  if (a?.shown === undefined) return undefined;
  const f = isAnsFixed(a.fixed) ? { shown: a.shown, grouped: a.fixed === "grouped" } : legacyShown({ shown: a.shown, value: a.value });
  const s = look.decimalComma ? commaResult(f.shown, true) : f.shown;
  if (!f.grouped || look.groupSep === undefined) return s;
  const sep = groupSepFor(look.groupSep, look.decimalComma);
  return groupLatex(s, GROUP_LATEX[sep], sep === "thin");
}

/** A row's input with each `\ans` as `\ansv{the value Ans had}` in `look` (freezeAns). */
export const frozenInput = (latex: string, a: FrozenAns | undefined, look: AnsLook): string => {
  const shown = ansShown(a, look);
  return shown === undefined ? latex : freezeAns(latex, { shown });
};

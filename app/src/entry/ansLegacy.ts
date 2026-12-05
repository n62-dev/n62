// SPDX-License-Identifier: GPL-3.0-or-later
// R963 (bu-1): a frozen Ans stored before the fixed form (entry/ansForm.ts) has no stamp: its `shown` was drawn in the mark and
// groups of Enter's moment. The store's reader (state/storedItem.ts validAns, a lazy chunk) gives it the fixed form here, read
// by the snapshot's own `value`, so the start chunk draws stamped snapshots only.
import { THIN_GAP, type AnsFixed } from "./ansForm.ts";

export const isAnsFixed = (x: unknown): x is AnsFixed => x === "plain" || x === "grouped";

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

/** A stored snapshot's drawing in the fixed form, stamped: a stamped one as it is, an unstamped one by legacyShown. */
export function stampedAns(shown: string, fixed: unknown, value: string): { shown: string; fixed: AnsFixed } {
  if (isAnsFixed(fixed)) return { shown, fixed };
  const f = legacyShown({ shown, value });
  return { shown: f.shown, fixed: f.grouped ? "grouped" : "plain" };
}

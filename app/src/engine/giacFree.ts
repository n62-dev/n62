// SPDX-License-Identifier: GPL-3.0-or-later
// G394 (T1 of docs/archive/name-rules.md): Giac's free test of engine names, one Giac call for all of them. A name is free
// when `[X,evalf(X),type(X)]` prints `[X,X,identifier]` (Giac reads it as nothing of its own: not `PI` π, `DIGITS` 12,
// `epsilon` 1e-12, `inf` ∞, `MAX` undef, `mean` its function), or when it is the user's own: Giac's table of stored names
// holds it and the name, read back as typed, gives the table's value (a stored `rate` prints its value; a name Giac now
// reads as its own gives Giac's value, not the stored one). The registry's allocate and the start's re-check ask it
// (state/nameStore.ts, through the worker's `giacFree` request). Only erasable TypeScript syntax, so Node runs this file.
import type { Giac } from "./numeric.ts";
import { DOUBLE_DIGITS } from "./numeric.ts";
import { askedBare } from "./names.ts";
import { parsePrinted } from "./giacPrint.ts";

/** The print of a free name's test. */
const freePrint = (n: string): string => `[${n},${n},identifier]`;
/** The Giac text that tests `n`: true when its test prints as a free name's. */
const test = (n: string): string => `string([${n},evalf(${n}),type(${n})])=="${freePrint(n)}"`;

/** The user's stored names as the host holds them: each one's text in Giac's table (stateRead.ts, read with Digits at
 *  DOUBLE_DIGITS), and the Digits to put back after the read-back. */
export interface StoredTexts {
  text(name: string): string | undefined;
  digits: number;
}

/** The read-back of `names` as typed, printed as the state part prints a table entry (stateRead.ts `string(eval(…))`, Digits
 *  pinned to DOUBLE_DIGITS, then put back): each one's text, or null when the print does not read as one string per name. */
function readBack(giac: Giac, names: readonly string[], digits: number): string[] | null {
  const out = parsePrinted(giac.eval(`[(Digits:=${DOUBLE_DIGITS}),[${names.map((n) => `string(eval(${n}))`).join(",")}],(Digits:=${Math.trunc(digits)})]`).trim());
  const items = out?.items?.[1]?.items;
  return items && items.length === names.length && items.every((x) => x.str !== undefined) ? items.map((x) => x.str as string) : null;
}

/** For each of `names`, whether Giac holds it free, or it is the user's own (`stored`: Giac's table holds it, and read back
 *  as typed it gives the table's text). One call for each kind; should Giac refuse the list as a whole (a name its parser
 *  reads as an operator, `mod`), each name is asked alone, and a refused one is not free. A word that runs when asked bare
 *  (names.ts askedBare) is not free and never asked. */
export function giacFree(giac: Giac, names: readonly string[], stored?: StoredTexts): boolean[] {
  const want = new Map<string, string>();
  for (const n of names) {
    const t = stored?.text(n);
    if (t !== undefined && !askedBare(n)) want.set(n, t);
  }
  const asked = names.filter((n) => !want.has(n) && !askedBare(n));
  const answers = new Map<string, boolean>();
  /** Giac's printed list of booleans as read by G105's reader (giacPrint.ts parsePrinted; `[true, false]` reads too), or
   *  null when it is not a list of `count` of them. */
  const read = (out: string, count: number): boolean[] | null => {
    const items = parsePrinted(out)?.items;
    return items && items.length === count && items.every((x) => x.raw === "true" || x.raw === "false") ? items.map((x) => x.raw === "true") : null;
  };
  if (asked.length) {
    const all = read(giac.eval(`[${asked.map(test).join(",")}]`).trim(), asked.length);
    asked.forEach((n, k) => answers.set(n, all ? all[k]! : read(giac.eval(`[${test(n)}]`).trim(), 1)?.[0] === true));
  }
  const own = [...want.keys()];
  if (own.length && stored) {
    const all = readBack(giac, own, stored.digits);
    own.forEach((n, k) => answers.set(n, (all ? all[k] : readBack(giac, [n], stored.digits)?.[0]) === want.get(n)));
  }
  return names.map((n) => answers.get(n) ?? false);
}

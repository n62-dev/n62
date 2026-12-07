// SPDX-License-Identifier: GPL-3.0-or-later
// G394 (T1 of docs/archive/name-rules.md): Giac's free test of engine names, one Giac call for all of them. A name is free
// when `[X,evalf(X),type(X)]` prints `[X,X,identifier]` (Giac reads it as nothing of its own: not `PI` π, `DIGITS` 12,
// `epsilon` 1e-12, `inf` ∞, `MAX` undef, `mean` its function), or when it is the user's own (Giac's table of stored names
// holds it: a stored `rate` prints its value). The registry's allocate and the start's re-check ask it
// (state/nameStore.ts, through the worker's `giacFree` request). Only erasable TypeScript syntax, so Node runs this file.
import type { Giac } from "./numeric.ts";
import { askedBare } from "./names.ts";

/** The print of a free name's test. */
const freePrint = (n: string): string => `[${n},${n},identifier]`;
/** The Giac text that tests `n`: true when its test prints as a free name's. */
const test = (n: string): string => `string([${n},evalf(${n}),type(${n})])=="${freePrint(n)}"`;

/** For each of `names`, whether Giac holds it free (or it is the user's own: `own`, Giac's stored names). One call for all;
 *  should Giac refuse the list as a whole (a name its parser reads as an operator, `mod`), each name is asked alone, and a
 *  refused one is not free. A word that runs when asked bare (names.ts askedBare) is not free and never asked. */
export function giacFree(giac: Giac, names: readonly string[], own: (name: string) => boolean = () => false): boolean[] {
  const asked = names.filter((n) => !own(n) && !askedBare(n));
  const answers = new Map<string, boolean>();
  const read = (out: string, count: number): boolean[] | null => {
    const parts = out === "[]" ? [] : out.slice(1, -1).split(",");
    return out.startsWith("[") && parts.length === count && parts.every((p) => p === "true" || p === "false") ? parts.map((p) => p === "true") : null;
  };
  if (asked.length) {
    const all = read(giac.eval(`[${asked.map(test).join(",")}]`).trim(), asked.length);
    asked.forEach((n, k) => answers.set(n, all ? all[k]! : read(giac.eval(`[${test(n)}]`).trim(), 1)?.[0] === true));
  }
  return names.map((n) => own(n) || (answers.get(n) ?? false));
}

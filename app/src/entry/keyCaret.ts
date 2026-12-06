// SPDX-License-Identifier: GPL-3.0-or-later
// R973: where a key's caret lands. A key that takes what stands before the caret (`#@`) leaves the caret in its first □, and
// MathLive's insert picks the first □ in reading order, which can be one of what the key took. That is right where the taken
// content is the template's own box (5 x², a fraction's numerator, DMS's degrees, which take one atom). A mixed number's whole
// part, though, holds only digits or □ (boxes.ts boxTemplate): a pair the key took (`{□}`, `(□)`) stays on the line before it,
// and a caret left in that pair's □ made the next ⌫ take the pair, which stood before the key (b6g; night 298).
import type { MathfieldElement } from "mathlive";
import { boxEmpty, boxTemplate, depthAt } from "./boxes.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "lastOffset" | "selection">;

/** After a `#@` key inserted at `from` (the line grown by `grew` offsets): a selected □ before the template's start goes to the
 *  template's first empty box. */
export function ownBox(mf: Field, from: number, grew: number): void {
  const r = mf.selection.ranges[0];
  if (!r || grew <= 0) return;
  const d = depthAt(mf, from);
  for (let o = from + 1; o <= Math.min(mf.lastOffset, from + grew); o++) {
    const t = depthAt(mf, o) === d ? boxTemplate(mf, o) : undefined;
    if (!t || t.boxes[0]?.edge !== false) continue;
    if (Math.max(...r) > t.start) return;
    const b = t.boxes.find((x, i) => i > 0 && boxEmpty(mf, x));
    if (b) mf.selection = { ranges: [[b.s, b.e]] };
    return;
  }
}

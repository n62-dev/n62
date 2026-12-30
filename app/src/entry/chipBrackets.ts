// SPDX-License-Identifier: GPL-3.0-or-later
// R1102 (F681): a picked chip is one value, but only its tint says so: −1.5 then x² read `−1.5²`, which as written is
// −2.25, and the row said = 2.25. The key that raises a chip whose value is more than one term (render/insertable.ts
// chipNeedsBrackets) puts real brackets round it, so every reader (the line, the row, the exports, speech) sees one form.
import type { MathfieldElement } from "mathlive";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { chipNeedsBrackets } from "../render/insertable.ts";
import { latexAt } from "./boxes.ts";
import type { KeyBack } from "./delete.ts";
import { linePowerStart } from "./linePower.ts";
import { CARET, isPowerInsert, wrapRest } from "./runtimeForms.ts";
import { undoStep } from "./undoStep.ts";

/** One-line x⁻¹, which brackets its `#@` itself. */
const OWN_PAIR = "\\left(#@\\right)^";

/** The LaTeX the key writes if it binds to the value before it (x², xʸ, x⁻¹, `!`), else undefined. */
function raising(a: ActionBody): string | undefined {
  if (a.kind === "type") return a.text === "!" ? a.text : undefined;
  if (a.kind !== "insert") return undefined;
  return a.latex === "!" || isPowerInsert(a.latex) || a.latex.startsWith(OWN_PAIR) ? a.latex : undefined;
}

/**
 * With the caret right after a chip that needs brackets, do the key `a` with the chip in them, as one Undo step, and return
 * what ⌫ right after takes back (the brackets and the key, the bare chip left). Undefined: not such a key or chip, nothing
 * done. One-line x² and xʸ on a chip that is itself an exponent stay R986's: it brackets the whole power chain.
 */
export function raiseChip(mf: MathfieldElement, a: ActionBody): KeyBack | undefined {
  const key = raising(a);
  const end = mf.position;
  if (key === undefined || !mf.selectionIsCollapsed || !chipNeedsBrackets(latexAt(mf, end))) return undefined;
  if (key.startsWith(CARET) && !(a.kind === "insert" && a.typed === true) && linePowerStart(mf, end) !== undefined) return undefined;
  mf.executeCommand("moveToPreviousChar"); // a chip is one step (captureSelection)
  const start = mf.position;
  const atoms = mf.getValue(start, end, "latex");
  const tail = mf.lastOffset - end;
  const form = key.startsWith(OWN_PAIR) ? key : `\\left(#@\\right)${wrapRest(key)}`;
  undoStep(mf, () => {
    mf.selection = { ranges: [[start, end]] };
    mf.insert(form.replace("#@", () => atoms), { format: "latex", selectionMode: "placeholder" });
  });
  return { bracket: start, atoms, tail };
}

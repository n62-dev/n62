// SPDX-License-Identifier: GPL-3.0-or-later
// R1049 (the owner's answer Q2, 2026-12-17; K3 of the bracket plan): a `)` typed on a hardware keyboard where no pair is open
// closes the nearest EMPTY pair before the caret on the same level, taking what lies between it and the caret: `(□)3+4` then `)`
// is `(3+4)`; what stands after a pair's power is what goes in, `(□)²3+4` is `(3+4)²` (R1059); a function's pair keeps its name (`sin(□)5` is `sin(5)`). hwkeys.ts calls it when `leave` finds no pair around the
// caret; with no such pair, or nothing between, the press stays dead. Public MathLive API only (offsets, getValue, insert).
import type { MathfieldElement } from "mathlive";
import { atomStart, depthAt, isPair, latexAt, PLACEHOLDER } from "./boxes.ts";
import { scriptsEnd } from "./stops.ts";
import { undoStep } from "./undoStep.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "lastOffset" | "position" | "selectionIsCollapsed">;

/** The empty `\left(` pair that `)` closes: `x` the position before it (a function's name stands before that), `q` its offset,
 *  `from` where its power ends (`q` with none). */
export interface EmptyPair {
  readonly x: number;
  readonly q: number;
  readonly from: number;
}

/** The nearest `\left(` pair before the caret, on the caret's level, whose body is only □ (or nothing) and that has at least one
 *  atom between it and the caret; the pairs with a body between are skipped. None: a dead press. */
export function emptyPairBefore(mf: Field): EmptyPair | undefined {
  if (!mf.selectionIsCollapsed) return undefined;
  const c = mf.position;
  const d = depthAt(mf, c);
  for (let o = c; o > 0; o--) {
    const depth = depthAt(mf, o);
    if (depth > d) continue; // a part of an atom on the level
    const l = latexAt(mf, o);
    if (depth < d || l === "") return undefined; // the box's own start (its sentinel), or above it
    if (!l.startsWith("\\left(")) continue;
    const x = atomStart(mf, o);
    const atoms = o - x - 2; // the body's atoms after its sentinel (x + 1)
    if (atoms > 1 || (atoms === 1 && latexAt(mf, o - 1) !== PLACEHOLDER)) continue;
    const from = scriptsEnd(mf, o);
    return from < c ? { x, q: o, from } : undefined;
  }
  return undefined;
}

/** `)` with no open pair: the text between the nearest empty pair and the caret goes into the pair, the caret after its `)`
 *  and its power; one Undo step (R987's form). False: no such pair (nothing changed). */
export function closeEmptyPair(mf: MathfieldElement): boolean {
  const hit = emptyPairBefore(mf);
  if (!hit) return false;
  const c = mf.position;
  const behind = mf.lastOffset - c; // the atoms after the caret stay where they are
  undoStep(mf, () => {
    const text = mf.getValue(hit.from, c, "latex");
    mf.selection = { ranges: [[hit.from, c]] };
    mf.executeCommand("deleteBackward");
    if (hit.q - 1 > hit.x + 1) mf.selection = { ranges: [[hit.x + 1, hit.q - 1]] }; // the □
    else mf.position = hit.x + 1;
    mf.insert(text, { format: "latex", selectionMode: "after" });
    mf.position = mf.lastOffset - behind; // after the pair and its power
  });
  return true;
}

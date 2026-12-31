// SPDX-License-Identifier: GPL-3.0-or-later
// R1102 (F681): a picked chip is one value, but only its tint says so: −1.5 then x² read `−1.5²`, which as written is
// −2.25, and the row said = 2.25. The key that raises a chip whose value is more than one term (oneTerm.ts
// chipNeedsBrackets) puts real brackets round it, so every reader (the line, the row, the exports, speech) sees one form.
import type { MathfieldElement } from "mathlive";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { GREEK } from "../input/insertSymbol.ts";
import { atomAfter, atomStart, isName, isNumberPart, latexAt } from "./boxes.ts";
import type { KeyBack } from "./delete.ts";
import { linePowerStart } from "./linePower.ts";
import { bracketsBeside, chipNeedsBrackets, isNamed, readsAsDifference } from "./oneTerm.ts";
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

/** A digit beside a chip is no product (Enter refuses the line), so a typed one brackets nothing. */
const factor = (l: string): string => (isNumberPart(l) || l === "{,}" ? "" : l);
/** A letter, a name, a subscripted one, Ans or a result chip: a bracket after it is a call or an index (f(3+4i), L(−1.5)).
 *  π is a constant. */
const takesBracket = (l: string): boolean =>
  (l.length === 1 && l.toLowerCase() !== l.toUpperCase()) || l.startsWith("_") || l === "\\ans" || l.startsWith("\\res{") ||
  (l !== "\\pi" && l.startsWith("\\") && Object.hasOwn(GREEK, l.slice(1))) || isName(l) || isNamed(l);
/** R1124f1: after such an atom the chip stays bare, whatever follows it (a × there would break the next key: f+×…; F692). */
const mustPair = (chip: string, prev: string, next: string): boolean =>
  !takesBracket(prev) && (bracketsBeside(chip, factor(prev), factor(next)) || readsAsDifference(chip, factor(prev)));

/** Brackets round the chip from `from` to `to`; the caret or selection stays on the atoms it was on. */
function pair(mf: MathfieldElement, from: number, to: number): void {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const last = mf.lastOffset;
  const chip = mf.getValue(from, to, "latex");
  mf.selection = { ranges: [[from, to]] };
  mf.insert(`\\left(${chip}\\right)`, { format: "latex", selectionMode: "after" });
  const grown = mf.lastOffset - last;
  const moved = (o: number): number => (o >= to ? o + grown : o);
  mf.selection = { ranges: [[moved(a), moved(b)]] };
}

/**
 * R1124 (F688): do a key or an insert (`press`). A result chip at either end of what it wrote that the line would now read
 * as another value (2×3+4i; a fraction before −1.5; a sign or ÷ put before it) gets real brackets (mustPair), in the same
 * Undo step. Returns what ⌫ right after takes back (the brackets and what was written, the bare chip left), else undefined.
 */
export function mendChips(mf: MathfieldElement, press: () => void): KeyBack | undefined {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  const after = atomAfter(mf, hi);
  const left = chipNeedsBrackets(latexAt(mf, lo)) ? latexAt(mf, lo) : undefined;
  const right = after && chipNeedsBrackets(latexAt(mf, after)) ? latexAt(mf, after) : undefined;
  if (!left && !right) return void press();
  const line = mf.getValue();
  const from = left ? atomStart(mf, lo) : lo;
  const to = right ? after : hi;
  const atoms = mf.getValue(from, to, "latex");
  const tail = mf.lastOffset - to;
  const rest = mf.lastOffset - hi; // what follows the place written to
  let back: KeyBack | undefined;
  undoStep(mf, () => {
    press();
    if (mf.getValue() === line) return;
    let paired = false;
    const q = mf.lastOffset - rest;
    const r = right ? atomAfter(mf, q) : 0;
    if (r && latexAt(mf, r) === right && mustPair(right, latexAt(mf, q), "")) {
      pair(mf, q, r);
      paired = true;
    }
    if (left && latexAt(mf, lo) === left) paired = mendOne(mf, lo) || paired;
    if (paired && a === b) back = { bracket: from, atoms, tail, caret: lo };
  });
  return back;
}

/** The chip at offset `at`, if the atoms on its two sides read it as another value, goes in brackets: true if it did. */
function mendOne(mf: MathfieldElement, at: number): boolean {
  const chip = at > 0 ? latexAt(mf, at) : "";
  if (!chipNeedsBrackets(chip)) return false;
  const from = atomStart(mf, at);
  const next = atomAfter(mf, at);
  if (!mustPair(chip, from > 0 ? latexAt(mf, from) : "", next ? latexAt(mf, next) : "")) return false;
  pair(mf, from, at);
  return true;
}

/**
 * R1124: do a ⌫, Del or cut (`press`, in its own Undo step). It can bring × beside a chip no key wrote one beside (`2×5+`
 * and a picked 3+4i, the `5+` taken out), or take its brackets away: a chip then at the caret gets them (mendOne).
 */
export function mendDelete(mf: MathfieldElement, press: () => void): void {
  const line = mf.getValue();
  press();
  if (mf.getValue() === line) return;
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const after = atomAfter(mf, Math.max(a, b));
  if (after) mendOne(mf, after); // (the one after first: its brackets leave the offsets before it)
  mendOne(mf, Math.min(a, b));
}

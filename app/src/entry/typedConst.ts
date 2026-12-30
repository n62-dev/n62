// SPDX-License-Identifier: GPL-3.0-or-later
// R1110 (owner, 2026-12-29): on a hardware keyboard the word `pi` typed alone is π, and an `i` typed right after a number
// is the imaginary unit; they go on the line as the keys' own atoms, so what it shows is what is computed. A word is not
// over until another key: a letter, a digit or `_` typed right after takes the letters back first (`pin`, `pi2`, `2int(`),
// and so does Undo. A stored name `pi` or `i`, a name's subscript and a name prompt's text stay letters. An `i` the line
// uses as its own name stays that letter after a number too (R1110f1: `sum(2i,i,1,4)`, `f(i):=2i`). Loaded with the
// field (field.ts runOnField).
import type { MathfieldElement } from "mathlive";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { typedName } from "../engine/nameRegistryStart.ts";
import { atomAfter, atomStart, depthAt, isPair, isPowerNode, latexAt, nodeAt } from "./boxes.ts";
import { isNumberLatex, numberRunStart } from "./numberRun.ts";
import { undoStep } from "./undoStep.ts";

const LETTERS: ReadonlySet<string> = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz");
const DIGITS: ReadonlySet<string> = new Set("0123456789");
/** What goes on with a word: a digit, `_` (Store in replays them as a name's too), a letter typed on a hardware keyboard. */
const goesOn = (a: ActionBody): boolean => a.kind === "type" && (DIGITS.has(a.text) || a.text === "_" || (!!a.name && LETTERS.has(a.text)));

/** What the field's last word changed: how to give it back when the word goes on, and the line it left. */
const made = new WeakMap<object, { back: () => void; state: string }>();
const stored = new WeakMap<object, () => readonly string[]>();
const stateOf = (mf: MathfieldElement): string => `${mf.getValue()}\n${JSON.stringify(mf.selection.ranges)}`;

/** The user's names (EntryController.stored: engine names, a stored i is `i_`), read at each word. */
export const setStored = (mf: MathfieldElement, names: () => readonly string[]): void => void stored.set(mf, names);

/** True if position `o` is in a name's subscript (`x_pi`): not in the exponent of `_{…}^{…}`, not in evaluate-at's bounds. */
function inSubscript(mf: MathfieldElement, o: number): boolean {
  let d = depthAt(mf, o);
  for (let p = o + 1; d > 0 && p <= mf.lastOffset; p++) {
    if (depthAt(mf, p) >= d) continue;
    const n = latexAt(mf, p).startsWith("_") ? nodeAt(mf, p) : undefined; // (evaluate-at's `_` atom is a template's)
    const box = isPowerNode(n) ? n.boxes[1] : undefined; // (base, subscript, then the exponent's box when it has one)
    if (box && o >= box.s && o <= box.e) return true;
    d = depthAt(mf, p);
  }
  return false;
}

const replace = (mf: MathfieldElement, from: number, to: number, latex: string): void => {
  mf.selection = { ranges: [[from, to]] };
  mf.insert(latex, { format: "latex", selectionMode: "after" });
};

/** True if a letter `i` stands alone before position `end` (no letter beside it, no subscript on it): the line's own name. */
function namesI(mf: MathfieldElement, end: number): boolean {
  for (let o = 1; o <= end; o++) {
    if (latexAt(mf, o) !== "i" || LETTERS.has(latexAt(mf, atomStart(mf, o)))) continue;
    const next = atomAfter(mf, o);
    const after = next ? latexAt(mf, next) : "";
    if (!LETTERS.has(after) && !after.startsWith("_")) return true;
  }
  return false;
}

/**
 * A letter `i` typed after the separator at `sep` (depth `d`) in a bracket names that bracket's variable: each imaginary
 * unit right after a number in the arguments before it, nested boxes too, becomes the letter again, in one Undo step.
 */
function nameEarlier(mf: MathfieldElement, sep: number, d: number): void {
  let close = sep;
  while (close <= mf.lastOffset && depthAt(mf, close) >= d) close++;
  if (d === 0 || !isPair(mf, close)) return;
  const units: number[] = [];
  for (let o = sep - 1; o > 0 && !(depthAt(mf, o) === d && latexAt(mf, o) === ""); o--)
    if (latexAt(mf, o) === "\\imaginaryI" && isNumberLatex(latexAt(mf, atomStart(mf, o)))) units.unshift(o);
  if (units.length === 0) return;
  const starts = units.map((o) => atomStart(mf, o));
  const caret = mf.position;
  const last = mf.lastOffset;
  let shorter = 0; // (the unit has atoms of its own, the letter none)
  undoStep(mf, () => {
    for (let k = units.length - 1; k >= 0; k--) replace(mf, starts[k]!, units[k]!, "i"); // (from the right: the rest stays put)
    shorter = last - mf.lastOffset;
    mf.position = caret - shorter;
  });
  const each = shorter / units.length;
  const back = (): void => {
    const to = mf.position + shorter;
    for (let k = units.length - 1; k >= 0; k--) {
      const from = starts[k]! - k * each;
      replace(mf, from, from + 1, "\\imaginaryI");
    }
    mf.position = to;
  };
  made.set(mf, { back, state: stateOf(mf) });
}

/** After a letter typed on a hardware keyboard: the letters before the caret become π or i where the rule says so. */
function make(mf: MathfieldElement): void {
  if (!mf.selectionIsCollapsed) return;
  const end = mf.position;
  const d = depthAt(mf, end);
  const at = (o: number): string => (o > 0 && depthAt(mf, o) === d ? latexAt(mf, o) : "");
  let start = end;
  let letters = "";
  for (; LETTERS.has(at(start)); start--) letters = at(start) + letters;
  if ((letters !== "pi" && letters !== "i") || stored.get(mf)?.().some((n) => typedName(n) === letters)) return;
  const next = atomAfter(mf, end); // (a letter or a digit after the caret is the same word, a subscript its name)
  const after = next ? latexAt(mf, next) : "";
  if (LETTERS.has(after) || DIGITS.has(after) || after.startsWith("_") || inSubscript(mf, end)) return; // (an exponent is no name's)
  if (letters === "i") {
    if (at(start) === "," || at(start) === ";") return nameEarlier(mf, start, d);
    const num = numberRunStart(mf, start, d); // `num`: the atom before the number, none of a name's (x2i)
    if (num === start || LETTERS.has(at(num)) || namesI(mf, start)) return;
  }
  undoStep(mf, () => replace(mf, start, end, letters === "i" ? "\\imaginaryI" : "\\pi"));
  made.set(mf, { back: () => replace(mf, start, mf.position, letters), state: stateOf(mf) });
}

/** A field's key (`press`), with the word rule round it. `prompt`: a name is being typed, its letters are text. */
export function typedConst(mf: MathfieldElement, a: ActionBody, prompt: boolean, press: () => void): void {
  const word = made.get(mf);
  made.delete(mf);
  if (word && goesOn(a) && word.state === stateOf(mf)) undoStep(mf, word.back);
  press();
  if (!prompt && a.kind === "type" && a.name) make(mf);
}

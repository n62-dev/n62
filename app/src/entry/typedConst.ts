// SPDX-License-Identifier: GPL-3.0-or-later
// R1110 (owner, 2026-12-29): on a hardware keyboard the word `pi` typed alone is π, and an `i` typed right after a number
// is the imaginary unit; they go on the line as the keys' own atoms, so what it shows is what is computed. A word is not
// over until another key: a letter, a digit or `_` typed right after takes the letters back first (`pin`, `pi2`, `2int(`),
// and so does Undo. A stored name `pi` or `i`, a name's subscript and a name prompt's text stay letters. Loaded with the
// field (field.ts runOnField).
import type { MathfieldElement } from "mathlive";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { typedName } from "../engine/nameRegistryStart.ts";
import { atomAfter, depthAt, isPowerNode, isScript, latexAt, nodeAt } from "./boxes.ts";
import { numberRunStart } from "./numberRun.ts";
import { undoStep } from "./undoStep.ts";

const LETTERS: ReadonlySet<string> = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz");
const DIGITS: ReadonlySet<string> = new Set("0123456789");
/** What goes on with a word: a digit, `_` (Store in replays them as a name's too), a letter typed on a hardware keyboard. */
const goesOn = (a: ActionBody): boolean => a.kind === "type" && (DIGITS.has(a.text) || a.text === "_" || (!!a.name && LETTERS.has(a.text)));

/** The field's last word made a constant: where its atom starts, its letters and the line it left. */
const made = new WeakMap<object, { start: number; letters: string; state: string }>();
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
  if (LETTERS.has(after) || DIGITS.has(after) || (next && isScript(mf, next)) || inSubscript(mf, end)) return;
  if (letters === "i") {
    const num = numberRunStart(mf, start, d); // `num`: the atom before the number, none of a name's (x2i)
    if (num === start || LETTERS.has(at(num))) return;
  }
  undoStep(mf, () => {
    mf.selection = { ranges: [[start, end]] };
    mf.insert(letters === "i" ? "\\imaginaryI" : "\\pi", { format: "latex", selectionMode: "after" });
  });
  made.set(mf, { start, letters, state: stateOf(mf) });
}

/** A field's key (`press`), with the word rule round it. `prompt`: a name is being typed, its letters are text. */
export function typedConst(mf: MathfieldElement, a: ActionBody, prompt: boolean, press: () => void): void {
  const word = made.get(mf);
  made.delete(mf);
  if (word && goesOn(a) && word.state === stateOf(mf))
    undoStep(mf, () => {
      mf.selection = { ranges: [[word.start, mf.position]] };
      mf.insert(word.letters, { format: "latex", selectionMode: "after" });
    });
  press();
  if (!prompt && a.kind === "type" && a.name) make(mf);
}

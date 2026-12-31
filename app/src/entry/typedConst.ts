// SPDX-License-Identifier: GPL-3.0-or-later
// R1110 (owner, 2026-12-29): on a hardware keyboard the word `pi` typed alone is π, and an `i` typed right after a number
// is the imaginary unit; they go on the line as the keys' own atoms, so what it shows is what is computed. A word is not
// over until another key: a letter, a digit or `_` typed right after takes the letters back first (`pin`, `pi2`, `2int(`),
// and so does Undo. A stored name `pi` or `i`, a name's subscript and a name prompt's text stay letters. An `i` the line
// uses as its own name stays that letter after a number too (R1110f1, R1110f2: `sum(2i,i,1,4)`, `f(i):=2i`, the variable
// box of a template). Loaded with the field (field.ts runOnField).
import type { MathfieldElement } from "mathlive";
import type { ActionBody } from "../keyboard/keyboard.ts";
import { typedName } from "../engine/nameRegistryStart.ts";
import { atomAfter, atomStart, boxTemplate, depthAt, isPair, isPowerNode, latexAt, nodeAt, type Box } from "./boxes.ts";
import { isNumberLatex, numberRunStart } from "./numberRun.ts";
import { undoStep } from "./undoStep.ts";

const LETTERS: ReadonlySet<string> = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz");
const DIGITS: ReadonlySet<string> = new Set("0123456789");
const isSeparator = (l: string): boolean => l === "," || l === ";";
/** The operators whose first box is their variable's. */
const BOUNDED = ["\\lim", "\\sum", "\\prod"] as const;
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

/** Positions `from` … `to`: the earlier arguments of a bracket, or a template's main box. */
type Scope = { from: number; to: number };

/** The template's variable box and main box, if the atom at `q` is ∫, the derivative, evaluate-at, lim, Σ or Π. */
function variableOf(mf: MathfieldElement, q: number): { v: Box; main: Box } | undefined {
  const l = latexAt(mf, q);
  const integral = l.startsWith("\\int");
  const second = l.startsWith("\\frac") || l.startsWith("\\left."); // (the derivative, evaluate-at)
  if (!integral && !second && !BOUNDED.some((n) => l.startsWith(n))) return undefined;
  const t = boxTemplate(mf, q);
  if (t?.main === undefined) return undefined;
  const k = integral ? t.boxes.length - 1 : second ? 1 : 0; // (∫'s after its d; lim's, Σ's and Π's first)
  const v = t.boxes[k];
  if (!v || k === t.main || (l.startsWith("\\frac") && v.s === v.from)) return undefined; // (a fraction without ∂ has no variable)
  return { v, main: t.boxes[t.main]! };
}

/**
 * The scope of the name, if the `i` at offset `o` stands in a naming place: a lone argument after a comma or semicolon in
 * a bracket (the arguments before it), or all of a template's variable box (its main box; ∫'s bounds are outside it).
 */
function scopeOf(mf: MathfieldElement, o: number): Scope | undefined {
  if (latexAt(mf, o) !== "i") return undefined;
  for (let q = 1; q <= mf.lastOffset; q++) {
    const t = variableOf(mf, q);
    if (t && t.v.e === o && t.v.s === o - 1) return { from: t.main.s, to: t.main.e };
  }
  const d = depthAt(mf, o);
  const sep = atomStart(mf, o);
  const next = atomAfter(mf, o);
  if (d === 0 || !isSeparator(latexAt(mf, sep)) || (next && !isSeparator(latexAt(mf, next)))) return undefined;
  let close = sep;
  while (close <= mf.lastOffset && depthAt(mf, close) >= d) close++;
  if (!isPair(mf, close)) return undefined;
  let from = sep - 1;
  while (from > 0 && !(depthAt(mf, from) === d && latexAt(mf, from) === "")) from--;
  return { from, to: sep - 1 };
}

/**
 * True if the line uses `i` as its own name at position `pos`: a lone letter `i` stands before it (no letter beside it,
 * not in a subscript and none on it), or a naming place anywhere has `pos` in its scope.
 */
function namesI(mf: MathfieldElement, pos: number): boolean {
  for (let o = 1; o <= mf.lastOffset; o++) {
    if (latexAt(mf, o) !== "i") continue;
    const scope = scopeOf(mf, o);
    if (scope && pos >= scope.from && pos <= scope.to) return true;
    if (o > pos || LETTERS.has(latexAt(mf, atomStart(mf, o))) || inSubscript(mf, o)) continue;
    const next = atomAfter(mf, o);
    const after = next ? latexAt(mf, next) : "";
    if (!LETTERS.has(after) && !after.startsWith("_")) return true;
  }
  return false;
}

/** A lone `i` typed in a naming place: each imaginary unit right after a number in its `scope`, nested boxes too, becomes the letter again, in one Undo step. */
function nameScope(mf: MathfieldElement, { from, to }: Scope): void {
  const units: number[] = [];
  for (let o = from + 1; o <= to; o++)
    if (latexAt(mf, o) === "\\imaginaryI" && isNumberLatex(latexAt(mf, atomStart(mf, o)))) units.push(o);
  if (units.length === 0) return;
  const starts = units.map((o) => atomStart(mf, o));
  const caret = mf.position;
  const before = units.filter((o) => o <= caret).length; // (Σ's and lim's body comes after the variable)
  const last = mf.lastOffset;
  let each = 0; // (the unit has atoms of its own, the letter none)
  undoStep(mf, () => {
    for (let k = units.length - 1; k >= 0; k--) replace(mf, starts[k]!, units[k]!, "i"); // (from the right: the rest stays put)
    each = (last - mf.lastOffset) / units.length;
    mf.position = caret - before * each;
  });
  const back = (): void => {
    const at = mf.position + before * each;
    for (let k = units.length - 1; k >= 0; k--) {
      const o = starts[k]! - k * each;
      replace(mf, o, o + 1, "\\imaginaryI");
    }
    mf.position = at;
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
    const scope = scopeOf(mf, end);
    if (scope) return nameScope(mf, scope);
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

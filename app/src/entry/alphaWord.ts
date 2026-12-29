// SPDX-License-Identifier: GPL-3.0-or-later
// R358 (docs/archive/name-rules.md; the owner 2026-11-16: one name everywhere, CAS too): a run of letters typed under one
// Alpha lock is one name. The first letter goes on the line as typed (one letter stays a letter); each next letter of the
// same run replaces it, or the run's `\operatorname{…}`, with `\operatorname{<run>}`, one atom right before the caret (its
// letters are offsets of their own before it, so the run spans its start to the caret).
// ⌫ inside the run takes its last letter back. The open run is kept per field: its start (the offset before its atom), its
// letters, the lock run it belongs to (Session.wordRun, which a lock's end and every key that is no letter move on) and the
// line as the run left it, so a tap, a cursor move or anything else that changed the line or the caret closes it. Each
// letter is one MathLive insert, so one Undo step. A–F right after `0x` are a hex literal's digits (R191), no word. Loaded with MathLive (field.ts), outside the start chunk. Plain TS.
import type { MathfieldElement } from "mathlive";

type Field = Pick<MathfieldElement, "getValue" | "position" | "selection" | "selectionIsCollapsed" | "insert" | "executeCommand">;

/** The open run of a field: where its atom starts, its letters, its lock run and the line it left. */
interface Run {
  start: number;
  letters: string;
  run: number;
  state: string;
}
const open = new WeakMap<object, Run>();
const stateOf = (mf: Field): string => `${mf.getValue()}\n${JSON.stringify(mf.selection.ranges)}`;
/** The run's LaTeX: one letter as itself, more as one name. */
export const wordLatex = (letters: string): string => (letters.length === 1 ? letters : `\\operatorname{${letters}}`);
/** True if `text` is a letter the lock's run takes (the alpha layer's Latin letters). */
export const isWordLetter = (text: string): boolean => /^[A-Za-z]$/.test(text);

/** R191: a hex literal's start (`0x`, its digits so far): A–F typed there are its digits, never a word (`0xFF` is 255). */
const HEX = /(?:^|[^0-9.A-Za-z])0[xX][0-9A-Fa-f]*$/;

/** The field's open run of lock run `run`, the line as it left it; undefined when there is none, or it was closed. */
function current(mf: Field, run: number): Run | undefined {
  const o = open.get(mf);
  if (!o || o.run !== run || o.state !== stateOf(mf) || !mf.selectionIsCollapsed) return undefined;
  return o;
}

/** Put `letters` in the place of the run's atom, the caret after it, and keep the run open (none left: closed). */
function put(mf: Field, o: Run, letters: string): void {
  mf.selection = { ranges: [[o.start, mf.position]] }; // (the run's atom: `\operatorname`'s letters are offsets before it)
  if (letters) mf.insert(wordLatex(letters), { format: "latex", selectionMode: "after" });
  else mf.executeCommand("deleteBackward");
  if (letters) open.set(mf, { ...o, letters, state: stateOf(mf) });
  else open.delete(mf);
}

/** True if a letter typed in lock run `run` goes on with the open run (joinWord). */
export const joins = (mf: Field, run: number): boolean => current(mf, run) !== undefined;

/** A letter typed in lock run `run`: it joins the open run (true), or false and the caller types it, then calls `started`. */
export function joinWord(mf: Field, text: string, run: number): boolean {
  const o = current(mf, run);
  if (!o) return false;
  put(mf, o, o.letters + text);
  return true;
}

/** After the caller typed `text` as the first letter of lock run `run`: the run opens on it (one atom right before the caret). */
export function started(mf: Field, text: string, run: number): void {
  const start = mf.position - 1;
  if (!mf.selectionIsCollapsed || start < 0 || (/^[A-Fa-f]$/.test(text) && HEX.test(mf.getValue(0, start, "latex")))) return void open.delete(mf);
  open.set(mf, { start, letters: text, run, state: stateOf(mf) });
}

/** ⌫ inside lock run `run`'s open run: its last letter goes (true); false where there is none (⌫ does its own job). */
export function wordBack(mf: Field, run: number): boolean {
  const o = current(mf, run);
  if (!o) return false;
  put(mf, o, o.letters.slice(0, -1));
  return true;
}

/** Any other key on the field closes its run. */
export function endWord(mf: Field): void {
  open.delete(mf);
}

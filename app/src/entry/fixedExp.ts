// SPDX-License-Identifier: GPL-3.0-or-later
// R1068 (F602): the exponent a key wrote itself (x²'s 2, x⁻¹'s -1) is one step for ▶ and ◀, with no stop in it; an
// exponent the user typed (xʸ) keeps its stops. Both are the same LaTeX on the line, so the line remembers which is which:
// one flag per `^2` / `^-1` atom, in offset order, so a ÷ or a bracket that takes the power in keeps it. An exponent the
// user changes (a tap into it) is no such atom any more. A line set from outside (a recalled row, the kept line) has none.
// Held by the line's `Grown` (matgrow.ts). Public MathLive API only; offsets and depths as in boxes.ts.
import type { MathfieldElement } from "mathlive";
import { atomStart, latexAt } from "./boxes.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "lastOffset" | "position" | "selection" | "getValue">;

/** The inserts of spec/keyboard.yaml that write an exponent of their own: x², x⁻¹ and one-line x⁻¹. */
const KEY_POWERS: ReadonlySet<string> = new Set(["#@^{2}", "#@^{-1}", "\\left(#@\\right)^{-1}"]);
/** Such an exponent as MathLive writes its atom, braces or none. */
const SCRIPTS: ReadonlySet<string> = new Set(["^2", "^{2}", "^{-1}"]);
/** The lines Undo and Redo can still find their flags by. */
const KEPT = 200;

/** The offsets of the line's `^2` / `^-1` atoms, in order. */
function scripts(mf: Field): number[] {
  const out: number[] = [];
  for (let o = 1; o <= mf.lastOffset; o++) if (SCRIPTS.has(latexAt(mf, o))) out.push(o);
  return out;
}

/** The cursor, or the two ends of the selection. */
function caret(mf: Field): [number, number] {
  const r = mf.selection.ranges[0] ?? [mf.position, mf.position];
  return [Math.min(...r), Math.max(...r)];
}

export class FixedExps {
  private flags: boolean[] = [];
  /** Where the atoms and the cursor were when the flags were last read. */
  private at: { qs: number[]; lo: number; hi: number } = { qs: [], lo: 0, hi: 0 };
  private readonly seen = new Map<string, boolean[]>();

  /** The line was set or cleared: no exponent on it is a key's. */
  clear(): void {
    this.flags = [];
    this.at = { qs: [], lo: 0, hi: 0 };
    this.seen.clear();
  }

  /**
   * Find the flags again, before and after every action and before an insert. As many atoms as before: the same ones. More or fewer: the edit
   * was at the cursor, so those before it keep their place from the start, those after it from the end. `undoing`: Undo
   * or Redo brought a line back, with the flags it had.
   */
  refresh(mf: Field, undoing = false): void {
    const qs = scripts(mf);
    const [lo, hi] = caret(mf);
    const old = this.flags;
    const n = qs.length;
    const line = mf.getValue();
    const kept = undoing ? this.seen.get(line) : undefined;
    if (kept?.length === n) this.flags = [...kept];
    else if (n !== old.length) {
      const head = Math.min(this.at.qs.filter((q) => q <= this.at.lo).length, qs.filter((q) => q <= lo).length);
      const tail = Math.min(this.at.qs.filter((q) => q > this.at.hi).length, qs.filter((q) => q > hi).length, old.length - head, n - head);
      const between = old.length - head - tail;
      // (more between them than before: a key wrapped what was selected, its own exponent coming after the old ones)
      const kept = between <= n - head - tail ? head + between : head;
      this.flags = qs.map((_, i) => (i >= n - tail ? old[old.length - n + i] === true : i < kept && old[i] === true));
    }
    this.at = { qs, lo, hi };
    this.remember(line);
  }

  /** The key that inserted `latex` has run: where it wrote an exponent of its own (`had`: the atoms before it), the first
   *  such atom from the cursor on is it. */
  wrote(mf: Field, latex: string, had: number): void {
    if (!KEY_POWERS.has(latex)) return;
    this.refresh(mf);
    const [lo] = caret(mf);
    const i = this.at.qs.findIndex((q) => q >= lo);
    if (i < 0 || this.at.qs.length <= had) return;
    this.flags[i] = true;
    this.remember(mf.getValue());
  }

  /** How many exponent atoms the line holds, as last read. */
  get count(): number {
    return this.flags.length;
  }

  /** A key's exponent stands right after position `c`: its base ends there. */
  follows(mf: Field, c: number): boolean {
    return this.at.qs.some((q, i) => this.flags[i] === true && atomStart(mf, q) === c);
  }

  /** Position `p` is inside a key's exponent that `from` is not in: an arrow from `from` does not stop there. */
  inside(mf: Field, p: number, from: number): boolean {
    return this.at.qs.some((q, i) => {
      if (this.flags[i] !== true) return false;
      const s = atomStart(mf, q);
      return p > s && p < q && !(from > s && from < q);
    });
  }

  private remember(line: string): void {
    this.seen.delete(line);
    this.seen.set(line, [...this.flags]);
    if (this.seen.size > KEPT) this.seen.delete(this.seen.keys().next().value ?? "");
  }
}

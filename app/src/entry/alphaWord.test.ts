// SPDX-License-Identifier: GPL-3.0-or-later
// R358: the Alpha lock's word on a stand-in field (entry/alphaWord.ts). The field keeps MathLive's offsets: a letter is one
// offset, `\operatorname{RATE}` six (its sentinel and letters, then the atom), so the run spans its start to the caret.
import { describe, expect, it } from "vitest";
import { endWord, joinWord, started, wordBack, wordLatex } from "./alphaWord.ts";

type Slot = { latex: string; top: boolean };
/** A field of slots (offset o is after slot o - 1); `inserts` counts the inserts (each one Undo step in MathLive). */
function field(line = "") {
  const slotsOf = (latex: string): Slot[] => {
    const m = /^\\operatorname\{([A-Za-z]+)\}$/.exec(latex);
    if (m) return [{ latex: "", top: false }, ...[...(m[1] as string)].map((c) => ({ latex: `\\mathrm{${c}}`, top: false })), { latex, top: true }];
    return [...latex].map((c) => ({ latex: c, top: true }));
  };
  let slots: Slot[] = slotsOf(line);
  let range: [number, number] = [slots.length, slots.length];
  const mf = {
    inserts: 0,
    getValue: (from = 0, to = slots.length) => slots.slice(from, to).filter((s) => s.top).map((s) => s.latex).join(""),
    get position() {
      return range[1];
    },
    set position(o: number) {
      range = [o, o];
    },
    get selection() {
      return { ranges: [range] as [number, number][] };
    },
    set selection(s: { ranges: [number, number][] }) {
      range = s.ranges[0] as [number, number];
    },
    get selectionIsCollapsed() {
      return range[0] === range[1];
    },
    insert(latex: string) {
      mf.inserts++;
      const add = slotsOf(latex);
      slots = [...slots.slice(0, range[0]), ...add, ...slots.slice(range[1])];
      range = [range[0] + add.length, range[0] + add.length];
      return true;
    },
    executeCommand(cmd: string) {
      if (cmd !== "deleteBackward" || range[0] === range[1]) throw new Error(cmd);
      slots = [...slots.slice(0, range[0]), ...slots.slice(range[1])];
      range = [range[0], range[0]];
      return true;
    },
  };
  /** A letter as the caller types it: joined, else typed and the run opened on it. */
  const letter = (c: string, run: number): void => {
    if (!joinWord(mf as never, c, run)) {
      mf.insert(c);
      started(mf as never, c, run);
    }
  };
  return { mf, letter };
}

describe("the Alpha lock's word (R358)", () => {
  it("R A T E in one run is one name; each letter is one insert (one Undo step)", () => {
    const { mf, letter } = field("2+");
    for (const c of "RATE") letter(c, 1);
    expect(mf.getValue()).toBe("2+\\operatorname{RATE}");
    expect(mf.inserts).toBe(4);
  });
  it("one letter stays a letter", () => {
    const { mf, letter } = field();
    letter("A", 1);
    expect(mf.getValue()).toBe("A");
    expect(wordLatex("A")).toBe("A");
  });
  it("the run's start is kept while it lasts: a cursor move, an edit or another run closes it", () => {
    const away = field("x");
    away.letter("A", 1);
    away.mf.position = 1; // the caret moved (before A)
    away.letter("B", 1);
    expect(away.mf.getValue()).toBe("xBA");
    const edited = field();
    edited.letter("A", 1);
    edited.mf.insert("+");
    edited.letter("B", 1);
    expect(edited.mf.getValue()).toBe("A+B");
    const relocked = field();
    relocked.letter("A", 1);
    relocked.letter("B", 2); // the lock ended and came back (Session.wordRun moved on)
    expect(relocked.mf.getValue()).toBe("AB");
    const other = field();
    other.letter("A", 1);
    endWord(other.mf as never); // a key that is no letter (field.ts)
    other.letter("B", 1);
    expect(other.mf.getValue()).toBe("AB");
  });
  it("A–F after 0x are a hex literal's digits (R191), never a word; other letters, or A–F elsewhere, are", () => {
    const hex = field("0x");
    for (const c of "FF") hex.letter(c, 1);
    expect(hex.mf.getValue()).toBe("0xFF");
    const after = field("0xF+");
    for (const c of "AB") after.letter(c, 1);
    expect(after.mf.getValue()).toBe("0xF+\\operatorname{AB}");
    const ten = field("10x");
    for (const c of "AB") ten.letter(c, 1);
    expect(ten.mf.getValue()).toBe("10x\\operatorname{AB}");
  });
  it("⌫ inside the run takes its last letter back, down to nothing; then it is no longer the run's", () => {
    const { mf, letter } = field("5");
    for (const c of "RAT") letter(c, 1);
    expect(wordBack(mf as never, 1)).toBe(true);
    expect(mf.getValue()).toBe("5\\operatorname{RA}");
    letter("E", 1);
    expect(mf.getValue()).toBe("5\\operatorname{RAE}");
    expect([wordBack(mf as never, 1), wordBack(mf as never, 1)]).toEqual([true, true]);
    expect(mf.getValue()).toBe("5R");
    expect(wordBack(mf as never, 1)).toBe(true);
    expect(mf.getValue()).toBe("5");
    expect(wordBack(mf as never, 1)).toBe(false); // (⌫ then does its own job)
    letter("A", 1);
    expect(wordBack(mf as never, 2)).toBe(false); // after the lock: R258's ⌫, not the word's
  });
});

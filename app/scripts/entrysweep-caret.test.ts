// SPDX-License-Identifier: GPL-3.0-or-later
// R955: the caret, selection and tap checks (test/entrysweep/caret.ts: c1 to c4, t1) on hand-made before/after trees, one that must
// fail and one that must pass per check. The trees are written as `treeIn` reads MathLive's model (probed on the dev server,
// 2026-12-03: `\left(\frac34\right)^{23}` is the five boxes of LINE below); the failing ones come from bug list 5's hunt
// (2026-11-28): `3÷4 ▶ xʸ 2 3 ◀◀ ⌫ 7` put the exponent on the 7. (Beside entrysweep-checks.test.ts, R953's.)
import { describe, expect, it } from "vitest";
import {
  growProblem, landProblem, replaceProblem, shrinkProblem, tapProblem, termProblem, treeIn, turnProblem, walkProblem, type Box, type Step, type Tree,
} from "../test/entrysweep/caret.ts";

/** `(3/4)^{23}` as treeIn reads it: the bracket and the power's atom in the line, the fraction in the bracket, its two boxes, the exponent. */
const LINE = (exp: string[], num = ["3"]): Box[] => [
  { path: "", toks: ["(", "msubsup[superscript]"].map((t, i) => (i === 0 ? "leftright[body]" : t)) },
  { path: "/0.body", toks: ["\\frac[above,below]"] },
  { path: "/0.body/0.above", toks: num },
  { path: "/0.body/0.below", toks: ["4"] },
  { path: "/1.superscript", toks: exp },
];
const tree = (boxes: Box[], box: number, at: number, sel?: Tree["sel"]): Tree => ({ boxes, caret: { box, at }, ...(sel ? { sel } : {}) });
/** The walk of LINE(["2","3"]) as the dev server's ▶ makes it: offset and box per step. */
const RIGHT: Step[] = [[0, 0], [1, 1], [2, 2], [3, 2], [4, 3], [5, 3], [6, 1], [7, 0], [8, 4], [9, 4], [10, 4], [11, 0]].map(([pos, box]) => ({ pos, box }) as Step);
const LEFT = [...RIGHT].reverse();

describe("c3: a digit lands in the caret's box", () => {
  it("fails bug list 5's `3÷4 ▶ xʸ 2 3 ◀◀ ⌫ 7`: the caret before the exponent's box, the 7 in the exponent", () => {
    const why = landProblem(tree(LINE(["2", "3"]), 0, 1), tree(LINE(["7", "2", "3"]), 0, 1), "7");
    expect(why).toMatch(/landed in \/1\.superscript \[7 2 3\], not in the caret's box the line/);
  });
  it("fails a digit in the neighbour box (the numerator's caret, the 7 in the denominator) and a digit that made a box", () => {
    const den = LINE(["2"]);
    (den[3] as Box).toks = ["7", "4"];
    expect(landProblem(tree(LINE(["2"]), 2, 1), tree(den, 2, 1), "7")).toMatch(/landed in \/0\.body\/0\.below/);
    expect(landProblem(tree(LINE(["2"]), 4, 1), tree([...LINE(["2"]), { path: "/1.superscript/0.body", toks: ["7"] }], 4, 1), "7")).toMatch(/changed the boxes/);
  });
  it("fails a caret's box that got another digit or lost its text", () => {
    expect(landProblem(tree(LINE(["2"]), 4, 1), tree(LINE(["2", "8"]), 4, 2), "7")).toMatch(/not the box with 7 added/);
    expect(landProblem(tree(LINE(["2"]), 4, 1), tree(LINE(["7"]), 4, 1), "7")).toMatch(/not the box with 7 added/);
  });
  it("passes the 7 in the exponent when the caret was there, and a digit in an empty box (its □ goes)", () => {
    expect(landProblem(tree(LINE(["2", "3"]), 4, 0), tree(LINE(["7", "2", "3"]), 4, 1), "7")).toBeUndefined();
    expect(landProblem(tree(LINE(["□"]), 4, 0), tree(LINE(["7"]), 4, 1), "7")).toBeUndefined();
    // a box whose □ carries an exponent: the digit takes the □'s place, the exponent stays on it
    const sq = (b: string): Box[] => [{ path: "", toks: [`${b}[superscript]`] }, { path: "/0.superscript", toks: ["2"] }];
    expect(landProblem(tree(sq("□"), 0, 0), tree(sq("5"), 0, 1), "5")).toBeUndefined();
  });
});

describe("c1: ▶ visits every box in reading order, ◀ walks them back", () => {
  it("passes the dev server's walk of (3/4)^{23}", () => expect(walkProblem(RIGHT, LEFT, 5, 11)).toBeUndefined());
  it("fails a skipped box (▶ jumps from the bracket over the fraction's numerator), a press that stays, a walk short of the end", () => {
    const skip = RIGHT.filter((s) => s.box !== 2);
    expect(walkProblem(skip, [...skip].reverse(), 5, 11)).toMatch(/skipped the box 2/);
    const stuck = [...RIGHT.slice(0, 5), RIGHT[4] as Step, ...RIGHT.slice(5)];
    expect(walkProblem(stuck, LEFT, 5, 11)).toMatch(/▶ stayed at 4/);
    expect(walkProblem(RIGHT.slice(0, -1), LEFT, 5, 11)).toMatch(/▶ stopped at 10, not at the line's end 11/);
  });
  it("fails boxes out of reading order, and ◀ that goes through other boxes", () => {
    const swapped = RIGHT.map((s) => ({ ...s, box: s.box === 2 ? 3 : s.box === 3 ? 2 : s.box }));
    expect(walkProblem(swapped, [...swapped].reverse(), 5, 11)).toMatch(/order 0, 1, 3, 2, 4/);
    const back = LEFT.map((s) => (s.pos === 9 ? { ...s, box: 0 } : s)); // (◀ leaves the exponent between its 2 and 3)
    expect(walkProblem(RIGHT, back, 5, 11)).toMatch(/◀ walked the boxes/);
  });
});

describe("c1 on a Shift + 5 matrix (R185: ▶ at its last column's end adds a column, the next ▶ takes it back), R974", () => {
  // the night's line [ln(…)tan(□)]1 (last 27): ▶ from 25 grew the matrix (last 28) with the caret at 26, the next ▶ took the column
  // back and left the matrix, at 26 again (dev server, 2026-12-07). Here LINE's walk with such a pair at 8: the grown step's box (9,
  // a box of the grown line) is left out, so the order of LINE's own boxes is still asked
  const grown: Step[] = [...RIGHT.slice(0, 8), { pos: 8, box: 9, last: 12 }, ...RIGHT.slice(8)].map((s) => ({ last: 11, ...s }));
  it("passes two ▶ at one offset when the line changed between them, and leaves the grown line's boxes out", () =>
    expect(walkProblem(grown, LEFT, 5, 11)).toBeUndefined());
  it("fails two ▶ at one offset on the same line", () =>
    expect(walkProblem(grown.map((s) => ({ ...s, last: 11, box: s.box === 9 ? 4 : s.box })), LEFT, 5, 11)).toMatch(/▶ stayed at 8/));
  // R989 (night 303): [atan(6)] (last 6) as the dev server walks it: ▶ from 5 grows the matrix (last 7) with the caret at 6 in the
  // added column, the line's own last offset; the next ▶ takes the column back, at 6 again. The runner's walk stopped at the first 6,
  // so ◀ walked the grown line (every step left out) and its boxes were the grown line's
  const R6: Step[] = [[0, 0, 6], [1, 1, 6], [3, 2, 6], [4, 2, 6], [5, 1, 6], [6, 3, 7], [6, 0, 6]].map(([pos, box, last]) => ({ pos, box, last }) as Step);
  const L6: Step[] = [[6, 0], [5, 1], [4, 2], [3, 2], [1, 1], [0, 0]].map(([pos, box]) => ({ pos, box, last: 6 }) as Step);
  it("passes the walk that goes on to take the column back; fails one that ends in the added column (R989)", () => {
    expect(walkProblem(R6, L6, 3, 6)).toBeUndefined();
    const short = R6.slice(0, -1);
    expect(walkProblem(short, [{ pos: 6, box: 3, last: 7 }, ...L6.slice(1).map((s) => ({ ...s, last: 7 }))], 3, 6)).toMatch(/▶ stopped at 6 in a column ▶ added/);
  });
});

describe("c1 with an empty box ahead (R10: ▶ goes on to it)", () => {
  // \left(\int_{□}^{□}□\,d□\right)^{-1} as the dev server walks it: ▶ jumps from the line's start into ∫'s lower limit (box 2)
  const R: Step[] = [[0, 0], [2, 2], [3, 3], [4, 1], [5, 4], [6, 1], [8, 5], [9, 0], [10, 6], [11, 6], [12, 6], [13, 0]].map(([pos, box]) => ({ pos, box }) as Step);
  const L: Step[] = [[13, 0], [12, 6], [11, 6], [10, 6], [9, 0], [8, 5], [7, 1], [6, 1], [5, 4], [4, 1], [3, 3], [2, 2], [1, 1], [0, 0]].map(([pos, box]) => ({ pos, box }) as Step);
  it("passes ▶ that skips a filled box's start to reach the empty ones in order, with ◀ through every box", () => expect(walkProblem(R, L, 7, 13, [2, 3, 1, 5])).toBeUndefined());
  it("fails ▶ that skips an empty box, and ◀ that skips a box", () => {
    expect(walkProblem(R.filter((s) => s.box !== 5), L, 7, 13, [2, 3, 1, 5])).toMatch(/skipped the empty box 5/);
    expect(walkProblem(R, L.filter((s) => s.box !== 4), 7, 13, [2, 3, 1, 5])).toMatch(/◀ skipped the box 4/);
  });
});

describe("c2: ▶ then ◀ comes back", () => {
  it("fails ◀ that does not come back, and ▶ that stays away from the end", () => {
    expect(turnProblem(7, 8, 6, "▶◀", 11)).toMatch(/7 → 8 → 6, not back to 7/);
    expect(turnProblem(7, 7, 7, "▶◀", 11)).toMatch(/▶ stayed at 7/);
  });
  it("passes a round trip, and the edges (▶ at the end, ◀ at the start)", () => {
    expect(turnProblem(7, 8, 7, "▶◀", 11)).toBeUndefined();
    expect(turnProblem(11, 11, 10, "▶◀", 11)).toBeUndefined();
    expect(turnProblem(0, 0, 1, "◀▶", 11)).toBeUndefined();
  });
});

describe("c4: Select takes a term, grows, shrinks back; a digit replaces the selection", () => {
  const SUM: Box[] = [{ path: "", toks: ["1", "2", "+", "3"] }];
  it("fails Select that cuts a number, takes only an operator, or nothing", () => {
    expect(termProblem(tree(SUM, 0, 4, { box: 0, from: 1, to: 2 }))).toMatch(/cut a number/);
    expect(termProblem(tree(SUM, 0, 4, { box: 0, from: 2, to: 3 }))).toMatch(/only the operator \+/);
    expect(termProblem(tree(SUM, 0, 4))).toMatch(/selected nothing/);
  });
  it("R1052: a typed comma is a separator, no part of a number (point mode `,0.25` Select takes 0.25; `6 , 6` takes a 6); the decimal comma {,} is", () => {
    expect(termProblem(tree([{ path: "", toks: [",", "0", ".", "2", "5"] }], 0, 5, { box: 0, from: 1, to: 5 }))).toBeUndefined();
    expect(termProblem(tree([{ path: "", toks: ["6", ",", "6"] }], 0, 1, { box: 0, from: 0, to: 1 }))).toBeUndefined();
    expect(termProblem(tree([{ path: "", toks: ["1", "{,}", "5"] }], 0, 3, { box: 0, from: 0, to: 1 }))).toMatch(/cut a number/);
    expect(termProblem(tree(SUM, 0, 4, { box: 0, from: 1, to: 2 }))).toMatch(/cut a number/);
  });
  it("R1052: treeIn names the decimal comma's group atom {,} (the dev server's `1{,}5`: a group whose body is the typed `,`)", () => {
    type At = { type: string; value?: string; command?: string; captureSelection?: boolean; parent?: At; parentBranch?: string; branches: string[]; branch: (b: string) => At[] | undefined };
    const mk = (type: string, value: string, extra: Partial<At> = {}): At => ({ type, value, command: value, branches: [], branch: () => undefined, ...extra });
    const first = mk("first", ""), one = mk("mord", "1"), five = mk("mord", "5");
    const comma = mk("mpunct", ",");
    const group = mk("group", "", { command: "", captureSelection: true, branches: ["body"], branch: (b) => (b === "body" ? [mk("first", ""), comma] : undefined) });
    const body = [first, one, group, five];
    const root = mk("root", "", { branches: ["body"], branch: (b) => (b === "body" ? body : undefined) });
    for (const a of body) { a.parent = root; a.parentBranch = "body"; }
    const field = { _mathfield: { model: { root, at: () => five, position: 4, lastOffset: 5, selection: { ranges: [[4, 4]] } } } };
    expect(treeIn(field).boxes).toEqual([{ path: "", toks: ["1", "{,}", "5"] }]);
  });
  it("passes the dev server's Select from 12+3's end: the 3", () => expect(termProblem(tree(SUM, 0, 4, { box: 0, from: 3, to: 4 }))).toBeUndefined());
  it("fails a grow that does not hold the old selection, or drops it; passes 3 → 12+3, the numerator → the fraction, the whole line", () => {
    expect(growProblem(tree(SUM, 0, 4, { box: 0, from: 3, to: 4 }), tree(SUM, 0, 4, { box: 0, from: 0, to: 2 }))).toMatch(/does not hold it/);
    expect(growProblem(tree(SUM, 0, 4, { box: 0, from: 3, to: 4 }), tree(SUM, 0, 4))).toMatch(/dropped/);
    expect(growProblem(tree(SUM, 0, 4, { box: 0, from: 3, to: 4 }), tree(SUM, 0, 4, { box: 0, from: 0, to: 4 }))).toBeUndefined();
    expect(growProblem(tree(LINE(["2"]), 2, 1, { box: 2, from: 0, to: 1 }), tree(LINE(["2"]), 1, 1, { box: 1, from: 0, to: 1 }))).toBeUndefined();
    expect(growProblem(tree(SUM, 0, 4, { box: 0, from: 0, to: 4 }), tree(SUM, 0, 4, { box: 0, from: 0, to: 4 }))).toBeUndefined();
  });
  it("fails Deselect that does not go back; passes the dev server's 12+3 → 3", () => {
    expect(shrinkProblem({ sel: { box: 0, from: 3, to: 4 }, pos: 4 }, tree(SUM, 0, 4, { box: 0, from: 0, to: 4 }), 4)).toMatch(/not back to \[3, 4\)/);
    expect(shrinkProblem({ pos: 4 }, tree(SUM, 0, 4), 3)).toMatch(/caret at 3, not back at 4/);
    expect(shrinkProblem({ sel: { box: 0, from: 3, to: 4 }, pos: 4 }, tree(SUM, 0, 4, { box: 0, from: 3, to: 4 }), 4)).toBeUndefined();
  });
  it("R974: passes Deselect back to the caret in an empty box (its □ selected, at the caret); fails a □ elsewhere or a wider selection", () => {
    // tan(□): the night's `tan select deselect`, the □ selected at offset 3 before Select and after Deselect (dev server, 2026-12-07)
    const TAN: Box[] = [{ path: "", toks: ["\\tan", "leftright[body]"] }, { path: "/1.body", toks: ["□"] }];
    expect(shrinkProblem({ pos: 3 }, tree(TAN, 1, 1, { box: 1, from: 0, to: 1 }), 3)).toBeUndefined();
    expect(shrinkProblem({ pos: 3 }, tree(TAN, 1, 1, { box: 1, from: 0, to: 1 }), 4)).toMatch(/not the caret at 3/);
    expect(shrinkProblem({ pos: 3 }, tree(TAN, 0, 2, { box: 0, from: 0, to: 2 }), 3)).toMatch(/Deselect left \[0, 2\) selected, not the caret at 3/);
  });
  it("R1052: a digit on a selection before a stacked fraction may gain the × R985 puts there; no other change passes", () => {
    const F = "\\frac[above,below]";
    const [M, FR] = [(toks: string[]): Box[] => [{ path: "", toks }, { path: "/1.above", toks: ["1"] }, { path: "/1.below", toks: ["2"] }], F];
    const sel = tree(M(["M", FR]), 0, 1, { box: 0, from: 0, to: 1 });
    expect(replaceProblem(sel, tree(M(["2", "\\times", FR]), 0, 2), "2")).toBeUndefined();
    expect(replaceProblem(sel, tree(M(["2", FR]), 0, 1), "2")).toBeUndefined();
    expect(replaceProblem(sel, tree(M(["2", "7", FR]), 0, 2), "2")).toMatch(/left box 0/);
    const plus = tree(M(["M", "+", FR]), 0, 1, { box: 0, from: 0, to: 1 });
    expect(replaceProblem(plus, tree(M(["2", "+", FR]), 0, 1), "2")).toBeUndefined();
    expect(replaceProblem(plus, tree(M(["2", "\\times", "+", FR]), 0, 2), "2")).toMatch(/left box 0/);
    // the mixed number's \tfrac gets no ×, as in landProblem
    const T = "\\tfrac[above,below]";
    const s2 = tree(M(["M", T]), 0, 1, { box: 0, from: 0, to: 1 });
    expect(replaceProblem(s2, tree(M(["2", "\\times", T]), 0, 2), "2")).toMatch(/left box 0/);
    expect(replaceProblem(s2, tree(M(["2", T]), 0, 1), "2")).toBeUndefined();
    // a derivative (the fraction's numerator box starts with \partial) gets no × either: treeIn's token is the same `\frac[above,below]`, the box tells
    const D = (toks: string[]): Box[] => { const k = toks.indexOf(F); return [{ path: "", toks }, { path: `/${k}.above`, toks: ["\\partial", "f"] }, { path: `/${k}.below`, toks: ["\\partial", "x"] }]; };
    const s3 = tree(D(["M", F]), 0, 1, { box: 0, from: 0, to: 1 });
    expect(replaceProblem(s3, tree(D(["2", "\\times", F]), 0, 2), "2")).toMatch(/left box 0/);
    expect(replaceProblem(s3, tree(D(["2", F]), 0, 1), "2")).toBeUndefined();
    // landProblem likewise: before a plain fraction a × may follow the digit, before the derivative none
    expect(landProblem(tree(D([F]), 0, 0), tree(D(["2", "\\times", F]), 0, 1), "2")).toMatch(/not the box with 2 added/);
    expect(landProblem(tree(D([F]), 0, 0), tree(D(["2", F]), 0, 1), "2")).toBeUndefined();
  });
  it("fails a digit on a selection that lands beside it or takes a neighbour too; passes one that replaces exactly it", () => {
    const sel = tree(SUM, 0, 4, { box: 0, from: 3, to: 4 });
    expect(replaceProblem(sel, tree([{ path: "", toks: ["1", "2", "+", "3", "7"] }], 0, 5), "7")).toMatch(/not \[1 2 \+ 7\]/);
    expect(replaceProblem(sel, tree([{ path: "", toks: ["1", "2", "7"] }], 0, 3), "7")).toMatch(/not \[1 2 \+ 7\]/);
    expect(replaceProblem(sel, tree([{ path: "", toks: ["1", "2", "+", "7"] }], 0, 4), "7")).toBeUndefined();
    // the fraction selected inside the bracket: its boxes go with it
    const frac = tree(LINE(["2"]), 1, 1, { box: 1, from: 0, to: 1 });
    const after = [LINE(["2"])[0] as Box, { path: "/0.body", toks: ["7"] }, { path: "/1.superscript", toks: ["2"] }];
    expect(replaceProblem(frac, tree(after, 1, 1), "7")).toBeUndefined();
    expect(replaceProblem(frac, tree([after[0] as Box, { path: "/0.body", toks: ["7"] }, { path: "/1.superscript", toks: ["7"] }], 1, 1), "7")).toMatch(/left box 2/);
  });
});

describe("t1: a tap puts the caret next to the glyph", () => {
  it("fails a caret on the wrong side, two places off, or a selection", () => {
    expect(tapProblem(6, "l", "5", 6, true)).toMatch(/put the caret at 6, not 5 \(before it\)/);
    expect(tapProblem(6, "r", "5", 4, true)).toMatch(/not 6 \(after it\)/);
    expect(tapProblem(6, "r", "5", 6, false)).toMatch(/selected/);
  });
  it("passes before on the left half, after on the right half", () => {
    expect(tapProblem(6, "l", "5", 5, true)).toBeUndefined();
    expect(tapProblem(6, "r", "5", 6, true)).toBeUndefined();
  });
  it("R974: passes the □ right after the glyph selected on its right half (∂□: the caret after ∂ is the □'s), fails it on the left half", () => {
    // \frac{∂□}{∂□}: a tap on the right half of the denominator's ∂ (offset 5) selects the □ at 6, [5, 6] (lineTouch.ts, R47)
    expect(tapProblem(5, "r", "∂", 6, true, [5, 6])).toBeUndefined();
    expect(tapProblem(5, "l", "∂", 6, true, [5, 6])).toBeUndefined(); // (R1058)
    expect(tapProblem(5, "r", "∂", 6, true)).toMatch(/put the caret at 6, not 5 \(after it\)/);
    // R1058 (R27b: no stop right before ∂): a tap on its left half settles to the next stop, after it, in the numerator ∂7 too
    expect(tapProblem(2, "l", "∂", 2, true)).toBeUndefined();
    expect(tapProblem(5, "l", "∂", 4, true)).toMatch(/put the caret at 4, not 5 \(after it\)/);
    expect(tapProblem(5, "l", "∂", 7, true)).toMatch(/put the caret at 7, not 5 \(after it\)/);
    expect(tapProblem(6, "l", "7", 6, true)).toMatch(/put the caret at 6, not 5 \(before it\)/); // (a digit is no mark)
    // a □ before the glyph on its left half: the □ at k − 1 selected, [k − 2, k − 1]
    expect(tapProblem(4, "l", "=", 3, true, [2, 3])).toBeUndefined();
    expect(tapProblem(4, "r", "=", 3, true, [2, 3])).toMatch(/not 4 \(after it\)/);
  });
});

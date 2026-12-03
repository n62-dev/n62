// SPDX-License-Identifier: GPL-3.0-or-later
// R959: the unit line's checks (test/entrysweep/unitChecks.ts) on hand-made lines as the view's hook reads them (src/units/lineHook.ts),
// one that must fail and one that must pass per check, and the unit pad's presses (gen.ts unitKeysOf, from spec/unit-pad.yaml).
import { describe, expect, it } from "vitest";
import { GATE_LINES, generateLines, pressName, SWEPT_LINES, unitKeysOf } from "../test/entrysweep/gen.ts";
import { unitCaretProblem, unitDeadPress, unitDrained, unitEnterProblem, unitLandProblem, unitStillProblem, unitV1Line, unitWalkProblem, type UnitSnap } from "../test/entrysweep/unitChecks.ts";

/** A one-slot line `1·<num>/<den>` with the caret at `i` of `side`, as the hook reads it. */
function line(num: string[], den: string[] | undefined, side: "num" | "den", i: number, armed: string[] = [], rows = 0): UnitSnap {
  const boxes = [{ slot: "u1", side: "num" as const, toks: num }, ...(den ? [{ slot: "u1", side: "den" as const, toks: den }] : [])];
  const box = side === "num" ? 0 : 1;
  const pos = box === 0 ? i : num.length + 1 + i;
  const last = boxes.reduce((n, b) => n + b.toks.length + 1, 0) - 1;
  const tex = (t: string[]): string => t.map((x) => `\\mathrm{${x}}`).join("\\cdot");
  const value = `1${den ? `\\frac{${tex(num) || "1"}}{${tex(den) || "\\square"}}` : tex(num) || "\\placeholder{}"}${armed.map((a) => `\\class{pas-armed}{${a}}`).join("")}`;
  return { value, pos, last, sel: "[]", selTex: "", rows, caret: { slot: "u1", side, i, box, pos, last, armed, held: armed.length > 0, boxes } };
}

describe("the unit line's checks (R959)", () => {
  it("s1: the caret inside a box of the line", () => {
    expect(unitCaretProblem(line(["m"], undefined, "num", 1))).toBeUndefined();
    const out = line(["m"], undefined, "num", 1);
    out.caret.i = 2;
    expect(unitCaretProblem(out)).toMatch(/outside its box/);
    out.caret.box = -1;
    expect(unitCaretProblem(out)).toMatch(/in no box/);
  });

  it("s2: Enter adds one row at most and changes no slot", () => {
    expect(unitEnterProblem(line(["m"], undefined, "num", 1), line(["m"], undefined, "num", 1, [], 1))).toBeUndefined();
    expect(unitEnterProblem(line(["m"], undefined, "num", 1), line(["m"], undefined, "num", 1, [], 2))).toMatch(/2 rows/);
    expect(unitEnterProblem(line(["m"], undefined, "num", 1), line([], undefined, "num", 0))).toMatch(/changed the slots/);
  });

  it("b1: a ⌫ with a factor before the caret or something armed must change the line; at a box's start it may not", () => {
    expect(unitDeadPress(line(["m", "s"], undefined, "num", 1), line(["m", "s"], undefined, "num", 1))).toMatch(/did nothing with m/);
    expect(unitDeadPress(line(["m"], undefined, "num", 1, ["k"]), line(["m"], undefined, "num", 1, ["k"]))).toMatch(/armed/);
    expect(unitDeadPress(line(["m"], undefined, "num", 1, ["k"]), line(["m"], undefined, "num", 1))).toBeUndefined();
    // J/(kg·K): ⌫ at the denominator's start refuses (R808)
    expect(unitDeadPress(line(["J"], ["kg", "K"], "den", 0), line(["J"], ["kg", "K"], "den", 0))).toBeUndefined();
  });

  it("c3: a unit lands at the caret with what is armed, and the caret after it; a prefix arms and moves nothing", () => {
    expect(unitLandProblem(line(["m", "s"], undefined, "num", 1, ["k"]), line(["m", "kg", "s"], undefined, "num", 2), { unit: "g" })).toBeUndefined();
    expect(unitLandProblem(line(["m", "s"], undefined, "num", 1), line(["m", "s", "g"], undefined, "num", 3), { unit: "g" })).toMatch(/did not land at the caret/);
    expect(unitLandProblem(line(["m"], [], "den", 0), line(["m"], ["s"], "den", 0), { unit: "s" })).toMatch(/not right after it/);
    expect(unitLandProblem(line(["m"], undefined, "num", 1, ["k"]), line(["m"], undefined, "num", 1), { prefix: "k" })).toBeUndefined();
    expect(unitLandProblem(line(["m"], undefined, "num", 1, ["k"]), line(["m"], undefined, "num", 1, ["M"]), { prefix: "M" })).toBeUndefined();
    expect(unitLandProblem(line(["m"], undefined, "num", 1), line(["m"], undefined, "num", 0, ["k"]), { prefix: "k" })).toMatch(/moved the caret/);
  });

  it("c4: Select and Deselect are dead presses in the view", () => {
    expect(unitStillProblem(line(["m"], undefined, "num", 1), line(["m"], undefined, "num", 1), "select")).toBeUndefined();
    expect(unitStillProblem(line(["m"], undefined, "num", 1), line(["m"], undefined, "num", 0), "select")).toMatch(/moved the caret/);
  });

  it("b6u: one ⌫ takes back a key that put something on the line, unless something was armed before it", () => {
    const before = line(["m"], undefined, "num", 1);
    expect(unitWalkProblem(before, line(["m", "s"], undefined, "num", 2), line(["m"], undefined, "num", 1))).toBeUndefined();
    expect(unitWalkProblem(before, line(["m"], [], "den", 0), line(["m"], undefined, "num", 1))).toBeUndefined(); // ÷ then ⌫
    expect(unitWalkProblem(before, line(["m", "s"], undefined, "num", 2), line([], undefined, "num", 0))).toMatch(/not 1/);
    // k then m makes km; ⌫ removes the factor whole (R808): not asked
    expect(unitWalkProblem(line([], undefined, "num", 0, ["k"]), line(["km"], undefined, "num", 1), line([], undefined, "num", 0))).toBeUndefined();
  });

  it("b4: drained is a fresh open's line", () => {
    expect(unitDrained(line([], undefined, "num", 0))).toBe(true);
    expect(unitDrained(line([], [], "den", 0))).toBe(false);
    expect(unitDrained(line([], undefined, "num", 0, ["k"]))).toBe(false);
  });

  it("v1: the line is read when it holds no unit, its empty slots and end slot dropped; else why not", () => {
    expect(unitV1Line(line([], undefined, "num", 0))).toEqual({ latex: "1" });
    const checking = line([], undefined, "num", 0);
    checking.value = "72\\placeholder{}\\to\\placeholder{}";
    checking.caret.boxes.push({ slot: "end", side: "num", toks: [] });
    expect(unitV1Line(checking)).toEqual({ latex: "72" });
    expect(unitV1Line(line(["m"], undefined, "num", 1))).toEqual({ skip: "a unit on the line" });
    expect(unitV1Line(line([], [], "den", 0))).toEqual({ skip: "a ÷ in a slot" });
    expect(unitV1Line(line([], undefined, "num", 0, ["k"]))).toEqual({ skip: "something armed" });
    const constant = line([], undefined, "num", 0);
    constant.value = "2\\const{h}\\placeholder{}";
    expect(unitV1Line(constant)).toEqual({ skip: "a constant on the line" });
  });
});

describe("the unit line's presses (R959)", () => {
  const keys = unitKeysOf();
  const name = (n: string): (typeof keys)[number] | undefined => keys.find((k) => pressName(k) === n);
  it("reads every leg of the unit pad: units, prefixes, ops, user cells, ⌫ and Enter, with the keypad's moves and Paste", () => {
    expect(name("d9")).toMatchObject({ kind: "type", unit: "m" });
    expect(name("shift+d9")).toMatchObject({ kind: "type", unit: "ft" });
    expect(name("alpha+d9")).toMatchObject({ kind: "type", unit: "in" });
    expect(name("d4")).toMatchObject({ kind: "type", prefix: "k" });
    expect(name("div")).toMatchObject({ kind: "template" });
    expect(name("shift+sq")).toMatchObject({ kind: "template" });
    expect(name("sq")).toMatchObject({ kind: "move" });
    expect(name("u3")).toMatchObject({ kind: "type", unit: "s_ton" });
    expect(name("bksp")?.kind).toBe("bksp");
    expect(name("shift+enter")?.kind).toBe("enter");
    expect(["left", "right", "select", "deselect", "shift+select", "shift+deselect"].every((n) => name(n) !== undefined)).toBe(true);
    expect(name("math")).toBeUndefined(); // (Find: a sheet)
    expect(name("shift+u1")).toBeUndefined(); // (an empty leg of a user cell opens Find)
  });
  it("the gate and the night sweep the unit line last, so the other lines' sequences stay as they were", () => {
    expect(GATE_LINES.at(-1)).toBe("unit");
    expect(SWEPT_LINES.at(-1)).toBe("unit");
    const before = generateLines(20261203, 80, ["home", "cas", "function", "solve"]);
    const now = generateLines(20261203, 100, GATE_LINES).filter((q) => q.view !== "unit");
    expect(now).toEqual(before);
    const unit = generateLines(20261203, 100, GATE_LINES).filter((q) => q.view === "unit");
    expect(unit.flatMap((q) => q.presses).some((p) => p.key.startsWith("touch"))).toBe(false);
  });
});

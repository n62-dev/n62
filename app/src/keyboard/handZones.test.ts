// SPDX-License-Identifier: GPL-3.0-or-later
// R781: under Hand = Left the keypad's grid runs right to left (Keypad.svelte), which mirrors every key's column. R781f1 (owner,
// 2026-12-07): a run (spec/keyboard.yaml `runs:`, keys read in order) takes its mirrored cells but keeps its order inside them; the
// round pad's ◀ and ▶ are a run too, so each keeps its side. keyboard.ts handPlace gives a run key's column in the right-to-left grid;
// this holds it to the rule. Expected values from the rule: counted from the left, Left's columns are the run's mirror, in order.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gridPlace, handPlace, keyboard, loadKeyboard, KeyboardSpecError } from "./keyboard.ts";

const css = readFileSync(new URL("./Keypad.svelte", import.meta.url), "utf8");
const key = (id: string) => {
  const k = keyboard.byId.get(id);
  if (!k) throw new Error(`no key ${id}`);
  return k;
};
const place = (id: string) => gridPlace(keyboard, key(id));
/** A grid place counted from the right edge (the right-to-left grid's own count), as 1-based columns counted from the left. */
const fromLeft = (p: { start: number; span: number }) => ({ start: keyboard.units + 2 - p.start - p.span, span: p.span });
/** Where a key stands under Hand = Left, counted from the left: its run's place, else its mirrored column. */
const leftOf = (id: string) => fromLeft(handPlace(keyboard, key(id)) ?? place(id));

describe("R781f1: runs under Hand = Left", () => {
  it("the runs are the digit rows, 0 . ␣, Undo | Redo and the pad's ◀ ▶", () => {
    const runs = new Set([...keyboard.runs.values()].map((r) => r.map((k) => k.id).join(" ")));
    expect([...runs].sort()).toEqual(["d0 dot space", "d1 d2 d3", "d4 d5 d6", "d7 d8 d9", "left right", "undo redo"]);
  });
  it("a run reads left to right in Left too: 7 8 9, 4 5 6, 1 2 3, 0 . ␣, Undo before Redo, ◀ before ▶", () => {
    for (const run of [["d7", "d8", "d9"], ["d4", "d5", "d6"], ["d1", "d2", "d3"], ["d0", "dot", "space"], ["undo", "redo"], ["left", "right"]]) {
      const starts = run.map((id) => leftOf(id).start);
      expect(starts, run.join(" ")).toEqual([...starts].sort((a, b) => a - b));
      // and the run stands in its mirrored cells: the same set of columns as the plain mirror gives it
      expect(run.map((id) => fromLeft(place(id)).start).sort((a, b) => a - b), run.join(" ")).toEqual(starts);
    }
  });
  it("the digit block stays a block: 7, 4, 1 and 0 in one column, between ÷ (left) and ᴇ (right)", () => {
    expect(new Set(["d7", "d4", "d1", "d0"].map((id) => leftOf(id).start)).size).toBe(1);
    expect(leftOf("div").start).toBeLessThan(leftOf("d7").start);
    expect(leftOf("emark").start).toBeGreaterThan(leftOf("d9").start);
  });
  it("◀ takes ▶'s column and ▶ takes ◀'s in the right-to-left grid, so each keeps its side of the centred pad", () => {
    expect(handPlace(keyboard, key("left"))).toEqual(place("right"));
    expect(handPlace(keyboard, key("right"))).toEqual(place("left"));
    const up = place("up");
    expect(keyboard.units + 2 - up.start - up.span).toBe(up.start);
  });
  it("a key in no run has no place of its own (the grid mirrors it), and the CSS reads the place from the key", () => {
    for (const id of ["enter", "bksp", "esc", "help", "select", "deselect", "div", "emark", "fmt", "add", "u1"]) expect(handPlace(keyboard, key(id)), id).toBeUndefined();
    expect(css).toContain(`:global(:root[data-hand="left"]) .key[data-run] { grid-column: var(--hand-col) !important; }`);
    expect(css).not.toMatch(/data-hand="left"\]\) \.key\[data-key=/);
  });
  it("the loader refuses a run that is not side by side in one row, a key in two runs, or an unknown key", () => {
    const base = { schema: 1, columns: 3, keys: ["a", "b", "c"].map((id, col) => ({ id, row: 0, col, cls: "num", label: { primary: id }, primary: { type: id }, source: "assumed" })) };
    expect(loadKeyboard({ ...base, runs: [["a", "b", "c"]] }).runs.get("b")?.map((k) => k.id)).toEqual(["a", "b", "c"]);
    for (const runs of [[["a", "c"]], [["b", "a"]], [["a", "b"], ["b", "c"]], [["a", "x"]], [["a"]]]) expect(() => loadKeyboard({ ...base, runs }), JSON.stringify(runs)).toThrow(KeyboardSpecError);
  });
});

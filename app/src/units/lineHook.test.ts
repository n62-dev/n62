// SPDX-License-Identifier: GPL-3.0-or-later
// R959: the entry sweep's hook on the unit view's line (lineHook.ts): the caret as the view holds it, read on a hand-made line.
import { describe, expect, it } from "vitest";
import type { IndexItem } from "../find/types.ts";
import { unitLineOf } from "./lineHook.ts";
import { slotCatalogue, type PadAction } from "./slot.ts";
import { UnitView, type ViewHost } from "./view.ts";

const unit = (id: string, si: string, dim: string): IndexItem =>
  ({ id: `unit:${id}`, kind: "unit", names: [id], title: id, tier: 0, insert: `\\unit{${id}}{\\mathrm{${id}}}`, si, dim });
const CAT = slotCatalogue([
  unit("m", "1", "m1"), unit("s", "1", "s1"), unit("h", "3600", "s1"),
  { id: "pfx:k", kind: "pfx", names: ["k"], title: "Kilo (10^3)", tier: 0, insert: "\\pfx{k}{\\mathrm{k}}", si: "1000" },
]);
const U = (id: string): PadAction => ({ do: "unit", id });
const written: Record<string, string> = {};
const HOST: ViewHost = {
  write: (id, latex) => void (written[id] = latex),
  evaluate: () => new Promise(() => {}),
  find: () => {},
  format: () => ({ format: "STD", digits: 12 }),
  alternatives: () => Promise.resolve([]),
  remember: () => Promise.resolve(),
  dead: () => {},
  changed: () => {},
};

/** "72 □ in □" with km/h in the first slot (the caret at its end, in the denominator after h). */
function line(): UnitView {
  const view = new UnitView(CAT, "72+3", {}, HOST);
  view.start();
  for (const e of [{ do: "prefix", id: "k" }, U("m"), { do: "per" }, U("h")] as PadAction[]) view.apply(e);
  return view;
}

describe("the unit line's hook (R959)", () => {
  it("reads the caret in a slot with a value: its slot, side and factors before it, at the end and at the start", () => {
    const view = line();
    const hook = unitLineOf(view);
    const end = hook.caret();
    expect(end).toMatchObject({ slot: "u1", side: "den", i: 1, box: 1, armed: [], held: false });
    expect(end.boxes).toEqual([{ slot: "u1", side: "num", toks: ["km"] }, { slot: "u1", side: "den", toks: ["h"] }, { slot: "u2", side: "num", toks: [] }]);
    // caret places: km has 2 (before and after it), h 2, the empty u2 1
    expect([end.pos, end.last]).toEqual([3, 4]);
    view.move(-1); // before h
    view.move(-1); // the numerator's end
    view.move(-1); // before km: the slot's start
    expect(hook.caret()).toMatchObject({ slot: "u1", side: "num", i: 0, box: 0, pos: 0 });
    view.move(-1); // at the line's start ◀ is a dead key: the caret stays
    expect(hook.caret().pos).toBe(0);
    view.move(1);
    expect(hook.caret()).toMatchObject({ side: "num", i: 1, pos: 1 });
    // ▶ from the slot's end crosses to the next slot's start
    for (let k = 0; k < 3; k++) view.move(1);
    expect(hook.caret()).toMatchObject({ slot: "u2", side: "num", i: 0, box: 2, pos: 4 });
  });

  it("reads an armed prefix as held, and the line without the caret mark or the highlight", () => {
    const view = line();
    const hook = unitLineOf(view);
    view.apply({ do: "prefix", id: "k" });
    expect(hook.caret()).toMatchObject({ i: 1, armed: ["k"], held: true });
    const tex = hook.line();
    expect(written["u1"]).toContain("pas-caret"); // (the field shows the caret)
    expect(tex).not.toMatch(/pas-caret|htmlStyle/);
    expect(tex).toContain("pas-armed");
    expect(tex).toMatch(/^72\\frac\{.*km|^72.*\\mathrm\{k\}\\mathrm\{m\}/);
    expect(tex.endsWith("+3\\placeholder{}")).toBe(true);
  });

  it("reset empties every slot, so the view keeps nothing for its line", () => {
    const view = line();
    unitLineOf(view).reset();
    view.keep();
    expect(unitLineOf(view).caret()).toMatchObject({ slot: "u1", i: 0, pos: 0, last: 1, held: false });
    expect(unitLineOf(view).line()).toBe("72\\placeholder{}+3\\placeholder{}");
    const again = new UnitView(CAT, "72+3", {}, HOST);
    expect(unitLineOf(again).caret().boxes.every((b) => b.toks.length === 0)).toBe(true);
  });
});

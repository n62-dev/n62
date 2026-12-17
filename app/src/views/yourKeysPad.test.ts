// SPDX-License-Identifier: GPL-3.0-or-later
// R1042: Settings › Your keys has a Keys | Unit pad switch; Unit pad shows the six user cells with the picked cell's legs under them.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { Session } from "../state/session.svelte.ts";
import type { UnitPad } from "../units/pad.ts";
import { unitCells } from "../units/userCells.svelte.ts";
import { settingsSections } from "./modeSheet.ts";
import { Sheet } from "./sheet.svelte.ts";
import { sheetChunk } from "./sheetView.svelte.ts";

const chosen: string[] = [];
let session: Session;
beforeEach(() => {
  chosen.length = 0;
  session = new Session(new FakeCalc(), fakeKv());
});
afterEach(() => {
  unitCells.reset();
  sheetChunk.pad = null;
});

const withKeys = () => {
  const userKeys = new UserKeys(fakeKv());
  const s = new Sheet("settings", "Settings", () => settingsSections(session, { userKeys, chooseFor: (id, layer) => void chosen.push(`${id}:${layer}`) }), { remember: false });
  s.pickNumber(5);
  return s;
};
const at = (s: Sheet, id: string): number => s.level.items.findIndex((x) => x.id === id);
const byId = (s: Sheet, id: string) => s.level.items[at(s, id)];
const ids = (s: Sheet) => s.level.items.map((x) => x.id);
const toPad = (s: Sheet) => s.pickOption(at(s, "view"), "pad");
const PAD = ["pad:u1", "pad:u2", "pad:u3", "pad:u4", "pad:u5", "pad:u6"];

describe("Settings › Your keys, Keys | Unit pad (R1042)", () => {
  it("opens on Keys with the switch as its first row, above the grid", () => {
    const s = withKeys();
    const row = s.level.items[0];
    expect([row?.id, row?.top, row?.options?.map((o) => o.label), row?.options?.find((o) => o.selected)?.id]).toEqual(["view", true, ["Keys", "Unit pad"], "keys"]);
    expect(s.level.current?.id).toBe("u1:primary");
    expect(ids(s)).not.toContain("unitcells");
  });

  it("opens on Unit pad while the pad is up, and on Keys again without it", () => {
    sheetChunk.pad = {} as UnitPad;
    const s = withKeys();
    expect(ids(s).filter((x) => x.startsWith("pad:"))).toEqual(PAD);
    s.back();
    sheetChunk.pad = null;
    s.pickNumber(5);
    expect(ids(s).filter((x) => x.startsWith("pad:"))).toEqual([]);
  });

  it("the switch is kept open: a button, ◀ ▶ and a tap on the row flip it, and the rows follow", async () => {
    const s = withKeys();
    expect(toPad(s)).toEqual({ kind: "stay" });
    await s.level.loading();
    expect(ids(s)).toEqual(["view", ...PAD, "u1:primary", "u1:shift", "u1:alpha", "resetcells", "units"]);
    s.right();
    expect(ids(s)).toContain("key:u1");
    s.activate(0);
    expect(ids(s)).toContain("pad:u1");
  });

  it("a cell draws its legs as a key draws its slots and is named for a screen reader; an empty tap leg is a +", () => {
    const s = withKeys();
    toPad(s);
    expect(PAD.map((id) => byId(s, id)?.label)).toEqual(["dB", "H", "ton", "cal", "d", "P"]);
    expect(byId(s, "pad:u3")?.keyCell?.shift).toBe("l ton");
    expect(byId(s, "pad:u6")?.keyCell?.shift).toBe("St");
    expect(byId(s, "pad:u4")?.keyCell).toMatchObject({ set: true, shift: "eV", alpha: "", spoken: "U4, cal, Shift eV" });
    unitCells.set("u4", "tap", null);
    expect(byId(s, "pad:u4")?.label).toBe("+");
    unitCells.set("u4", "up", null);
    expect(byId(s, "pad:u4")?.keyCell).toMatchObject({ set: false, spoken: "U4, empty" });
  });

  it("a digit or a tap picks a cell and its three legs are the rows; each opens the leg's level", () => {
    const s = withKeys();
    toPad(s);
    s.pickNumber(4);
    expect(byId(s, "pad:u4")?.keyCell?.picked).toBe(true);
    expect(s.level.current?.id).toBe("u4:primary");
    expect(["u4:primary", "u4:shift", "u4:alpha"].map((id) => [byId(s, id)?.label, byId(s, id)?.value])).toEqual([["Tap", "cal"], ["Flick up", "eV"], ["Flick down", "Empty"]]);
    s.activate(at(s, "u4:alpha"));
    expect(ids(s)).toEqual(["find", "default", "empty"]);
    expect(s.activate(at(s, "find"))).toEqual({ kind: "stay" }); // Find opens over the sheet, which stays under it as its parent
    expect(chosen).toEqual(["cell:u4:alpha"]);
  });

  it("the real key picks the pad cell on Unit pad and the free key on Keys", () => {
    const s = withKeys();
    toPad(s);
    expect(s.goKey("u3", "shift")).toBe(true);
    expect(byId(s, "pad:u3")?.keyCell?.picked).toBe(true);
    expect(s.level.current?.id).toBe("u3:shift");
    s.pickOption(at(s, "view"), "keys");
    expect(s.goKey("u5", "primary")).toBe(true);
    expect(byId(s, "key:u5")?.keyCell?.picked).toBe(true);
    expect(s.level.current?.id).toBe("u5:primary");
  });

  it("Reset unit pad cells asks once under the grid", () => {
    const s = withKeys();
    toPad(s);
    unitCells.set("u1", "tap", null);
    s.activate(at(s, "resetcells"));
    expect(unitCells.isSet("u1", "tap")).toBe(true);
    s.activate(at(s, "resetcells"));
    expect(unitCells.isSet("u1", "tap")).toBe(false);
  });
});

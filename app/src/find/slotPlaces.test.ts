// SPDX-License-Identifier: GPL-3.0-or-later
// R847: the Places of Find for a slot, and a sheet that goes back to the one it was opened from.
import { describe, expect, it } from "vitest";
import { Sheet } from "../views/sheet.svelte.ts";
import { UserKeys } from "../keyboard/userKeys.svelte.ts";
import { fakeKv } from "../state/fakeKv.ts";
import { placeHits, placeRows } from "./slotPlaces.ts";

describe("Places for a slot (R847)", () => {
  it("six rows, the same specials and labels as Your keys had; a run sets the slot", () => {
    const u = new UserKeys(fakeKv());
    const rows = placeRows(u, "u3", "primary");
    expect(rows.map((r) => r.label)).toEqual(["Home", "CAS", "Apps", "Menu", "Mode", "Settings"]);
    rows[4]?.run?.();
    expect(u.placeOf("u3", "primary")).toBe("mode");
    expect(u.labelOf("u3", "primary")).toBe("Mode");
  });
  it("letters match a name's start; nothing for an empty query", () => {
    const rows = placeRows(new UserKeys(fakeKv()), "u1", "shift");
    expect(placeHits(rows, "mod").map((r) => r.id)).toEqual(["place:mode"]);
    expect(placeHits(rows, "s").map((r) => r.id)).toEqual(["place:settings"]);
    expect(placeHits(rows, "")).toEqual([]);
    expect(placeHits(rows, "zz")).toEqual([]);
  });
});

describe("a sheet with a parent (R847)", () => {
  it("draws ‹ at its root, goes back to the parent on back()", () => {
    let went = 0;
    const s = new Sheet("find", "U1 ⇧", () => []);
    s.toParent = () => void went++;
    expect(s.depth).toBe(2);
    expect(s.back()).toBe(true);
    expect(went).toBe(1);
    expect(new Sheet("find", "Find", () => []).depth).toBe(1);
  });
});

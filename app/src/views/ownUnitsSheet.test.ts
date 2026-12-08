// SPDX-License-Identifier: GPL-3.0-or-later
// R878f1: the rows of Settings › Your keys › Your units that open the unit form (New, and each of your units) end in › (`opens`).
import { describe, expect, it, vi } from "vitest";
import { ownUnits } from "../units/ownUnits.ts";
import { ownUnitsRows } from "./ownUnitsSheet.svelte.ts";

describe("ownUnitsRows", () => {
  it("New and each unit's row open the form: opens true, labels as before", () => {
    vi.spyOn(ownUnits, "list").mockReturnValue([
      { name: "myfurlong", factor: "201.168", of: { tokens: [{ unit: "m" }] } },
      { name: "mypace", factor: "0.75", of: { tokens: [{ unit: "m" }] } },
    ] as never);
    const rows = ownUnitsRows({} as never, () => "point");
    expect(rows.map((r) => r.id)).toEqual(["new", "u:myfurlong", "u:mypace"]);
    expect(rows.map((r) => r.opens)).toEqual([true, true, true]);
    expect(rows[0]?.label).toBe("New unit");
    expect(rows[1]?.label).toBe("myfurlong");
  });
  it("no row but those two kinds opens (the list has no others)", () => {
    vi.spyOn(ownUnits, "list").mockReturnValue([]);
    const rows = ownUnitsRows({} as never, () => "point");
    expect(rows.map((r) => r.id)).toEqual(["new"]);
  });
});

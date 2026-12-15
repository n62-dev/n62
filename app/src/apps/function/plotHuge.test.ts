// SPDX-License-Identifier: GPL-3.0-or-later
// R948: JS doubles swallow x next to a literal ≥ 2^53 (cos(x+2ᴇ22) drew a flat line), so such a slot gets no curve and a
// ⚠ note; the engine still answers Num, Trace and Home. Controls draw as before.
import { describe, expect, it, vi } from "vitest";
import type { AppHost } from "../types.ts";
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";
import { compileDefinition } from "./compile.ts";

describe("R948: a huge literal that absorbs x draws no curve", () => {
  for (const angle of ["rad", "deg"] as const) {
    it(`cos(x+2ᴇ22) in ${angle}: no fn, flagged, the Giac text is still there`, () => {
      const c = compileDefinition("\\cos(x+2ᴇ22)", angle);
      expect(c.fn).toBeUndefined();
      expect(c.huge).toBe(true);
      expect(c.giac).not.toBe("");
    });
  }
  it.each(["x+12345678901234567890", "x-2ᴇ22", "2ᴇ22+x", "\\sin(2ᴇ22x)", "\\tan(x\\cdot3ᴇ20)"])("%s is flagged", (l) => {
    const c = compileDefinition(l);
    expect(c.fn).toBeUndefined();
    expect(c.huge).toBe(true);
  });
  it.each(["\\sin(x)", "x^2", "\\frac{1}{x}", "\\cos(x+1ᴇ10)", "x+9007199254740991", "2ᴇ22", "\\cos(2ᴇ22)", "\\sqrt{x}+2ᴇ22\\cdot0"])("%s draws as today", (l) => {
    const c = compileDefinition(l);
    expect(c.fn).toBeTypeOf("function");
    expect(c.huge).toBeUndefined();
  });
  it("the app gives the ⚠ line for the slot, and none for a control", () => {
    const h = { calc: {}, kv: { get: async () => undefined, set: async () => undefined }, settings: { digits: 12, angle: "rad", format: "std", decimalMark: "point", groupSep: "thin" }, userNames: [], setEntry: () => undefined, notice: () => undefined };
    const app = new FunctionApp(h as unknown as AppHost);
    app.define(0, "\\cos(x+1ᴇ10)");
    expect(app.notes).toEqual([]);
    app.define(0, "\\cos(x+2ᴇ22)");
    expect(app.notes).toHaveLength(1);
    expect(app.notes[0]).toContain("⚠ ");
    expect(app.notes[0]).toContain("x is lost next to a number this large");
  });
});

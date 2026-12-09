// SPDX-License-Identifier: GPL-3.0-or-later
// R370: the Function app hands each slot's compiled text to its host (apps/shellOpen.ts slot → apps/slotDefs.ts setSlot), so
// the engine defines F1(x):=… for Home and CAS; Clear and a text that does not compile purge it (""). Symb's Enter of a
// slot that compiles counts `event:slot-define` (the removal test); an empty Enter, a refused text and Undo count none.
import { describe, expect, it, vi } from "vitest";
import type { AppHost } from "../types.ts";
vi.mock("../../theme.svelte.ts", () => ({ brightness: () => "dark" }));
import { FunctionApp } from "./app.svelte.ts";

const make = (): { app: FunctionApp; slots: [string, string][]; counts: string[] } => {
  const slots: [string, string][] = [];
  const counts: string[] = [];
  const settings = { digits: 12, angle: "rad", format: "std", decimalMark: "point", groupSep: "thin" };
  const h = {
    calc: { ready: async () => undefined, engine: {} },
    kv: { get: async () => undefined, set: async () => undefined },
    get settings() {
      return settings;
    },
    userNames: [],
    setEntry: () => undefined,
    copy: () => undefined,
    notice: () => undefined,
    count: (e: string) => void counts.push(e),
    slot: async (name: string, giac: string) => void slots.push([name, giac]),
  };
  return { app: new FunctionApp(h as unknown as AppHost), slots, counts };
};

describe("R370: a slot that compiles is defined in the engine by name", () => {
  it("F1 = x²+1 by Symb's Enter: F1(x):=x^2+1 handed over, counted once; edited to x³: again, counted again", () => {
    const { app, slots, counts } = make();
    app.enter("symb", "x^{2}+1");
    expect(slots).toEqual([["F1", "x^2+1"]]);
    expect(counts).toEqual(["slot-define"]);
    app.enter("symb", "x^{3}");
    expect(slots.at(-1)).toEqual(["F1", "x^3"]);
    expect(counts).toEqual(["slot-define", "slot-define"]);
  });
  it("F0, the tenth slot, by its own name", () => {
    const { app, slots } = make();
    app.select(9);
    app.enter("symb", "2x");
    expect(slots).toEqual([["F0", "2*x"]]);
  });
  it("Clear purges it (\"\"); Undo defines it again, with no count; an empty Enter changes nothing", () => {
    const { app, slots, counts } = make();
    app.enter("symb", "x^{2}+1");
    app.clearSlot();
    expect(slots.at(-1)).toEqual(["F1", ""]);
    expect(app.undo("symb")).toBe(true);
    expect(slots.at(-1)).toEqual(["F1", "x^2+1"]);
    const n = slots.length;
    app.enter("symb", "");
    expect(slots).toHaveLength(n);
    expect(counts).toEqual(["slot-define"]);
  });
  it("a text that is no function of x (an equation) purges the slot's function, uncounted", () => {
    const { app, slots, counts } = make();
    app.enter("symb", "x^{2}+1");
    app.enter("symb", "y=x");
    expect(slots.at(-1)).toEqual(["F1", ""]);
    expect(counts).toEqual(["slot-define"]);
  });
});

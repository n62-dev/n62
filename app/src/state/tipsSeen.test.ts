// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KvRead } from "./storage.ts";

const writes: [string, unknown][] = [];
vi.mock("./storage.ts", () => ({ kvGet: async () => ({ kind: "none" }), kvSet: async (k: string, v: unknown) => void writes.push([k, v]) }));
type Mod = typeof import("./tipsSeen.ts");
/** A fresh module (its record is read once per load). */
const fresh = async (stored: KvRead<unknown>): Promise<Mod> => {
  vi.resetModules();
  const m = await import("./tipsSeen.ts");
  await m.loadTipsSeen(async () => stored);
  return m;
};
const moments = ["rows", "fold", "line", "marks", "units"] as const;

describe("the tips seen, card by card (R706)", () => {
  beforeEach(() => void (writes.length = 0));
  it("a fresh profile: the first start's two and every moment are due", async () => {
    const m = await fresh({ kind: "none" });
    expect([...m.FIRST, ...moments].every(m.tipDue)).toBe(true);
  });
  it("a list: only the cards it lacks; `true`, or a store that cannot be read: none", async () => {
    const m = await fresh({ kind: "value", value: ["place", "menu", "rows"] });
    expect(m.tipDue("place")).toBe(false);
    expect(m.tipDue("rows")).toBe(false);
    expect(m.tipDue("marks")).toBe(true);
    expect((await fresh({ kind: "value", value: true })).tipDue("rows")).toBe(false);
    expect((await fresh({ kind: "failed" })).tipDue("rows")).toBe(false);
  });
  it("stores each card as it shows; the seventh turns the list into `true`", async () => {
    const m = await fresh({ kind: "none" });
    m.markTipsSeen(m.FIRST);
    m.markTipsSeen(["rows"]);
    expect(writes).toEqual([["tipsSeen", ["place", "menu"]], ["tipsSeen", ["place", "menu", "rows"]]]);
    m.markTipsSeen(["fold", "line", "marks"]);
    m.markTipsSeen(["units"]);
    expect(writes.at(-1)).toEqual(["tipsSeen", true]);
    expect(moments.some(m.tipDue)).toBe(false);
  });
  it("with none named (Settings' seven): `true`, and nothing is due after", async () => {
    const m = await fresh({ kind: "value", value: ["place", "menu"] });
    m.markTipsSeen();
    m.markTipsSeen(["rows"]);
    expect(writes).toEqual([["tipsSeen", true], ["tipsSeen", true]]);
    expect(m.tipDue("fold")).toBe(false);
  });
});

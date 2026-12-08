// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from "vitest";

const writes: [string, unknown][] = [];
vi.mock("./storage.ts", () => ({ kvGet: async () => ({ kind: "none" }), kvSet: async (k: string, v: unknown) => void writes.push([k, v]) }));
const { markTipsSeen, tipDue, tipsDue, TIPS_SEEN } = await import("./tips.ts");

describe("the tips' record (R15c4, R706)", () => {
  it("a fresh profile: the first start's cards are due, then every moment's", async () => {
    expect(await tipsDue("", async () => ({ kind: "none" }))).toBe("first");
    expect(["rows", "fold", "line", "marks", "units"].every((id) => tipDue(id as "rows"))).toBe(true);
  });
  it("`true` (the record before R706, or Settings' seven): nothing is due", async () => {
    expect(await tipsDue("", async () => ({ kind: "value", value: true }))).toBe(false);
    expect(tipDue("rows")).toBe(false);
  });
  it("a list: the first start's cards when it lacks them, else the moments it lacks", async () => {
    expect(await tipsDue("", async () => ({ kind: "value", value: ["rows"] }))).toBe("first"); // (a start that skipped them, R266)
    expect(await tipsDue("", async () => ({ kind: "value", value: ["place", "menu", "rows"] }))).toBe("moments");
    expect(tipDue("rows")).toBe(false);
    expect(tipDue("marks")).toBe(true);
    expect(await tipsDue("", async () => ({ kind: "value", value: ["place", "menu", "rows", "fold", "line", "marks", "units"] }))).toBe(false);
  });
  it("is not due when the store could not be read: the record may be in it", async () => {
    expect(await tipsDue("", async () => ({ kind: "failed" }))).toBe(false);
  });
  it("reads its own key", async () => {
    const keys: string[] = [];
    await tipsDue("", async (k) => (keys.push(k), { kind: "none" }));
    expect(keys).toEqual([TIPS_SEEN]);
  });
  it("?tips=off hides them without reading the store", async () => {
    expect(await tipsDue("?engine=fake&tips=off", async () => ({ kind: "none" }))).toBe(false);
    expect(await tipsDue("?tips=on", async () => ({ kind: "none" }))).toBe("first");
    expect(await tipsDue("?tips=off", async () => { throw new Error("read"); })).toBe(false);
  });
  it("marks cards seen one by one in a list; with none named, all seven as `true`", async () => {
    await tipsDue("", async () => ({ kind: "none" }));
    writes.length = 0;
    markTipsSeen(["place", "menu"]);
    markTipsSeen(["rows"]);
    expect(writes).toEqual([[TIPS_SEEN, ["place", "menu"]], [TIPS_SEEN, ["place", "menu", "rows"]]]);
    expect(tipDue("rows")).toBe(false);
    expect(tipDue("fold")).toBe(true);
    markTipsSeen();
    markTipsSeen(["fold"]);
    expect(writes.slice(2)).toEqual([[TIPS_SEEN, true], [TIPS_SEEN, true]]);
    expect(tipDue("fold")).toBe(false);
  });
});

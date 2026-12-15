// SPDX-License-Identifier: GPL-3.0-or-later
// R882: the one-time hints' seen list (state/hints.ts): read once, off with ?tips=off unless hints=on, nothing due before the
// read or after a failed one, marks before the read kept, one unasked hint per launch, Settings' clear.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KvRead } from "./storage.ts";

const writes: [string, unknown][] = [];
vi.mock("./storage.ts", () => ({ kvGet: async () => ({ kind: "none" }), kvSet: async (k: string, v: unknown) => void writes.push([k, v]) }));

type Hints = typeof import("./hints.ts");
let h: Hints;
beforeEach(async () => {
  writes.length = 0;
  vi.resetModules();
  h = await import("./hints.ts");
});
const read = (r: KvRead<unknown>) => async (): Promise<KvRead<unknown>> => r;

describe("the hints' seen list (R882)", () => {
  it("nothing is due before the list is read; then an unseen hint is", async () => {
    expect(h.hintDue("fold.swipe", true)).toBe(false);
    await h.loadHints("", read({ kind: "none" }));
    expect(h.hintDue("fold.swipe", true)).toBe(true);
  });
  it("a stored id is seen; a failed read shows none (the list may be there)", async () => {
    await h.loadHints("", read({ kind: "value", value: ["fold.swipe"] }));
    expect(h.hintDue("fold.swipe", true)).toBe(false);
    expect(h.hintDue("other", true)).toBe(true);
    vi.resetModules();
    h = await import("./hints.ts");
    await h.loadHints("", read({ kind: "failed" }));
    expect(h.hintDue("other", true)).toBe(false);
  });
  it("?tips=off turns hints off without a read; hints=on turns them back on", async () => {
    expect(h.hintsOff("?engine=fake&tips=off")).toBe(true);
    expect(h.hintsOff("?engine=fake&tips=off&hints=on")).toBe(false);
    expect(h.hintsOff("?tips=on")).toBe(false);
    await h.loadHints("?tips=off", async () => { throw new Error("read"); });
    expect(h.hintDue("fold.swipe", true)).toBe(false);
  });
  it("a mark writes the list once; a mark before the read is kept and written at the read", async () => {
    h.markHintSeen("fold.swipe");
    expect(writes).toEqual([]);
    await h.loadHints("", read({ kind: "value", value: ["a"] }));
    expect(h.hintDue("fold.swipe", true)).toBe(false);
    expect(writes).toEqual([[h.HINTS_SEEN, ["a", "fold.swipe"]]]);
    h.markHintSeen("fold.swipe");
    expect(writes.length).toBe(1);
  });
  it("one unasked hint per launch; asked ones are not limited", async () => {
    await h.loadHints("", read({ kind: "none" }));
    expect(h.hintDue("x", false)).toBe(true);
    h.markHintSeen("x", false);
    expect(h.hintDue("y", false)).toBe(false);
    expect(h.hintDue("y", true)).toBe(true);
  });
  it("clearHints makes every hint due again and stores an empty list", async () => {
    await h.loadHints("", read({ kind: "value", value: ["fold.swipe"] }));
    h.clearHints();
    expect(h.hintDue("fold.swipe", true)).toBe(true);
    expect(writes.at(-1)).toEqual([h.HINTS_SEEN, []]);
  });
});

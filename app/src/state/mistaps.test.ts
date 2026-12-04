// SPDX-License-Identifier: GPL-3.0-or-later
// A241: the three mis-tap counters (undone, unused, next to) beside the press counts (R127). The rules are the package's:
// (a) a key followed within 1.5 s by ⌫, Undo or Esc that leaves the line as it was before the key; (b) a sheet opened and closed
// within 1 s with no pick; (c) a dead press within 1 s after a tap on the key's neighbour; (d) what is not counted.
import { describe, expect, it } from "vitest";
import { countsText } from "./countsFile.ts";
import { MistapTracker, mistapRows, MISTAP_KINDS } from "./mistaps.ts";
import { TapCounter, TAPS_KEY } from "./taps.svelte.ts";
import { fakeKv } from "./fakeKv.ts";
import { VALIDATORS } from "./backup.ts";

const id = (n: string): string => n.split(":")[0] ?? n;
/** d7 d8 d9 are neighbours in a row; d7 and d1 are not. */
const near = (a: string, b: string): boolean => ({ "d7 d8": 1, "d8 d9": 1, "d7 d9": 0 })[[id(a), id(b)].sort().join(" ")] === 1;
function rig() {
  const got: string[] = [];
  const t = new MistapTracker((n) => got.push(n), near);
  /** A press at `at` ms that left the line `line` (dead: it did nothing). */
  const key = (name: string, at: number, line: string, dead = false): void => (t.press(name, at), t.settle(line, dead));
  return { t, got, key };
}

describe("(a) an undone key", () => {
  it("counts a key undone by ⌫ within 1.5 s when the line is as it was before the key", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "");
    key("d8:primary", 100, "8"); // (the line was "" before; d7 here is not what we test)
    key("bksp:primary", 900, "");
    expect(got).toEqual(["undone:d8:primary"]);
  });
  it("counts the undoers Undo and Esc, and a hardware ⌫, as well", () => {
    for (const u of ["undo:primary", "esc:primary", "bksp:hw", "esc:hw", "undo:hw"]) {
      const { got, key } = rig();
      key("d5:primary", 0, "1");
      key("d7:primary", 200, "17");
      key(u, 400, "1");
      expect(got, u).toEqual(["undone:d7:primary"]);
    }
  });
  it("counts each key of a run of keys that ⌫ ⌫ takes back", () => {
    const { got, key } = rig();
    key("d1:primary", 0, "1");
    key("d2:primary", 300, "12");
    key("bksp:primary", 600, "1");
    key("bksp:primary", 800, "");
    expect(got).toEqual(["undone:d2:primary", "undone:d1:primary"]);
  });
  it("counts under the layer the key was pressed in", () => {
    const { got, key } = rig();
    key("sin:shift", 0, "\\sin^{-1}");
    key("bksp:primary", 500, "");
    expect(got).toEqual(["undone:sin:shift"]);
  });
});

describe("(d) what is not counted", () => {
  it("⌫ after a key typed 3 s before", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("bksp:primary", 3000, "");
    expect(got).toEqual([]);
  });
  it("⌫ that removes more or less than the key typed", () => {
    const { got, key } = rig();
    key("d1:primary", 0, "1");
    key("d2:primary", 100, "12");
    key("bksp:primary", 300, "1"); // takes d2 back: counted
    key("bksp:primary", 500, ""); // takes d1 back: counted
    key("bksp:primary", 700, ""); // nothing left: no key to undo
    expect(got).toEqual(["undone:d2:primary", "undone:d1:primary"]);
    const r = rig();
    r.key("frac:primary", 0, "\\frac{\\placeholder{}}{\\placeholder{}}");
    r.key("bksp:primary", 300, "\\frac{\\placeholder{}}{}"); // moved or cut a part: not exactly what it typed
    expect(r.got).toEqual([]);
  });
  it("a key that changed nothing is not an undone key", () => {
    const { got, key } = rig();
    key("left:primary", 0, "12");
    key("bksp:primary", 300, "1");
    expect(got).toEqual([]);
  });
  it("one key is undone once", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("bksp:primary", 200, "");
    key("d7:primary", 300, "7");
    key("bksp:primary", 400, "");
    expect(got).toEqual(["undone:d7:primary", "undone:d7:primary"]);
    const r = rig();
    r.key("d7:primary", 0, "7");
    r.key("bksp:primary", 200, "");
    r.key("esc:primary", 400, ""); // a second undoer finds the key already taken back
    expect(r.got).toEqual(["undone:d7:primary"]);
  });
});

describe("(d) an undoer that changed nothing", () => {
  it("is not counted: d7, Enter, Esc on the empty line takes nothing back", () => {
    for (const u of ["esc:primary", "bksp:primary"]) {
      const { got, key } = rig();
      key("d7:primary", 0, "7");
      key("enter:primary", 200, "");
      key(u, 400, "");
      expect(got, u).toEqual([]);
    }
  });
  it("is not counted: d7, Clear, Esc on the empty line", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("clear:primary", 200, "");
    key("esc:primary", 400, "");
    expect(got).toEqual([]);
  });
});

describe("(b) an unused sheet", () => {
  it("counts a sheet opened and closed within 1 s without a pick, under the press that opened it", () => {
    const { t, got, key } = rig();
    key("mode:primary", 0, "");
    t.sheetOpen(20);
    t.press("esc:primary", 600);
    t.sheetClose(false, 610);
    expect(got).toEqual(["unused:mode:primary"]);
  });
  it("counts a tap outside (no press at all) and the × (one press)", () => {
    const a = rig();
    a.key("help:primary", 0, "");
    a.t.sheetOpen(10);
    a.t.sheetClose(false, 400);
    expect(a.got).toEqual(["unused:help:primary"]);
    const b = rig();
    b.t.press("screen:button", 0);
    b.t.sheetOpen(5);
    b.t.press("screen:button", 500);
    b.t.sheetClose(false, 505);
    expect(b.got).toEqual(["unused:screen:button"]);
  });
  it("does not count a sheet closed after a pick, a sheet closed after 1 s, or one that took keys", () => {
    const { t, got, key } = rig();
    key("math:primary", 0, "");
    t.sheetOpen(10);
    t.sheetClose(true, 300);
    t.sheetOpen(2000);
    t.sheetClose(false, 3500);
    t.sheetOpen(4000);
    t.press("down:primary", 4100);
    t.press("down:primary", 4200);
    t.press("esc:primary", 4300);
    t.sheetClose(false, 4310);
    expect(got).toEqual([]);
  });
});

describe("(b) a sheet with no recent opener", () => {
  it("is not counted: no 'other' or empty opener, so no made-up rate in the list", () => {
    const { t, got, key } = rig();
    key("d7:primary", 0, "7");
    t.sheetOpen(5000); // more than 3 s after the last press (a slow solve that ends in a sheet)
    t.sheetClose(false, 5400);
    t.press("", 6000); // Taps.press(undefined) names "" (a press with no name)
    t.sheetOpen(6010);
    t.sheetClose(false, 6300);
    expect(got).toEqual([]);
    expect(mistapRows({ "d7:primary": 1 }, "unused")).toEqual([]);
  });
});

describe("(c) a neighbour", () => {
  it("counts a dead press within 1 s after a tap on its neighbour, under the pair", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("d8:primary", 700, "7", true);
    expect(got).toEqual(["next:d7:primary+d8:primary"]);
  });
  it("does not count a dead press after 1 s, after a key that is no neighbour, or on the same key", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("d8:primary", 1500, "7", true);
    key("d7:primary", 3000, "77");
    key("d9:primary", 3300, "77", true);
    key("d9:primary", 6000, "77", true);
    key("d9:primary", 6300, "77", true);
    expect(got).toEqual([]);
  });
  it("a live press next to a tap is not counted", () => {
    const { got, key } = rig();
    key("d7:primary", 0, "7");
    key("d8:primary", 300, "78");
    expect(got).toEqual([]);
  });
});

describe("(e) the list: the five highest of each kind per 100 presses of that key", () => {
  const keys = {
    "d7:primary": 200, "d8:primary": 50, "d1:primary": 10, "d2:primary": 1000, "d3:primary": 100, "d4:primary": 100, "d5:primary": 100, "mode:primary": 20,
    "undone:d7:primary": 10, "undone:d8:primary": 10, "undone:d1:primary": 1, "undone:d2:primary": 20, "undone:d3:primary": 3, "undone:d4:primary": 2, "undone:d5:primary": 1,
    "unused:mode:primary": 4, "next:d7:primary+d8:primary": 2, "event:x": 9,
  };
  it("lists the five highest undone keys by their share of that key's presses", () => {
    const r = mistapRows(keys, "undone");
    expect(r.map((x) => x.name)).toEqual(["d8:primary", "d1:primary", "d7:primary", "d3:primary", "d2:primary"]); // (20, 10, 5, 3, then 2 per 100: d2 over d4 by its count)
    expect(r.map((x) => x.per100)).toEqual([20, 10, 5, 3, 2]);
  });
  it("names the key and layer, the count and the rate per 100 presses; the unused sheet by its opener; the pair by its first key", () => {
    expect(mistapRows(keys, "undone")[0]).toEqual({ name: "d8:primary", n: 10, per100: 20 });
    expect(mistapRows(keys, "unused")).toEqual([{ name: "mode:primary", n: 4, per100: 20 }]);
    expect(mistapRows(keys, "next")).toEqual([{ name: "d7:primary+d8:primary", n: 2, per100: 1 }]);
    expect(MISTAP_KINDS).toEqual(["undone", "unused", "next"]);
  });
  it("is empty without counts", () => expect(mistapRows({}, "undone")).toEqual([]));
});

describe("the counter (R127's keys, stored and exported) and the backup", () => {
  it("counts the three kinds into `keys` and leaves `presses` alone", async () => {
    const kv = fakeKv();
    const c = new TapCounter(kv, () => new Date("2026-12-04T12:00:00Z"));
    await c.ready;
    c.press("d7:primary", 0);
    c.settle("7", false);
    c.press("bksp:primary", 500);
    c.settle("", false);
    c.press("help:primary", 2000);
    c.sheetOpen(2010);
    c.sheetClose(false, 2300);
    expect(c.counts.presses).toBe(3);
    expect(c.counts.keys["undone:d7:primary"]).toBe(1);
    expect(c.counts.keys["unused:help:primary"]).toBe(1);
    await c.flush();
    expect((kv.data.get(TAPS_KEY) as { keys: Record<string, number> }).keys["undone:d7:primary"]).toBe(1);
  });
  it("is in the counts file (format n62-counts/1, one more kind of key) and the backup's taps part accepts it", () => {
    const keys = { "d7:primary": 3, "undone:d7:primary": 1, "unused:mode:primary": 1, "next:d7:primary+d8:primary": 1 };
    const o = JSON.parse(countsText({ since: "x", presses: 3, keys, shift: 0, alpha: 0, presets: 0 })) as { format: string; keys: Record<string, number> };
    expect(o.format).toBe("n62-counts/1");
    expect(o.keys).toMatchObject(keys);
    expect(VALIDATORS["taps"]?.({ shift: 0, alpha: 0, since: "", presses: 3, keys })).toBe(true);
  });
  it("a stored record without the mis-tap counts loads as before", async () => {
    const c = new TapCounter(fakeKv([[TAPS_KEY, { shift: 1, alpha: 1, since: "2026-11-01", keys: { "d7:primary": 4 } }]]));
    await c.ready;
    expect(mistapRows(c.counts.keys, "undone")).toEqual([]);
  });
});

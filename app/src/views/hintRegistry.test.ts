// SPDX-License-Identifier: GPL-3.0-or-later
// R882: the one-time hints' registry. Every entry has its words in enHints.ts, a gesture the host draws, at most 2 s
// (docs/05 rule 6's exception) and an id of its own. A `stays` entry (R1016's keyboard help) has no time: a key or a click
// ends it.
import { describe, expect, it } from "vitest";
import { GESTURES, HINTS } from "./hintRegistry.ts";
import { enHints } from "../i18n/enHints.ts";

describe("the hint registry (R882)", () => {
  it("holds the fold hint: the line, a swipe down, 1.7 s, the fold after it", () => {
    expect(HINTS.find((h) => h.id === "fold.swipe")).toMatchObject({ target: "line", gesture: "swipe-down", ms: 1700, then: "after" });
  });
  it("holds the keyboard help (R1016): no gesture, no time, it stays", () => {
    expect(HINTS.find((h) => h.id === "keys.help")).toMatchObject({ gesture: "none", ms: 0, then: "stays" });
  });
  it("every entry has its text in enHints.ts, a known gesture and ms ≤ 2000; the ids are unique", () => {
    expect(HINTS.length).toBeGreaterThan(0);
    for (const h of HINTS) {
      expect(Object.keys(enHints), h.id).toContain(h.text);
      if (h.sub !== undefined) expect(Object.keys(enHints), h.id).toContain(h.sub);
      expect(GESTURES, h.id).toContain(h.gesture);
      if (h.then === "stays" || h.id === "units.first") expect(h.ms, h.id).toBe(0); // no time: a press ends it (R1043 for units.first)
      else expect(h.ms, h.id).toBeGreaterThan(0);
      expect(h.ms, h.id).toBeLessThanOrEqual(2000);
      expect(["after", "beside", "stays"], h.id).toContain(h.then);
      expect(h.target, h.id).toMatch(/^[a-z][\w.-]*$/);
    }
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
  });
  it("names exactly the seven gestures the host has a keyframe set for", () => {
    expect([...GESTURES].sort()).toEqual(["drag-x", "flick-up", "hold", "none", "swipe-down", "swipe-left", "swipe-up"]);
  });
});

describe("the first open of Units (R1011)", () => {
  it("rings the line, no gesture, its two lines in the owner's words; no timer, the press that ends it does its job (R1043)", () => {
    expect(HINTS.find((h) => h.id === "units.first")).toMatchObject({ target: "line", gesture: "none", ms: 0, then: "beside" });
    expect(enHints).toMatchObject({
      "units.first": "Units: a calculator that keeps units. Type the formula, then Enter gives each number a unit box.",
      "units.first.sub": "Store ▶ keeps a result; ☰ › Number into Home sends it home.",
    });
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1009 (R760 before): the boxes kept beside the line (units/kept.ts): they stay through edits, go with a cleared line until an
// Undo brings it back, and are dropped by a whole other line. (What a user sees is test/unitway1.spec.ts and unitkeptslots.spec.ts.)
import { beforeEach, describe, expect, it } from "vitest";
import { clearLeft, dropLeft, keptBoxes, leaveLine, lineEdited, putBoxes, takeBoxes } from "./kept.ts";

const slots = { u1: { tokens: [{ unit: "m" }] } };

describe("the boxes of the line the unit view left (R1009)", () => {
  beforeEach(dropLeft);

  it("stay through edits, a delete to empty too; a whole other line drops them", () => {
    leaveLine("9.81", slots);
    lineEdited("9.8", false);
    lineEdited("", false);
    lineEdited("9", false);
    expect(keptBoxes()).toEqual({ latex: "9.81", slots });
    dropLeft();
    expect(keptBoxes()).toBeUndefined();
  });

  it("go with a cleared line; the Undo that brings it back revives them, a Redo of the clear takes them again", () => {
    leaveLine("9.81", slots);
    clearLeft();
    expect(keptBoxes()).toBeUndefined();
    lineEdited("9.81", true);
    expect(keptBoxes()?.slots).toBe(slots);
    lineEdited("", true);
    expect(keptBoxes()).toBeUndefined();
    lineEdited("9.81", true);
    expect(keptBoxes()?.slots).toBe(slots);
  });

  it("after a clear, typing (the same text too) starts empty for good", () => {
    leaveLine("9.81", slots);
    clearLeft();
    lineEdited("9", false);
    lineEdited("9.81", false);
    lineEdited("9.81", true);
    expect(keptBoxes()).toBeUndefined();
  });

  it("are set aside with their line and put back (a place switch)", () => {
    leaveLine("9.81", slots);
    const aside = takeBoxes();
    dropLeft();
    putBoxes(aside);
    expect(keptBoxes()?.slots).toBe(slots);
  });
});

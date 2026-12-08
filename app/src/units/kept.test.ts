// SPDX-License-Identifier: GPL-3.0-or-later
// R760: the record of the line the unit view left (units/kept.ts): an edit, a clear or an Enter drops it, and with it the slots
// the view reads only for that line. (The slots themselves, and the way back as a user sees it, are test/unitkeptslots.spec.ts.)
import { beforeEach, describe, expect, it } from "vitest";
import { dropLeft, isLeft, leaveLine, takeLeft } from "./kept.ts";

describe("the line the unit view left (R760)", () => {
  beforeEach(dropLeft);
  it("is the line while it stands; an edit or clear drops it", () => {
    leaveLine("9.81");
    expect(isLeft("9.81")).toBe(true);
    expect(isLeft("2")).toBe(false);
    dropLeft();
    expect(isLeft("9.81")).toBe(false);
  });
  it("Enter on the line takes the note and the slots; another line's Enter takes the record too", () => {
    leaveLine("9.81");
    expect(takeLeft("2")).toBe(false);
    expect(isLeft("9.81")).toBe(false);
    leaveLine("9.81");
    expect(takeLeft("9.81")).toBe(true);
    expect(isLeft("9.81")).toBe(false);
  });
});

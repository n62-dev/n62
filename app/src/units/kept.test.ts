// SPDX-License-Identifier: GPL-3.0-or-later
// R760: the record of the line the unit view left (units/kept.ts): an edit, a clear or an Enter drops it, and with it the slots
// the view reads only for that line. (The slots themselves, and the way back as a user sees it, are test/unitkeptslots.spec.ts.)
import { beforeEach, describe, expect, it } from "vitest";
import { dropLeft, keptSlots, leaveLine } from "./kept.ts";

const slots = { p0: { tokens: [] } } as unknown as Parameters<typeof leaveLine>[1];

describe("the line the unit view left (R760)", () => {
  beforeEach(dropLeft);
  it("keeps its slots while it stands; another line has none; an edit, clear or Enter drops them", () => {
    leaveLine("9.81", slots);
    expect(keptSlots("9.81")).toBe(slots);
    expect(keptSlots("2")).toBeUndefined();
    dropLeft();
    expect(keptSlots("9.81")).toBeUndefined();
  });
});

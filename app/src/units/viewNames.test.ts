// SPDX-License-Identifier: GPL-3.0-or-later
// R356: the unit view reads a name token through the registry: Eval allocates a new display (the engine's free test) before
// the request goes, ΔT as DeltaT; Giac's own name is refused with its words and never sent (T1: PI would read as π).
import { describe, expect, it } from "vitest";
import { slotCatalogue } from "./slot.ts";
import type { UnitRequest } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";
import { allocate, NameTable, type NamePair } from "../engine/nameRegistry.ts";

const CAT = slotCatalogue([]);
/** The T1 names (sofia, re-check 3): Giac's free test as the probe found it takes them all. */
const T1 = ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "mean"];
const allocator = (d: string, earlier: readonly NamePair[]) =>
  Promise.resolve(allocate(d, { table: new NameTable().with(earlier), stored: [], ours: () => false }, (n) => !T1.includes(n)));
/** A host that records the requests and never answers them. */
function host(): { host: ViewHost; requests: UnitRequest[] } {
  const requests: UnitRequest[] = [];
  return {
    requests,
    host: {
      write: () => {},
      evaluate: (req) => (requests.push(req), new Promise(() => {})),
      find: () => {},
      format: () => ({ format: "STD", digits: 12 }),
      alternatives: () => Promise.resolve([]),
      remember: () => Promise.resolve(),
      dead: () => {},
      changed: () => {},
      namer: { allocate: allocator },
    },
  };
}

describe("R356: Eval allocates the unit view's name tokens", () => {
  it("a new display is allocated before the request goes: ΔT is DeltaT", async () => {
    const h = host();
    void new UnitView(CAT, "2\\operatorname{\\Delta T}", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    expect(h.requests[0]?.formula).toBe("2*DeltaT");
  });

  it("two new displays that spell alike are two names: ΔT − DeltaT is DeltaT-DeltaT_ (fix round 1)", async () => {
    const h = host();
    void new UnitView(CAT, "\\operatorname{\\Delta T}-\\operatorname{DeltaT}", {}, h.host).evaluate();
    await expect.poll(() => h.requests.length).toBe(1);
    expect(h.requests[0]?.formula).toBe("DeltaT-DeltaT_");
  });

  it("T1: Giac's own name is refused with its words, never sent", async () => {
    for (const n of T1) {
      const h = host();
      const view = new UnitView(CAT, `2\\operatorname{${n}}`, {}, h.host);
      await view.evaluate();
      expect(h.requests).toHaveLength(0);
      expect(view.shown).toEqual({ kind: "message", text: `${n} is Giac's own name` });
    }
  });
});

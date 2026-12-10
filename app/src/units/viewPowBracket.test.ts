// SPDX-License-Identifier: GPL-3.0-or-later
// R981 (F525): Home 2³ with m in the unit view's slot and 2 with the slot's own m³ drew the same row, 2 m³ (= 8 m³ and
// = 2 m³). The view's drawn request (the history row's input, UnitView.drawn) now puts the power on the number and its
// slot, (2 m)³; the requests are as before (R28).
import { describe, expect, it } from "vitest";
import type { IndexItem } from "../find/types.ts";
import { slotCatalogue } from "./slot.ts";
import type { UnitRequest } from "./types.ts";
import { UnitView, type ViewHost } from "./view.ts";

const CAT = slotCatalogue([{ id: "unit:m", kind: "unit", names: ["m"], title: "Meter", tier: 0, insert: "\\unit{m}{\\mathrm{m}}", si: "1", dim: "m1" } as IndexItem]);

/** The view opened on `line`, m in its first slot (then the pad's x³ when `power`), Eval: what it draws and sends. */
function row(line: string, power?: 3): { drawn: string; formula: string | undefined } {
  const requests: UnitRequest[] = [];
  const host: ViewHost = {
    write: () => {},
    evaluate: (req) => {
      requests.push(req);
      return new Promise(() => {});
    },
    find: () => {},
    format: () => ({ format: "STD", digits: 12 }),
    alternatives: () => Promise.resolve([]),
    remember: () => Promise.resolve(),
    dead: () => {},
    changed: () => {},
  };
  const view = new UnitView(CAT, line, {}, host);
  view.start();
  view.apply({ do: "unit", id: "m" });
  if (power) view.apply({ do: "power", n: power });
  void view.next();
  return { drawn: view.drawn(), formula: requests[0]?.formula };
}

describe("R981 (F525): a power on a number draws on the number and its slot, so the two routes never draw the same", () => {
  it("2^3 with m in the slot draws (2 m)³ and reads (2 m)³; 2 with the slot's own m³ draws 2 m³ and reads 2 m³", () => {
    const a = row("2^3");
    const b = row("2", 3);
    expect(a.drawn).toBe("\\left(2\\,\\mathrm{m}\\right)^3");
    expect(b.drawn).toBe("2\\,\\mathrm{m}^{3}");
    expect(a.drawn).not.toBe(b.drawn);
    expect(a.formula).toBe("(2*pasu1)^3");
    expect(b.formula).toBe("2*pasu1");
  });
});

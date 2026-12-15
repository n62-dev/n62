// SPDX-License-Identifier: GPL-3.0-or-later
// R356: Enter allocates the line's new name tokens (the engine's free test) before the Giac text is final: ΔT is sent as
// DeltaT and its pair committed to the registry; a display Giac reads as its own stops the Enter with its words (T1), and
// the line stays. CAS draws a pair from the registry (σmax, never sigmamax). The fake engine echoes the text it is sent.
import { afterEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { allocate, currentNames, NameTable, setNames, type Allocation, type NamePair } from "../engine/nameRegistry.ts";
import { tidyGiacLatex } from "../render/tidy.ts";
import { fakeKv } from "./fakeKv.ts";
import { Session } from "./session.svelte.ts";

/** The fake engine with Giac's free test as the probe found it: PI and mean are Giac's. */
class FreeTestCalc extends FakeCalc {
  allocated: string[] = [];
  override allocate(display: string, earlier: readonly NamePair[] = []): Promise<Allocation> {
    this.allocated.push(display);
    return Promise.resolve(allocate(display, { table: (currentNames() as NameTable).with(earlier), stored: [], ours: () => false }, (n) => n !== "PI" && n !== "mean"));
  }
}

afterEach(() => setNames(new NameTable()));

async function enter(latex: string, view: "home" | "cas" = "home") {
  const calc = new FreeTestCalc();
  const s = new Session(calc, fakeKv());
  await calc.ready();
  s.setView(view);
  let refused = false;
  await s.submit(latex, undefined, {}, undefined, () => (refused = true));
  return { s, calc, row: s.items.at(-1)!, refused };
}

describe("R356: Enter reads name tokens through the registry", () => {
  it("ΔT·2 is sent as DeltaT*2, and the pair ΔT DeltaT is committed", async () => {
    const { row, calc } = await enter("\\operatorname{\\Delta T}\\cdot2");
    expect(calc.allocated).toEqual(["ΔT"]);
    expect(row.status).toBe("done");
    expect(row.text).toBe("DeltaT*2");
    await expect.poll(() => currentNames().byDisplay.get("ΔT")).toBe("DeltaT");
  });

  it("two new displays of one line that spell alike: ΔT − DeltaT is sent as DeltaT-DeltaT_, both pairs committed (fix round 1)", async () => {
    const { row, calc } = await enter("\\operatorname{\\Delta T}-\\operatorname{DeltaT}");
    expect(calc.allocated).toEqual(["ΔT", "DeltaT"]);
    expect(row.text).toBe("DeltaT-DeltaT_");
    await expect.poll(() => currentNames().byDisplay.get("DeltaT")).toBe("DeltaT_");
    expect(currentNames().byDisplay.get("ΔT")).toBe("DeltaT");
  });

  it("a known pair needs no allocation", async () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    const { row, calc } = await enter("\\operatorname{\\Delta T}\\cdot2");
    expect(calc.allocated).toEqual([]);
    expect(row.text).toBe("DeltaT*2");
  });

  it("T1: PI and mean are refused with the reason, in Home and CAS; nothing is sent and the line is kept", async () => {
    for (const view of ["home", "cas"] as const)
      for (const n of ["PI", "mean"]) {
        const { row, refused } = await enter(`\\operatorname{${n}}+1`, view);
        expect(row.status).toBe("error");
        expect(row.text).toBe(`${n} is Giac's own name`);
        expect(refused).toBe(true);
      }
  });

  it("CAS draws a pair from the registry: Giac's \\mathrm{sigmamax} is σmax", () => {
    setNames(new NameTable([{ display: "σmax", engine: "sigmamax" }]));
    expect(tidyGiacLatex("\\frac{\\mathrm{sigmamax}^{2}}{3}", "sigmamax^2/3")).toBe("\\frac{\\operatorname{\\sigma max}^{2}}{3}");
    // a name that is no pair's, and a string, as drawn
    expect(tidyGiacLatex("\\mathrm{rate}", "rate")).toBe("\\mathrm{rate}");
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    expect(tidyGiacLatex("\\mathrm{DeltaT}\\cdot 2", "DeltaT*2")).toBe("\\operatorname{\\Delta T}\\cdot 2");
    expect(tidyGiacLatex("\\mathrm{DeltaT}\\cdot 2")).toBe("\\mathrm{DeltaT}\\cdot 2"); // (no printed text: Giac's drawing)
  });
});

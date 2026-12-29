// SPDX-License-Identifier: GPL-3.0-or-later
// G933 (F682): a CAS `ifactor` row shows its factors, Copy gives them, and the row's value used again is the integer.
// The factors by hand: 360 = 2^3*3^2*5.
import { describe, expect, it } from "vitest";
import { copyExactText, copyFull } from "../clipboard/text.ts";
import { EngineHost } from "../engine/host.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import { asksFactors } from "../engine/regrouped.ts";
import { defaultCasSettings } from "../engine/types.ts";
import { ANS_KEY } from "../input/chips.ts";
import { giacOfEntry } from "../input/entry.ts";
import { casItem } from "./resultItem.ts";
import { chipOf } from "./results.ts";

describe("G933: an ifactor call asks for factors", () => {
  it("the whole input is the call", () => {
    for (const s of ["ifactor(360)", "(ifactor(360))", "ifactor([12,360])", " ifactor(2^67-1) "]) expect(asksFactors(s), s).toBe(true);
  });
  it("not arithmetic on it, another command or a name", () => {
    for (const s of ["ifactor(360)*2", "ifactor(360)+1", "ifactor(12)/ifactor(35)", "ifactors(360)", "factor(360)", "a", "a*2"]) expect(asksFactors(s), s).toBe(false);
  });
});

describe.skipIf(!giacAvailable())("G933: the CAS row of ifactor(360)", () => {
  it("Copy gives the factors; Ans is 360", async () => {
    const L = await loadNodeGiac();
    const host = new EngineHost(engineGiac(L), L.bridge);
    const r = host.cas("ifactor(360)", defaultCasSettings).result;
    const row = { latex: "", text: r.text, resultLatex: r.latex, view: "cas", status: "done", ...casItem(r, false) } as const;
    expect([r.text, copyFull(row), copyExactText(row)]).toEqual(["2^3*3^2*5", "2^3*3^2*5", "2^3*3^2*5"]);
    const next = giacOfEntry("\\ans+1", "cas", { chips: { [ANS_KEY]: chipOf(row)! } });
    expect(host.cas(next.giac, defaultCasSettings).result.text).toBe("361");
  });
});

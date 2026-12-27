// SPDX-License-Identifier: GPL-3.0-or-later
// G914 (F599): a CAS line takes an inexact constant or chip by value, so the engine is told of them (`lent`): the row
// and a name stored from it keep them, and a σ that CAS does not carry makes both ⚠ with why.sigmaLost (docs/04 2.4,
// 2.8). Expected marks derived from those sections; G's value is CODATA's 6.67430E-11 = 66743/10^15, σ 0.00015E-11.
// Against the real Giac build (skipped when no build is found; see nodeGiac.ts).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings, precisionFacts } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { markOf } from "./format.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import type { ChipFactsTable } from "./chipFacts.ts";

describe.skipIf(!giacAvailable())("CAS takes an inexact input's facts (G914)", () => {
  let host: EngineHost;
  const G = "(66743/10^15)";
  const lent: ChipFactsTable = { pasc_G: { value: "6.67430E-11", reliableDigits: null, exact: false, unc: "0.00015E-11" } };
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  const cas = (input: string, l?: ChipFactsTable) => host.cas(input, defaultCasSettings, undefined, undefined, l);
  const mark = (input: string) => markOf(precisionFacts(host.home(input, defaultHomeSettings).result), { format: "STD", digits: 12 })?.mark;

  it("a number and a symbol: sigmaLost names the constant, the row is warned", () => {
    for (const input of [G, `${G}*x`]) {
      const r = cas(input, lent).result;
      expect(r.facts.why?.sigmaLost).toEqual(["pasc_G"]);
      expect(r.facts.warn).toBe("unchecked");
    }
  });

  it("approx of it keeps its digits and says σ is lost", () => {
    const r = cas(`approx(${G})`, lent).result;
    expect(r.numeric?.facts.why?.sigmaLost).toEqual(["pasc_G"]);
    expect(r.numeric?.facts.warn).toBe("unchecked");
  });

  it("a name stored from it is ⚠ when read in Home: w×2 and w", () => {
    const out = cas(`w:=${G}`, lent);
    expect(out.defs).toMatchObject([{ set: { name: "w", facts: { exact: false, warn: "unchecked", inexact: true } } }]);
    expect(mark("w*2")).toBe("⚠");
    expect(mark("w")).toBe("⚠");
  });

  it("a chip with few confirmed digits caps the result's, and no σ is claimed lost", () => {
    const r = cas("(12345/10^4)/3", { "pasr_1": { value: "1.2345", reliableDigits: 5, exact: false } }).result;
    expect(r.facts.reliableDigits).toBe(5);
    expect(r.facts.why?.sigmaLost).toBeUndefined();
  });

  it("controls: nothing lent leaves CAS as it was", () => {
    const r = cas("1/3").result;
    expect(r.facts.why).toBeUndefined();
    expect(r.facts.warn).toBeUndefined();
    cas("v:=1/4");
    expect(mark("v")).toBe("=");
  });
});

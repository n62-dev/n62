// SPDX-License-Identifier: GPL-3.0-or-later
// G840 (hunt 2026-12-07, F6/F7): a huge exact fraction, whose numerator or denominator Giac prints as
// Integer_too_large_for_display, is shown by its value in Home and CAS, never as that text. Home's float path reads a
// rational power as a float, so geometric_cdf(10^-6,10^6) past the power limit has a value. Expected values: oracle
// (mpmath at 40 digits: 1-(1-10^-6)^(10^6) = 0.63212074276835490571…, 10^-6·(1-10^-6)^(10^6-1) = 3.67879625111270205556…E-7,
// (1+10^-6)^(10^6) = 2.71828046931937688381…), rounded half away from zero to 12 digits; 10^1000000+7 derived (G103).
// Skipped when no engine build is found (nodeGiac.ts).
import { beforeAll, describe, expect, it } from "vitest";
import type { EngineHost } from "./host.ts";
import { defaultHomeSettings, homeEval, precisionFacts } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { markOf } from "./format.ts";
import { hasFloat, type Giac } from "./numeric.ts";
import { engineGiac, giacAvailable, loadNodeGiac, nodeHost, type NodeLoadedGiac } from "./nodeGiac.ts";
import { casItem } from "../state/resultItem.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { whyLine } from "../clipboard/whyLine.ts";

const TOO_LARGE = "Integer_too_large_for_display";

describe.skipIf(!giacAvailable())("G840: a huge exact fraction is shown by its value", () => {
  let host: EngineHost;
  let L: NodeLoadedGiac;
  /** A raw engine at Giac's own power limit (10^8): its exact run makes the huge rational Home's limit refuses. */
  let raw: Giac & { eval(t: string): string };
  beforeAll(async () => {
    host = await nodeHost();
    L = await loadNodeGiac();
    L.giac.setPowLimit(1e8);
    raw = engineGiac(L);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  /** The line a picked CAS row of `r` shows under its mark (a numeric result's mark, as Home's). */
  const casWhy = (input: string, r: ReturnType<typeof cas>): string | null => {
    const item = { id: 1, latex: input, status: "done", resultLatex: "", startedAt: 0, ...casItem(r, false) } as HistoryItem;
    return r.numeric ? whyLine(item, markOf(precisionFacts(r.numeric), { format: "STD", digits: 12 }), 12) : null;
  };

  it.each([
    ["geometric_cdf(10^-6,10^6)", "0.632120742768"],
    ["geometric(10^-6,10^6)", "3.67879625111E-7"],
  ])("Home %s past the power limit: the float path's value, not ERR engine", (input, want) => {
    const r = home(input);
    expect([r.ok, r.display, r.error]).toEqual([true, want, undefined]);
    expect(r.path).toBe("float-error");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })?.mark).toMatch(/^[≈⚠]$/);
  });

  it("Home (1+10^-6)^(10^6) as an exact rational past Giac's print limit: its value, no Integer_too_large_for_display text, Ans a float", () => {
    // a clock that stands still: under a parallel test run the exact steps can pass HOME_DEADLINE_MS (G58), not tested here
    const r = homeEval(raw, "(1+10^-6)^(10^6)", defaultHomeSettings, () => 0);
    expect([r.ok, r.display, r.exact]).toEqual([true, "2.71828046932", undefined]);
    expect(r.full).not.toContain(TOO_LARGE);
    expect(r.path).toBe("exact-big");
    expect(markOf(precisionFacts(r), { format: "STD", digits: 12 })?.mark).toBe("≈");
    expect(hasFloat(raw.eval("pasans"))).toBe(true);
  });

  it.each([
    ["(1+10^-6)^(10^6)", "2.71828046932"],
    ["geometric_cdf(10^-6,10^6)", "0.632120742768"],
    ["10^1000000+7", "1E1000000"],
  ])("CAS %s: its value with ⚠ and the too-long note, never Integer_too_large_for_display", (input, want) => {
    const r = cas(input);
    expect([r.ok, r.text]).toEqual([true, want]);
    expect(r.latex).not.toContain(TOO_LARGE);
    expect(r.numeric?.display).toBe(want);
    expect(markOf(precisionFacts(r.numeric!), { format: "STD", digits: 12 })?.mark).toBe("⚠");
    expect(casWhy(input, r)).toBe("⚠ too long to show exactly");
  });

  it("control: CAS of a non-number holding a part past the print limit keeps Giac's text at once, never evaluated at P", () => {
    // tan(3^10!) at 40 digits runs past the CAS deadline (audit of run 2179): only a number is read by its digits
    const r = cas("tan(3^factorial(10))-2");
    expect([r.ok, r.timedOut, r.text, r.numeric]).toEqual([true, false, `tan(${TOO_LARGE})-2`, undefined]);
  });

  it("control: Home's huge integer (G103) stays exact, shown from its digits", () => {
    const r = homeEval(raw, "10^1000000+7", defaultHomeSettings, () => 0);
    expect([r.display, r.facts.exact, r.path, r.exact]).toEqual(["1E1000000", true, "exact-big", undefined]);
  });

  it("control: a long fraction Giac prints stays exact in Home and CAS (2^3000/3^1000, parts of 904 and 478 digits)", () => {
    const text = raw.eval("2^3000/3^1000");
    expect(text).toMatch(/^\d{904}\/\d{478}$/);
    const h = home("2^3000/3^1000");
    expect([h.exact, h.facts.exact]).toEqual([text, true]);
    const c = cas("2^3000/3^1000");
    expect([c.text, c.numeric]).toEqual([text, undefined]);
  });

  it("control: a rational whose print is long but whole keeps its exact text in Home ((8/7)^40000)", () => {
    const h = home("(8/7)^40000");
    expect(h.exact).toMatch(/^\d+\/\d+$/);
    expect(h.display).toBe("4.7629838339E2319");
  });
});

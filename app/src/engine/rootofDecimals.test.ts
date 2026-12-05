// SPDX-License-Identifier: GPL-3.0-or-later
// G624 (F441): a CAS answer that holds Giac's rootof is drawn with each root's decimal beside it; the text, full and facts stay
// Giac's exact ones. Values: mpmath, 20 digits (T6b's probe), in Giac's order.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultCasSettings } from "./types.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("a CAS answer that holds rootof is drawn with its decimals (G624, F441)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(engineGiac(L), L.bridge);
  });
  const cas = (i: string) => host.cas(i, defaultCasSettings).result;

  it("three real roots: ≈ and each decimal after its own rootof, in Giac's order; text, full and mark are Giac's", () => {
    const r = cas("solve(x^3-3*x+1=0,x)");
    const at = ["-1.87938524157", "0.347296355334", "1.53208888624"].map((d) => r.latex.indexOf(`\\approx ${d}`));
    expect(at.every((k) => k > 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(r.latex.split("\\approx").length).toBe(4);
    expect(r.text).toBe("{1/54*rootof([[3,0,-45,-27,108],[1,0,-18,0,81,0,-81]]),1/27*rootof([[-3,0,45,0,-108],[1,0,-18,0,81,0,-81]]),1/54*rootof([[3,0,-45,27,108],[1,0,-18,0,81,0,-81]])}");
    expect(r.full).toMatch(/^list\[1\/54\*rootof/);
    expect(r.numeric).toBeUndefined();
    expect(r.approximate).toBeUndefined();
    expect(r.facts).toEqual({ exact: false, reliableDigits: null });
  });

  it("one root, and a matrix's three eigenvalues", () => {
    expect(cas("solve(x^3-x-1=0,x)").latex).toContain("\\approx 1.32471795724");
    expect(cas("eigenvals([[1,2,3],[4,5,6],[7,8,10]])").latex.split("\\approx").length).toBe(4);
  });

  it("controls: no rootof, no decimals; approx of the list as today", () => {
    expect(cas("solve(x^2=2,x)").latex).not.toContain("\\approx");
    expect(cas("factor(x^4-1)").latex).not.toContain("\\approx");
    expect(cas("approx(solve(x^3-3*x+1=0,x))").text).toBe("{-1.87938524157,0.347296355334,1.53208888624}");
  });
});

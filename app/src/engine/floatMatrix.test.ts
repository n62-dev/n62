// SPDX-License-Identifier: GPL-3.0-or-later
// G832 (F521): Home's float path after an exact time-out read a matrix literal with a typed decimal at W and W + 20.
// Giac's arithmetic on a vector mixing floats and exact entries runs in doubles at every Digits, so both reads shared
// those doubles and ≈ confirmed 38 digits of inv(sin(M)) where 13 are right (mpmath inverse(sinm(M)) at 60 and 100
// digits: [1,1] -83.9553963893328597354…, [1,2] 0.000172246591593290…; phase-1 showed …3335678… and 0.000172246591592).
// G832f1: the float path reads each literal as evalf of itself with its decimals exact (literalsAtDigits), all Giac
// floats at each Digits, so the two reads are independent and confirm the right digits again; ⚠ only when that read fails.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { engineGiac, giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { floatBesideVector, literalsAtDigits } from "./numericRead.ts";
import { floatPathFacts } from "./numeric.ts";
import type { Giac } from "./numericRead.ts";

const M = "[[0.1,12,12],[factorial(7),factorial(10),12],[3,1,3]]/10^3";

describe("G832: floatBesideVector", () => {
  it("reads a vector literal beside a typed decimal", () => {
    expect(floatBesideVector(`inv(sin(${M}))`)).toBe(true);
    expect(floatBesideVector("[1,2]/3.1")).toBe(true);
    expect(floatBesideVector("exp(10^-14*[[pi,2E3],[1,7]])")).toBe(true);
    expect(floatBesideVector("[[1,2],[3,4]]^-1*0.5")).toBe(true);
  });
  it("G832f1: reads a typed list (the parser writes braces as list[…]) as a literal", () => {
    expect(floatBesideVector("list[0.1,1]/3")).toBe(true);
    expect(floatBesideVector("mylist[0]*0.5")).toBe(false); // a name that ends in list indexes
    expect(floatBesideVector("l[0]*0.5")).toBe(false);
  });
  it("reads no vector in an index, and no float in a string or a name", () => {
    expect(floatBesideVector("l[0]*0.5")).toBe(false);
    expect(floatBesideVector("f(x)[1]+2.5")).toBe(false);
    expect(floatBesideVector('["a 2.5",1]/3')).toBe(false);
    expect(floatBesideVector('"a]"[0]*0.5')).toBe(false); // a string indexed, not a literal
    expect(floatBesideVector(`inv(sin(${M.replace("0.1", "1/10")}))`)).toBe(false);
  });
});

describe("G832: a float that no typed decimal shows", () => {
  it("reads approx or evalf beside a vector literal, in it or outside", () => {
    expect(floatBesideVector("[approx(1/10),1]/3")).toBe(true);
    expect(floatBesideVector("[evalf(1/10,20),1]/3")).toBe(true);
    expect(floatBesideVector("[1,2]*approx(1/3)")).toBe(true);
    expect(floatBesideVector("approx(1/10)*3")).toBe(false); // no literal
  });
  it("reads a name inside a vector literal (it may hold a float), not one outside, a constant or the list type", () => {
    expect(floatBesideVector("[a,1]/3")).toBe(true);
    expect(floatBesideVector("[[1,2],[3,a]]^-1")).toBe(true);
    expect(floatBesideVector("[1,2]/a")).toBe(false); // outside a literal: every entry alike (G814f2's named inputs)
    expect(floatBesideVector("list[x1e5,2]/3")).toBe(true);
    expect(floatBesideVector("a*3")).toBe(false); // no literal
    expect(floatBesideVector("list[pi,e,i,-infinity]/3")).toBe(false);
    expect(floatBesideVector('["a",1]/3')).toBe(false); // a string is no name
  });
});

describe("G832f1: literalsAtDigits", () => {
  it("writes each outermost literal as evalf of itself, its decimals exact", () => {
    expect(literalsAtDigits(`inv(sin(${M}))`)).toBe("inv(sin(evalf([[(1/10^1),12,12],[factorial(7),factorial(10),12],[3,1,3]])/10^3))");
    expect(literalsAtDigits("list[0.1,1]/3")).toBe("evalf(list[(1/10^1),1])/3");
    expect(literalsAtDigits("[[1,2],[3,4]][0]*0.5")).toBe("evalf([[1,2],[3,4]])[0]*0.5");
    expect(literalsAtDigits('["a]",0.1]')).toBe('evalf(["a]",(1/10^1)])');
  });
  it("leaves an index and a name that ends in list as typed", () => {
    expect(literalsAtDigits("inv(sin([[0.1,2],[3,4]]))[[0,1]]")).toBe("inv(sin(evalf([[(1/10^1),2],[3,4]])))[[0,1]]");
    expect(literalsAtDigits("a[[0,1]]+[0.5,1][1]")).toBe("a[[0,1]]+evalf([(5/10^1),1])[1]");
    expect(literalsAtDigits("mylist[0]*0.5")).toBe("mylist[0]*0.5");
  });
});

describe.skipIf(!giacAvailable())("G832: the float path's reads of a literal beside a decimal", () => {
  let host: EngineHost;
  let engine: () => Giac;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    const giac = engineGiac(L);
    host = new EngineHost(giac, L.bridge);
    engine = () => giac;
  });
  const home = (input: string, digits: number) => host.home(input, { ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) }).result;

  // mpmath inverse(sinm(M)) at 100 digits, rounded to the shown digits
  const RIGHT: Record<number, string> = {
    12: "[[-83.9553963893,0.000172246591593,335.822900706],[0.110934457479,-3.88250887019,-0.466425842857],[83.9171342875,-0.000277931227976,-2.33159729594]]",
    30:
      "[[-83.9553963893328597354138890208,0.000172246591593290346949016027592,335.822900705954597953425972089],[0.110934457479323181091657492064,-3.88250887018592998967070602006,-0.466425842857402140414407020518]," +
      "[83.9171342874785082529834222618,-0.000277931227975609661463157901379,-2.33159729594483646590792306274]]",
  };

  it("G832f1: confirms the right digits of inv(sin(M)) at 30 and 12 digits (G832 confirmed none, phase-1 38 of noise)", () => {
    for (const digits of [30, 12]) {
      const r = home(`inv(sin(${M}))`, digits);
      expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true, display: RIGHT[digits] });
      expect(r.facts.warn).toBeUndefined();
      expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(digits);
    }
  });

  it("G832f1: and of one entry (a number whose input holds the matrix)", () => {
    const r = home(`inv(sin(${M}))[0][1]`, 12);
    expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true, display: "0.000172246591593" });
    expect(r.facts.warn).toBeUndefined();
    expect(r.facts.reliableDigits).toBeGreaterThanOrEqual(12);
  });

  it("G832f1: and when the matrix is typed as a list of lists (braces, list[…])", () => {
    const r = home(`inv(sin(${M.replace(/\[/g, "list[")}))`, 12);
    expect(r).toMatchObject({ ok: true, path: "float-timeout", approximate: true, display: RIGHT[12] });
    expect(r.facts.warn).toBeUndefined();
  });

  it("G832f1: confirms no digit when the literal read fails (the input read as typed shares Giac's doubles)", () => {
    const L = engine();
    const failing: Giac = {
      eval: (t) => L.eval(t),
      digits: (d) => L.digits?.(d),
      value: (t, p, tree) => (t.includes("evalf([") ? { kind: "error", text: "GIAC_ERROR: stand-in" } : L.value(t, p, tree)),
    };
    const out = floatPathFacts(failing, "pasg832", `inv(sin(${M}))`, false, 30, 12);
    expect("facts" in out && out.facts.every((f) => f.reliableDigits === null && f.warn === "unchecked")).toBe(true);
    L.eval("purge(pasg832)");
  });

  // The float path itself: Home's exact run answers these inputs before it (approx) or the name must hold a float.
  // mpmath inverse(sinm(M)) [1,1] and [1,2] with 1/10 exact, the 30 digits of RIGHT[30]
  it.each([
    ["approx() in the literal", "approx(1/10)", null],
    ["a stored float name in the literal", "pasg832a", "pasg832a:=approx(1/10,100)"],
    ["a stored exact name in the literal", "pasg832a", "pasg832a:=1/10"],
  ])("confirms no wrong digit with %s", (_what, entry, store) => {
    const L = engine();
    if (store) L.eval(store);
    const out = floatPathFacts(L, "pasg832", `inv(sin(${M.replace("0.1", entry)}))`, false, 40, 30);
    L.eval("purge(pasg832)");
    L.eval("purge(pasg832a)");
    if (!("facts" in out)) throw new Error(out.error);
    for (const [k, neg, digits, exp] of [
      [0, true, "839553963893328597354138890208", 1],
      [1, false, "172246591593290346949016027592", -4],
    ] as const) {
      const f = out.facts[k]!;
      expect(f.warn).toBeUndefined();
      expect(f.reliableDigits).toBeGreaterThanOrEqual(30);
      expect(f.value.re).toMatchObject({ neg, exp });
      // the read holds more digits than are shown: it rounds to the oracle's 30
      expect((BigInt(f.value.re.digits.slice(0, 31).padEnd(31, "0")) + 5n) / 10n).toBe(BigInt(digits));
    }
  });

  it("leaves sin(M) on the exact path, with its own ⚠ (pastCap)", () => {
    const r = home(`sin(${M})[1][1]`, 12);
    expect(r).toMatchObject({ ok: true, path: "exact", display: "-0.25756542746" });
    expect(r.facts.why).toMatchObject({ pastCap: true });
  });
});

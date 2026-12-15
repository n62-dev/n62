// SPDX-License-Identifier: GPL-3.0-or-later
// G623 (F437): Giac's assume vector in words (assumeWords.ts), on a fake engine, and the host's rows on a real Giac build
// (skipped when none is found, see nodeGiac.ts).
import { describe, expect, it } from "vitest";
import { assumeAnswer } from "./assumeWords.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { defaultCasSettings } from "./types.ts";
import { defaultHomeSettings } from "./homeEval.ts";

/** An engine that draws an expression as itself and records the commands it is given. */
function fake(): { eval(s: string): string; log: string[] } {
  const log: string[] = [];
  return {
    log,
    eval: (s) => {
      log.push(s);
      return s.startsWith("latex(quote(") ? s.slice(12, -2) : "0";
    },
  };
}
const said = (input: string, vector: string): string | null => assumeAnswer(fake(), "pcasans", input, vector)?.text ?? null;

describe("assumeWords.ts", () => {
  it("says the intervals, the type and the excluded values", () => {
    expect(said("about(x)", "assume[[],[line[0,+infinity]],[0]]")).toBe("x > 0");
    expect(said("about(x)", "assume[[],[line[0,+infinity]],[]]")).toBe("x ≥ 0");
    expect(said("about(x)", "assume[[],[line[-infinity,0]],[0]]")).toBe("x < 0");
    expect(said("about(x)", "assume[[],[line[-infinity,3]],[]]")).toBe("x ≤ 3");
    expect(said("about(c)", "assume[[],[line[1,5]],[1,5]]")).toBe("1 < c < 5");
    expect(said("about(d)", "assume[[],[line[1,5]],[]]")).toBe("1 ≤ d ≤ 5");
    expect(said("about(h)", "assume[[],[[-infinity,+infinity]],[0]]")).toBe("h ≠ 0");
    expect(said("about(a)", "assume[[],[line[-infinity,0],line[2,+infinity]],[0,2]]")).toBe("a < 0 or a > 2");
    expect(said("about(n)", "assume[integer]")).toBe("n is an integer");
    expect(said("about(m)", "assume[integer,[line[0,+infinity]],[0]]")).toBe("m is an integer, m > 0");
    expect(said("about(v)", "assume[[],[line[sqrt(2),+infinity]],[sqrt(2)]]")).toBe("v > sqrt(2)");
  });
  it("says a purge: what was removed, or that the name has no value", () => {
    expect(said("purge(x)", "assume[[],[line[0,+infinity]],[0]]")).toBe("Assumption removed: x > 0");
    expect(said("purge(k)", '"No such variable k"')).toBe("k has no value");
    expect(said("about(k)", '"No such variable k"')).toBeNull();
  });
  it("leaves every other input and answer alone", () => {
    expect(said("about(x)", "x")).toBeNull();
    expect(said("purge(A)", "5")).toBeNull();
    expect(said("about(x)+1", "assume[integer]")).toBeNull();
    expect(said("about(x,y)", "assume[integer]")).toBeNull();
    expect(said("about(2)", "assume[integer]")).toBeNull();
    expect(said("foo(x)", "assume[integer]")).toBeNull();
  });
  it("sets the answer slot to the name after purging it, only when it answers", () => {
    const f = fake();
    expect(assumeAnswer(f, "pcasans", "about(n)", "assume[integer]")?.name).toBe("n");
    expect(f.log.slice(-2)).toEqual(["purge(pcasans)", "pcasans:=n"]);
    const g = fake();
    expect(assumeAnswer(g, "pcasans", "about(n)", "n")).toBeNull();
    expect(g.log).toEqual([]);
  });
});

describe.skipIf(!giacAvailable())("about and purge in words (real Giac)", () => {
  it("CAS: the row is words, never pcasans; Ans is the name", async () => {
    const h = await nodeHost();
    const cas = (t: string) => h.cas(t, defaultCasSettings).result;
    cas("assume(x>0)");
    const a = cas("about(x)");
    expect([a.text, a.full, a.latex]).toEqual(["x > 0", "x", "x>0"]);
    expect(h.giac.eval("pcasans")).toBe("x");
    expect(cas("sqrt(x^2)").text).toBe("x");
    const p = cas("purge(x)");
    expect(p.text).toBe("Assumption removed: x > 0");
    expect(p.latex).not.toContain("pcasans");
    expect(cas("sqrt(x^2)").text).toBe("abs(x)");
    cas("assume(n,integer)");
    expect(cas("about(n)").text).toBe("n is an integer");
    expect(cas("purge(k)").text).toBe("k has no value");
    cas("A:=5");
    expect(cas("purge(A)").text).toBe("5");
  });
  it("Home: the display is words, Ans the name", async () => {
    const h = await nodeHost();
    const home = (t: string) => h.home(t, defaultHomeSettings).result;
    home("assume(x>0)");
    const a = home("about(x)");
    expect([a.display, a.full, a.exact]).toEqual(["x > 0", "x", "x"]);
    expect(home("purge(x)").display).toBe("Assumption removed: x > 0");
    home("assume(n,integer)");
    expect(home("about(n)").display).toBe("n is an integer");
    expect(home("purge(k)").display).toBe("k has no value");
    home("A:=5");
    expect(home("purge(A)").display).toBe("5");
  });
});

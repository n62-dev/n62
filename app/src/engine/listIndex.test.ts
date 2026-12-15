// SPDX-License-Identifier: GPL-3.0-or-later
// R630: a list or matrix before a bracket gives its element (the parser's Index, Giac's `of`), from 1; an index that is no
// whole number or is outside is refused with our words, never Giac's truncation (`L(2.5)` gave 2.25) nor its raw
// "Invalid dimension". Real engine, Home and CAS. Values derived: L = [1.5, 2.25, 3], M = [[1,2,3],[4,5,6]]; evalf(pi)
// to 12 digits is 3.14159265359.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import { mayIndexList, shownName } from "./listIndex.ts";

describe("mayIndexList", () => {
  const isList = (n: string): boolean => n === "L" || n === "pasr_ans";
  it("looks only at a call of a list name, or a bracket after a list literal or a chip", () => {
    expect(mayIndexList("L(2)", isList)).toBe(true);
    expect(mayIndexList("pasr_ans(2)+1", isList)).toBe(true);
    expect(mayIndexList("([3/2,9/4,3])(2)", isList)).toBe(true);
    expect(mayIndexList("f(2)", isList)).toBe(false);
    expect(mayIndexList("L*(2)", isList)).toBe(false);
    expect(mayIndexList("sin(2)+3", isList)).toBe(false);
  });
});

describe("shownName (fix round 1: the refusal names the list as typed, never our spelling)", () => {
  it("a built-in letter as its letter, a plain name as it is; a name that may be a pair's, or ours, not at all", () => {
    expect(shownName("omega")).toBe("ω");
    expect(shownName("theta")).toBe("θ");
    expect(shownName("beta_")).toBe("β");
    expect(shownName("L")).toBe("L");
    expect(shownName("data")).toBe("data");
    expect(shownName("DeltaT")).toBeUndefined(); // ΔT's engine name: the worker holds no pairs
    expect(shownName("sigmamax_")).toBeUndefined(); // a second σmax
    expect(shownName("pasr_ans")).toBeUndefined();
  });
});

describe.skipIf(!giacAvailable())("R630 an index of a list or matrix, real engine", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const outside = (text: string) => ({ ok: false, error: "indexOutside", display: text });
  const notWhole = { ok: false, error: "indexNotWhole", display: "An index is a whole number" };

  it("Home: the element from 1, a row of a matrix, an element of it; a list literal (Ans, a result chip) too", () => {
    expect(home("L:=[1.5,2.25,3]")).toMatchObject({ ok: true });
    expect(home("M:=[[1,2,3],[4,5,6]]")).toMatchObject({ ok: true });
    expect(home("L(2)")).toMatchObject({ ok: true, display: "2.25", approximate: false });
    expect(home("M(2)")).toMatchObject({ ok: true, display: "[4,5,6]" });
    expect(home("M(1,2)")).toMatchObject({ ok: true, display: "2" });
    expect(home("([3/2,9/4,3])(2)")).toMatchObject({ ok: true, display: "2.25" });
    expect(home("P:=evalf([pi,e])")).toMatchObject({ ok: true });
    expect(home("P(1)")).toMatchObject({ ok: true, display: "3.14159265359", approximate: true });
  });

  it("Home: an index outside or not whole is refused with our words", () => {
    home("L:=[1.5,2.25,3]");
    home("M:=[[1,2,3],[4,5,6]]");
    expect(home("L(4)")).toMatchObject(outside("L has 3 elements"));
    expect(home("L(0)")).toMatchObject(outside("L has 3 elements"));
    expect(home("M(3,1)")).toMatchObject(outside("M has 2 rows and 3 columns"));
    expect(home("M(1,2,3)")).toMatchObject(outside("M has 2 rows and 3 columns"));
    expect(home("L(1,2)")).toMatchObject(outside("L has 3 elements"));
    expect(home("([3/2,9/4,3])(5)")).toMatchObject(outside("The list has 3 elements"));
    expect(home("L(2.5)")).toMatchObject(notWhole);
    expect(home("M(1,1/2)")).toMatchObject(notWhole);
    expect(home("1+L(4)")).toMatchObject(outside("L has 3 elements"));
  });

  // fix round 3: an index that is a number but not a float (√2, π, e) was left to Giac, which cuts it (L(√2) is L(1))
  it("Home and CAS: √2, π and e are numbers that are not whole; √16 is 4, outside; √4 is 2", () => {
    for (const run of [home, cas]) {
      run("L:=[1.5,2.25,3]");
      expect(run("L(sqrt(2))")).toMatchObject({ ok: false, error: "indexNotWhole" });
      expect(run("L(pi)")).toMatchObject({ ok: false, error: "indexNotWhole" });
      expect(run("L(exp(1))")).toMatchObject({ ok: false, error: "indexNotWhole" });
      expect(run("L(sqrt(16))")).toMatchObject({ ok: false, error: "indexOutside" });
    }
    expect(home("L(sqrt(16))")).toMatchObject(outside("L has 3 elements"));
    expect(home("L(sqrt(2))")).toMatchObject(notWhole);
    expect(home("L(sqrt(4))")).toMatchObject({ ok: true, display: "2.25" });
    expect(cas("L(sqrt(4))")).toMatchObject({ ok: true, text: "9/4" });
    expect(cas("L(sqrt(2))")).toMatchObject({ text: "An index is a whole number" });
  });

  it("Home: a Greek list says its letter, a pair's engine name is not said; one row or column is singular", () => {
    home("omega:=[1,2,3]");
    expect(home("omega(4)")).toMatchObject(outside("ω has 3 elements"));
    home("DeltaT:=[1,2,3]");
    expect(home("DeltaT(4)")).toMatchObject(outside("The list has 3 elements"));
    home("N:=[[1,2,3]]");
    expect(home("N(2)")).toMatchObject(outside("N has 1 row and 3 columns"));
    home("K:=[[1],[2]]");
    expect(home("K(1,2)")).toMatchObject(outside("K has 2 rows and 1 column"));
    home("U:=[7]");
    expect(home("U(2)")).toMatchObject(outside("U has 1 element"));
  });

  it("Home: a refused index stores nothing", () => {
    home("L:=[1.5,2.25,3]");
    expect(home("Q:=L(2.5)")).toMatchObject(notWhole);
    expect(home("Q")).toMatchObject({ display: "Q" });
  });

  it("CAS: the same elements and refusals", () => {
    expect(cas("L:=[1.5,2.25,3]")).toMatchObject({ ok: true });
    expect(cas("M:=[[1,2,3],[4,5,6]]")).toMatchObject({ ok: true });
    expect(cas("L(2)")).toMatchObject({ ok: true, text: "9/4" });
    expect(cas("M(1,2)")).toMatchObject({ ok: true, text: "2" });
    expect(cas("L(4)")).toMatchObject({ ok: false, error: "indexOutside", text: "L has 3 elements" });
    expect(cas("L(0)")).toMatchObject({ ok: false, error: "indexOutside", text: "L has 3 elements" });
    expect(cas("M(3,1)")).toMatchObject({ ok: false, error: "indexOutside", text: "M has 2 rows and 3 columns" });
    expect(cas("M(1,2,3)")).toMatchObject({ ok: false, error: "indexOutside", text: "M has 2 rows and 3 columns" });
    expect(cas("L(2.5)")).toMatchObject({ ok: false, error: "indexNotWhole", text: "An index is a whole number" });
    expect(cas("R:=L(2.5)")).toMatchObject({ ok: false, error: "indexNotWhole" });
    expect(cas("R")).toMatchObject({ ok: true, text: "R" });
  });

  it("controls: a function call and a number times a bracket are untouched", () => {
    expect(home("f(x):=x^2")).toMatchObject({ ok: true });
    expect(home("f(3)")).toMatchObject({ ok: true, display: "9" });
    expect(home("5*(2)")).toMatchObject({ ok: true, display: "10" });
  });
});

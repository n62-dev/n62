// SPDX-License-Identifier: GPL-3.0-or-later
// G106 (backlog F78): Giac's polynomial of a list plus a number (`[1,4]+1` = poly1[1,5]) is refused in Home and CAS when
// the input asked for no polynomial; one that asked for one keeps it. Expected values are derived (golden g106-*).
import type { EngineGiac } from "./nodeGiac.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost, type GiacApi } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";
import type { Giac } from "./numeric.ts";
import { asksPoly, printsExtension, printsPoly, unaskedExtension, unaskedPoly } from "./polyvec.ts";

const MESSAGE = "A list plus a number: use .+ or add a list of the same length";

describe("text tests", () => {
  it("reads poly1[, and the functions that ask for one", () => {
    expect(printsPoly("poly1[1,5]")).toBe(true);
    expect(printsPoly("[1,5]")).toBe(false);
    expect(asksPoly("symb2poly(x^2+1)*2", "typed")).toBe(true);
    expect(asksPoly("[1,4]+1", "typed")).toBe(false);
    expect(asksPoly("[1,4]+1+diff(x,x)*0", "typed")).toBe(false);
  });
});

describe("G879: Giac's internal text of an algebraic extension", () => {
  const LEAK = "%%%{%%{poly1[-i,-1]:[1,0,-3]%%},[1]%%%}/2";
  const giacHolding = (held: string) => ({ eval: () => held }) as unknown as Giac; // only eval is read
  const noUserFn = () => false;
  it("reads %%%{", () => {
    expect(printsExtension(LEAK)).toBe(true);
    expect(printsExtension("rootof([1,0,-3],[1,0,0,-2])")).toBe(false);
    expect(printsExtension("(acos(pi)^3)^(1/3)")).toBe(false);
  });
  it("refuses it unless the input or a name it reads holds an extension", () => {
    expect(unaskedExtension(giacHolding('"[]"'), "simplify((acos(pi)^3)^(1/3))", LEAK, noUserFn)).toBe(true);
    expect(unaskedExtension(giacHolding('"[x]"'), "simplify(x)", LEAK, noUserFn)).toBe(true);
    expect(unaskedExtension(giacHolding('"[]"'), "simplify(rootof([1,0,-3],[1,0,0,-2])^2)", LEAK, noUserFn)).toBe(false);
    expect(unaskedExtension(giacHolding('"[rootof([1,0,-3],[1,0,0,-2])]"'), "simplify(r^2)", LEAK, noUserFn)).toBe(false);
    expect(unaskedExtension(giacHolding('"[1]"'), "2", "2", noUserFn)).toBe(false);
  });
});

describe.skipIf(!giacAvailable())("G106 on the real engine", () => {
  let host: EngineHost;
  let calls = 0;
  beforeAll(async () => {
    const { giac: real, bridge } = await loadNodeGiac();
    const spy: GiacApi = {
      eval: (input) => {
        calls++;
        return real.eval(input);
      },
      setPowLimit: (l) => real.setPowLimit(l),
      messages: () => real.messages(),
      clearMessages: () => real.clearMessages(),
    };
    host = new EngineHost(spy, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;

  it("refuses a list plus a number in Home", () => {
    expect(home("[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber", display: MESSAGE });
    expect(home("[1,4]*2+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(home("L:=[1,2]")).toMatchObject({ ok: true, display: "[1,2]" });
    expect(home("L+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
  });

  it("stores nothing for a refused assignment", () => {
    expect(home("M:=[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("N:=[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(home("[M,N]")).toMatchObject({ ok: true, display: "[M,N]" });
  });

  it("refuses a list plus a number in CAS", () => {
    expect(cas("[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber", text: MESSAGE });
    expect(cas("[1,4]*2+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("L+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
  });

  it("keeps a polynomial the input asked for", () => {
    expect(home("symb2poly(x^2+1)")).toMatchObject({ ok: true, display: "poly1[1,0,1]" });
    expect(cas("symb2poly(x^2+1)")).toMatchObject({ ok: true, text: "poly1[1,0,1]" });
    expect(home("P:=symb2poly(x^2+1)")).toMatchObject({ ok: true });
    expect(home("P+1")).toMatchObject({ ok: true, display: "poly1[1,0,2]" });
    expect(home("[1,4]+[1,1]")).toMatchObject({ ok: true, display: "[2,5]" });
    expect(home("g(x):=symb2poly(x)")).toMatchObject({ ok: true });
    expect(home("g(x^2+1)")).toMatchObject({ ok: true, display: "poly1[1,0,1]" });
  });

  it("refuses a list of them", () => {
    expect(home("[[1,4]+1,[1,2]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
  });

  // G106f1: the old test read the subtype one level deep (max of the elements'), so these showed poly1[1,5] under =
  it("refuses one at any depth", () => {
    expect(home("[[[1,4]+1]]")).toMatchObject({ ok: false, error: "listPlusNumber", display: MESSAGE });
    expect(cas("[[[1,4]+1]]")).toMatchObject({ ok: false, error: "listPlusNumber", text: MESSAGE });
    expect(home("[[1,2],[3,[4,[5]+1]]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(home("L:=[1,4]")).toMatchObject({ ok: true, display: "[1,4]" });
    expect(home("[[L+1]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("[[L+1]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
  });

  // G106f1 audit: the helper was defined lazily and only when undefined, so a user's paspoly1 turned the check off
  it("keeps refusing after the user stores under the helper's name", () => {
    expect(cas("paspoly1(v):=5")).toMatchObject({ ok: true });
    expect(home("[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("[1,4]+1")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(home("paspoly1:=5")).toMatchObject({ ok: true });
    expect(home("[[[1,4]+1]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("[[[1,4]+1]]")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(home("[[[1,4]]]")).toMatchObject({ ok: true, display: "[[[1,4]]]" });
  });

  it("refuses a passing-through function's sum, which asks for no polynomial", () => {
    expect(home("[1,4]+1+diff(x,x)*0")).toMatchObject({ ok: false, error: "listPlusNumber" });
    expect(cas("[1,4]+1+diff(x,x)*0")).toMatchObject({ ok: false, error: "listPlusNumber" });
  });

  it("costs one engine call, and none without poly1[", () => {
    const giac = (host as unknown as { giac: EngineGiac }).giac;
    expect(giac.eval("pasans:=[1,4]+1")).toBe("poly1[1,5]");
    calls = 0;
    expect(unaskedPoly(giac, "pasans", "[1,4]+1", "poly1[1,5]", () => false)).toBe(true);
    expect(calls).toBe(1);
    calls = 0;
    expect(unaskedPoly(giac, "pasans", "[1,4]+[1,1]", "[2,5]", () => false)).toBe(false);
    expect(calls).toBe(0);
    // tools/probes/engine-calls.ts on phase-1 (c8b4723): Home `[1,4]+1` made 5 calls per Enter; at most one more now
    // (the first Enter after a CAS input also sets Home's mode up, so it is not counted)
    home("[1,4]+1");
    calls = 0;
    home("[1,4]+1");
    expect(calls).toBeLessThanOrEqual(5 + 1);
  });
  // G879: simplify of a root of a power of a sum with i leaves Giac's internal text of an algebraic extension
  const EXTENSION_MESSAGE = "Giac answered in an internal form: use evalf for a value";
  it("refuses Giac's internal text of an extension, in Home and CAS", () => {
    expect(home("simplify((ln(-2)^3)^(1/3))")).toMatchObject({ ok: false, error: "unaskedExtension", display: EXTENSION_MESSAGE });
    expect(cas("simplify((ln(-2)^3)^(1/3))")).toMatchObject({ ok: false, error: "unaskedExtension", text: EXTENSION_MESSAGE });
  });

  it("keeps an extension the input asked for, and a root of a power as typed", () => {
    expect(home("normal(rootof([1,0,-3],[1,0,0,-2])*2)")).toMatchObject({ ok: true });
    expect(home("(acos(pi)^3)^(1/3)")).toMatchObject({ ok: true, display: "1.56882777157-0.90576313623*i" });
    expect(home("simplify((acos(pi)^3)^(1/3))")).toMatchObject({ ok: true, display: "1.56882777157-0.90576313623*i" });
  });
});

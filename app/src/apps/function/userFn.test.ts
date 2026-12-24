// SPDX-License-Identifier: GPL-3.0-or-later
// R504: the Plot draws a slot that calls a user function: its defining line (G507's `src`) inlined with the parameters
// bound to the call's arguments. Expected values derived: 3·2² = 12, 3·(2·1)² + 1 = 13, 3² + 1 = 10, 5·2 = 10.
import { describe, expect, it } from "vitest";
import { compileDefinition, type Compiled } from "./compile.ts";
import type { DrawName } from "./inline.ts";
import { numText } from "../../i18n/enNum.ts";

const F = "f\\left(x\\right):=a\\cdot x^{2}";
const fn = (src?: string): DrawName => (src === undefined ? { kind: "fn" } : { kind: "fn", src });
const names = (o: Record<string, DrawName>): Map<string, DrawName> => new Map(Object.entries(o));
const BASE = { f: fn(F), a: { kind: "var", value: 3 } as DrawName };
const draw = (latex: string, extra: Record<string, DrawName> = {}, angle: "rad" | "deg" = "rad"): Compiled =>
  compileDefinition(latex, angle, names({ ...BASE, ...extra }));
const why = (c: Compiled): string => (c.refused ? numText(c.refused.key, { slot: "F1", ...c.refused.vars }) : "");

describe("compileDefinition with user functions (R504)", () => {
  it("f(x) with f(x):=a·x² and a = 3: fn(2) = 12", () => {
    const c = draw("f\\left(x\\right)");
    expect(c.fn?.(2)).toBe(12);
    expect(c.calls).toBe(true);
    expect(c.giac).toBe("f(x)");
  });
  it("f(2x)+1: fn(1) = 13", () => {
    expect(draw("f\\left(2x\\right)+1").fn?.(1)).toBe(13);
  });
  it("g(x):=x²+1 (also what x → x²+1 ▶ g logs): fn(3) = 10", () => {
    for (const src of ["g\\left(x\\right):=x^{2}+1", "x\\rightarrow x^{2}+1\\blacktriangleright g"])
      expect(draw("g\\left(x\\right)", { g: fn(src) }).fn?.(3), src).toBe(10);
  });
  it("a body that calls another function, h(x):=f(x)+1: fn(2) = 13", () => {
    expect(draw("h\\left(x\\right)", { h: fn("h\\left(x\\right):=f\\left(x\\right)+1") }).fn?.(2)).toBe(13);
  });
  it("a letter outside f, g, h, two parameters k(x,y):=x·y, k(x,2): fn(5) = 10", () => {
    expect(draw("k\\left(x,2\\right)", { k: fn("k\\left(x,y\\right):=x\\cdot y") }).fn?.(5)).toBe(10);
  });
  it("a parameter hides a stored name, an argument is no parameter of the body", () => {
    expect(draw("p\\left(x+1\\right)", { p: fn("p\\left(a\\right):=a^{2}") }).fn?.(2)).toBe(9);
    expect(draw("p\\left(2,x\\right)", { p: fn("p\\left(y,x\\right):=y-x") }).fn?.(5)).toBe(-3);
  });
  it("a body's X is Home's stored name, not the plot variable; a parameter X binds", () => {
    const f = fn("f\\left(x\\right):=X\\cdot x");
    const X: DrawName = { kind: "var", value: 3 };
    expect(draw("f\\left(x\\right)", { f, X }).fn?.(2)).toBe(6);
    expect(draw("f\\left(X\\right)", { f, X }).fn?.(2)).toBe(6); // the slot's own X is x
    expect(draw("f\\left(x\\right)", { f }).fn).toBeUndefined();
    expect(draw("f\\left(x\\right)", { f: fn("f\\left(X\\right):=X^{2}") }).fn?.(3)).toBe(9);
  });
  it("in DEG a body's sin is drawn in degrees", () => {
    expect(draw("s\\left(x\\right)", { s: fn("s\\left(x\\right):=\\sin\\left(x\\right)") }, "deg").fn?.(90)).toBeCloseTo(1, 12);
  });
  it("a body keeps Home's principal root (no value left of 0), the slot's own ^(1/3) stays real", () => {
    const r = draw("r\\left(x\\right)", { r: fn("r\\left(x\\right):=x^{\\frac{1}{3}}") });
    expect(r.fn?.(-8)).toBeNaN();
    expect(r.fn?.(8)).toBeCloseTo(2, 12);
    expect(draw("x^{\\frac{1}{3}}").fn?.(-8)).toBeCloseTo(-2, 12);
    expect(draw("r\\left(x\\right)", { r: fn("r\\left(x\\right):=\\sqrt[3]{x}") }).fn?.(-8)).toBeCloseTo(-2, 12); // ∛ is real in Home too
  });
  it("a body's root with a parameter as index stays principal when the call gives an odd number", () => {
    const r = draw("r\\left(3,x\\right)", { r: fn("r\\left(n,x\\right):=\\sqrt[n]{x}") });
    expect(r.fn?.(-8)).toBeNaN();
    expect(r.fn?.(8)).toBeCloseTo(2, 12);
  });
  it("a huge literal that absorbs x inside the body: no fn", () => {
    const c = draw("t\\left(x\\right)", { t: fn("t\\left(x\\right):=\\cos\\left(x+2ᴇ22\\right)") });
    expect(c.huge).toBe(true);
    expect(c.fn).toBeUndefined();
  });

  const refused = (latex: string, extra: Record<string, DrawName>, words: string): void => {
    const c = draw(latex, extra);
    expect(c.fn, latex).toBeUndefined();
    expect(why(c), latex).toBe(words);
  };
  it("a function without src (a library import)", () => {
    refused("m\\left(x\\right)", { m: fn() }, "F1: m was imported; define it on a line to draw it");
  });
  it("a recursive and a mutually recursive pair", () => {
    refused("r\\left(x\\right)", { r: fn("r\\left(x\\right):=r\\left(x-1\\right)+1") }, "F1: r calls itself: not drawn");
    const pair = { p: fn("p\\left(x\\right):=q\\left(x\\right)"), q: fn("q\\left(x\\right):=p\\left(x\\right)") };
    refused("p\\left(x\\right)", pair, "F1: p calls itself: not drawn");
  });
  it("four functions deep is drawn, five are not", () => {
    const chain: Record<string, DrawName> = { q: fn("q\\left(x\\right):=x") };
    for (const [n, next] of [["p", "q"], ["n", "p"], ["m", "n"], ["j", "m"]] as const) chain[n] = fn(`${n}\\left(x\\right):=${next}\\left(x\\right)`);
    expect(draw("m\\left(x\\right)", chain).fn?.(2)).toBe(2);
    refused("j\\left(x\\right)", chain, "F1: j calls functions more than 4 deep: not drawn");
  });
  it("a body that is a program", () => {
    for (const src of ["m\\left(x\\right):=\\left\\{local\\ y\\right\\}", "m\\left(x\\right):=\\{x,1\\}"])
      refused("m\\left(x\\right)", { m: fn(src) }, "F1: m is a program or a list: not drawn");
  });
  it("a parameter called as a function is not the function of that name", () => {
    refused("m\\left(x\\right)", { m: fn("m\\left(f\\right):=f\\left(2\\right)") }, "F1: the definition of m cannot be read: not drawn");
  });
  it("a src that is no definition of the name", () => {
    for (const src of ["x^{2}", "n\\left(x\\right):=x", "m\\left(x\\right):=\\frac{"])
      refused("m\\left(x\\right)", { m: fn(src) }, "F1: the definition of m cannot be read: not drawn");
  });
  it("the wrong number of arguments", () => {
    refused("f\\left(x,2\\right)", {}, "F1: f takes 1 argument, not 2: not drawn");
    refused("k\\left(x\\right)", { k: fn("k\\left(x,y\\right):=x\\cdot y") }, "F1: k takes 2 arguments, not 1: not drawn");
  });
  it("controls: a slot with only x calls nothing; without names a call is not drawn and says nothing", () => {
    expect(compileDefinition("x^2").calls).toBeUndefined();
    const c = compileDefinition("f\\left(x\\right)");
    expect(c.fn).toBeUndefined();
    expect(c.refused).toBeUndefined();
    expect(c.calls).toBe(true);
  });
});

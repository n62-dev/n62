// SPDX-License-Identifier: GPL-3.0-or-later
// G922 (F630): a name that a `local`, an arrow or a function's parameter binds, read by a function called or used under
// it, is refused at Enter and before a definition is stored, against the real Giac build (skipped when none is found).
// Giac binds such a name for everything the body calls. Every value is derived from the definitions as written.
import { beforeEach, describe, expect, it } from "vitest";
import { applyDefChanges, type DefChange, type DefEntry } from "./defs.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { EngineHost } from "./host.ts";
import { giacAvailable, loadNodeGiac, type NodeLoadedGiac } from "./nodeGiac.ts";
import { defaultCasSettings } from "./types.ts";

const binds = (inner: string, name: string, outer: string): string => `${inner} reads ${name}, which ${outer} binds: rename one`;
const LINE = "this line";

describe.skipIf(!giacAvailable())("a bound name that a called function reads (G922)", () => {
  let L: NodeLoadedGiac;
  let host: EngineHost;
  let log: DefEntry[];
  const keep = (defs: DefChange[]): void => void (log = applyDefChanges(log, defs));
  beforeEach(async () => {
    L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
    log = [];
  });
  const home = (t: string) => {
    const r = host.home(t, defaultHomeSettings);
    keep(r.defs);
    return r;
  };
  const cas = (t: string) => {
    const r = host.cas(t, defaultCasSettings);
    keep(r.defs);
    return r;
  };
  const define = (...lines: string[]): void => {
    for (const t of lines) expect(home(t).result, t).toMatchObject({ ok: true });
  };
  const state = () => JSON.stringify([log, [...host.byName.values()], [...host.stored], L.giac.eval("VARS()"), L.giac.eval("pcasans"), L.giac.eval("pasans")]);
  /** Refused in both views with the same words, nothing stored, both Ans as before. */
  const refused = (line: string, why: string): void => {
    const before = state();
    const h = home(line);
    expect(h.result, line).toMatchObject({ ok: false, error: "captured", display: why });
    const c = cas(line);
    expect(c.result, line).toMatchObject({ ok: false, error: "captured", text: why });
    expect([h.defs, c.defs]).toEqual([[], []]);
    expect(state()).toBe(before);
  };
  const shows = (t: string, v: string): void => expect(home(t).result, t).toMatchObject({ ok: true, display: v });
  const f7 = (): void => define("a:=7", "f(x):=a*x");

  describe("refused at Enter", () => {
    it("an arrow's parameter: map, makelist, apply, select, zip, sort (map([1,2],a->f(1)) was [1,2], by the definitions [7,7])", () => {
      f7();
      for (const line of ["map([1,2],a->f(1))", "makelist(a->f(1),1,3)", "apply(a->f(1),[1,2])", "select(a->f(1)>1,[1,2])", "zip((a,b)->f(1)+b,[1,2],[3,4])", "sort([3,1,2],(a,b)->f(1)>b)"]) refused(line, binds("f", "a", LINE));
    });
    it("an arrow called at once (was 6, by the definitions 10), and in a store of its value", () => {
      f7();
      refused("(a->f(1)+a)(3)", binds("f", "a", LINE));
      refused("y:=map([1,2],a->f(1))", binds("f", "a", LINE));
      refused("f(1)+sum(map([1,2],a->f(1)))", binds("f", "a", LINE));
    });
    it("through another function", () => {
      f7();
      define("g(t):=f(t)");
      refused("map([1,2],a->g(1))", binds("f", "a", LINE));
    });
    it("a name with no value (map([1,2],x->g(x)) was [2,4], by the definitions [1+x,2+x])", () => {
      define("g(t):=t+x");
      refused("map([1,2],x->g(x))", binds("g", "x", LINE));
    });
    it("a function that stores the name the arrow binds", () => {
      define("f(x):={a:=x;a}");
      refused("map([1,2],a->f(1)+a)", binds("f", "a", LINE));
    });
    it("a function passed as an argument (ap(f,3) was 6, by the definitions 10)", () => {
      f7();
      define("ap(q,a):=q(1)+a");
      refused("ap(f,3)", binds("f", "a", "ap"));
      refused("ap(x->a*x,3)", binds(LINE, "a", "ap"));
      refused("((q,a)->q(1)+a)(x->a*x,3)", binds(LINE, "a", LINE));
      define("g(t):=f(t)", "j:=ap", "L:=[f]");
      refused("ap(g,3)", binds("f", "a", "ap"));
      refused("j(f,3)", binds("f", "a", "j"));
      refused("ap(L[0],3)", binds("L", "a", "ap"));
      refused("ap(when(1>0,f,3),3)", binds("f", "a", "ap"));
    });
    it("a function handed on, and one called by a function that was itself handed over", () => {
      f7();
      define("ap(q,a):=q(1)+a", "b2(q,b):=ap(q,b)", "tw(p,q,b):=p(q,b)");
      refused("b2(f,3)", binds("f", "a", "ap"));
      refused("tw(ap,f,3)", binds("f", "a", "ap"));
    });
    it("a function used where the called one binds a local (sf(f,3) was 8, by the definitions 10)", () => {
      f7();
      define("sf(q,b):={local a; a:=5; return q(1)+b;}");
      refused("sf(f,3)", binds("f", "a", "sf"));
    });
    it("a stored function that already does it, from a log older than the check", () => {
      const e = (name: string, cmd: string): DefEntry => ({ name, kind: "fn", cmds: [cmd], preview: "", view: "home", time: 0 });
      host.restore([e("f", "f(x):=a*x"), e("h", "h(n):={local a; a:=5; return f(1)+a;}"), e("k", "k(n):=h(n)")]);
      expect(home("k(3)").result).toMatchObject({ ok: false, error: "captured", display: binds("f", "a", "h") });
      expect(home("h").result.ok).toBe(true); // it can still be read
    });
  });

  describe("a definition is refused, nothing stored", () => {
    it("a local, with and without a value (h(3) was 10, by the definitions 12)", () => {
      f7();
      refused("h(n):={local a; a:=5; return f(1)+a;}", binds("f", "a", "h"));
      refused("h(n):={local a:=5; return f(1)+a;}", binds("f", "a", "h"));
      refused("h(n):={local b,a; a:=5; return f(1)+a;}", binds("f", "a", "h"));
    });
    it("an arrow in the body (h(3) was 6, by the definitions 10), alone and in a makelist", () => {
      f7();
      refused("h(n):=(a->f(1)+a)(n)", binds("f", "a", "h"));
      refused("h(n):=makelist(a->f(1),1,n)", binds("f", "a", "h"));
      refused("h:=n->map([1,2],a->f(n))", binds("f", "a", "h"));
    });
    it("the callee defined last, and a function between them", () => {
      define("a:=7", "h(n):=(a->f(1)+a)(n)");
      refused("f(x):=a*x", binds("f", "a", "h"));
      define("g(x):=a*x");
      refused("f(x):=g(x)", binds("g", "a", "h"));
    });
    it("a body that hands a function over, in every order", () => {
      f7();
      define("ap(q,a):=q(1)+a");
      refused("h(n):=ap(f,n)", binds("f", "a", "ap"));
      define("h(n):=ap(k,n)");
      refused("k(x):=a*x", binds("k", "a", "ap"));
      define("m(n):=ap2(f,n)");
      refused("ap2(q,a):=q(1)+a", binds("f", "a", "ap2"));
    });
    it("the function's own parameter keeps its words", () => {
      f7();
      refused("h(a):=f(1)+a", "f reads a, which h uses as its parameter: rename one");
    });
  });

  it("a line that stores nothing, writes no arrow and names no function is not parsed for the check", () => {
    f7();
    const seen: string[] = [];
    const parse = L.bridge.parse.bind(L.bridge);
    L.bridge.parse = (t) => (seen.push(t), parse(t));
    shows("2+3", "5");
    expect(seen).toEqual([]);
    refused("map([1,2],a->f(1))", binds("f", "a", LINE));
    expect(seen.filter((t) => t.startsWith("map"))).toHaveLength(2); // once per Enter: Home, CAS
  });

  describe("as before", () => {
    it("the variable of int, limit, diff (the operator's own), sum, product, seq and makelist", () => {
      f7();
      shows("int(f(1),a,0,3)", "4.5");
      shows("limit(f(1),a,3)", "3");
      shows("diff(f(1),a)", "1");
      shows("sum(f(1),a,1,3)", "21");
      shows("product(f(1),a,1,3)", "343");
      shows("seq(f(1),a,1,3)", "[7,7,7]");
      shows("makelist(f(1),a,1,3)", "[7,7,7]");
      shows("int(a*x,x,0,3)", "31.5");
      shows("int(f(x),x,0,1)", "3.5");
      expect(cas("int(f(1),a,0,3)").result).toMatchObject({ ok: true, text: "9/2" });
    });
    it("an arrow that calls nothing, or a function that reads no name it binds", () => {
      f7();
      shows("map([1,2],t->t^2)", "[1,4]");
      shows("map([1,2],f)", "[7,14]");
      shows("map([1,2],x->f(x))", "[7,14]");
      shows("map([1,2],t->f(t)+a)", "[14,21]");
      define("g:=unapply(t+1,t)");
      shows("map([1,2],t->g(t))", "[2,3]");
    });
    it("a local that no callee reads, an initial value that calls (it is taken before the name is bound), and a nested arrow", () => {
      f7();
      define("h(n):={local b; b:=5; return f(1)+b;}", "k(n):={local a:=f(1); return a;}");
      shows("h(3)", "12");
      shows("k(3)", "7");
      define("w(n):={local a,q; a:=5; q:=x->a*x; return q(2);}", "mk(a):=x->a*x");
      shows("w(1)", "10");
      shows("mk(3)(2)", "6");
    });
    it("a function passed where nothing it reads is bound, or passed by its value", () => {
      f7();
      define("ap(q,b):=q(1)+b", "g(a):=a+1", "ok(q,b):=q(1)+g(b)", "ap2(q,a):=q+a");
      shows("ap(f,3)", "10");
      shows("ok(f,3)", "11");
      shows("ap2(f(1),3)", "10");
    });
    it("an arrow that reads its own function's parameter, handed over (Giac puts the value in)", () => {
      define("ap(q,a):=q(1)+a", "u(a):=ap(x->a*x,5)");
      shows("u(3)", "8");
    });
    it("a recursion that hands a function on", () => {
      define("f(x):=2*x", "it2(q,n):=when(n<=0,0,q(n)+it2(q,n-1))");
      shows("it2(f,3)", "12");
    });
  });
});

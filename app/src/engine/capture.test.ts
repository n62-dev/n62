// SPDX-License-Identifier: GPL-3.0-or-later
// G912 (F590): a definition that would make one function read another's parameter is refused, against the real Giac build
// (skipped when none is found). Giac binds a function's parameters for everything it calls, so a free name in a callee takes
// the caller's argument, exact and unmarked. Every value is derived from the definitions as written.
import { beforeEach, describe, expect, it } from "vitest";
import { applyDefChanges, type DefChange, type DefEntry } from "./defs.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { EngineHost } from "./host.ts";
import { importText } from "./library.ts";
import { giacAvailable, loadNodeGiac, type NodeLoadedGiac } from "./nodeGiac.ts";
import { defaultCasSettings } from "./types.ts";
import { LIBRARY_FORMAT } from "../state/libraryFormat.ts";

const words = (inner: string, name: string, outer: string): string => `${inner} reads ${name}, which ${outer} uses as its parameter: rename one`;

describe.skipIf(!giacAvailable())("a definition that would make one function read another's parameter (G912)", () => {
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
    for (const t of lines) expect(home(t).result.ok, t).toBe(true);
  };
  /** What a refusal must leave alone: the log, Giac's names with their text, the host's table, CAS's Ans. */
  const state = () => JSON.stringify([log, [...host.byName.values()], [...host.stored], L.giac.eval("VARS()"), L.giac.eval("pcasans"), [...host.stored.keys()].map((n) => L.giac.eval(n))]);
  const refused = (line: string, why: string, run: typeof home | typeof cas = home): void => {
    const before = state();
    const r = run(line);
    expect(r.result.ok, line.slice(0, 80)).toBe(false);
    expect(r.result.error).toBe("captured");
    expect("display" in r.result ? r.result.display : r.result.text).toBe(why);
    expect(r.defs).toEqual([]);
    expect(state()).toBe(before);
  };
  const shows = (t: string, v: string): void => expect(home(t).result, t).toMatchObject({ ok: true, display: v });

  describe("refused, nothing changed", () => {
    it("h(a) calls f, which reads a (h(3) was 6, by the definitions 10)", () => {
      define("a:=7", "f(x):=a*x");
      refused("h(a):=f(1)+a", words("f", "a", "h"));
      shows("f(3)", "21");
    });
    it("k(x) calls g, which reads x, a name with no value (F589: k(6) was 7)", () => {
      define("g(t):=t+x");
      refused("k(x):=g(1)", words("g", "x", "k"));
    });
    it("through another function: q(a) calls p, p calls f (q(100) was 100, by the definitions 7)", () => {
      define("a:=7", "f(x):=a*x", "p(y):=f(1)");
      refused("q(a):=p(1)", words("f", "a", "q"));
      shows("p(100)", "7");
    });
    it("the callee defined last", () => {
      define("a:=7", "h(a):=f(1)+a");
      refused("f(x):=a*x", words("f", "a", "h"));
    });
    it("the function between them defined last", () => {
      define("a:=7", "f(x):=a*x", "q(a):=p(1)");
      refused("p(y):=f(1)", words("f", "a", "q"));
    });
    it("a redefinition that introduces it: the old body stays", () => {
      define("a:=7", "f(x):=2*x", "h(a):=f(1)+a");
      refused("f(x):=a*x", words("f", "a", "h"));
      shows("h(3)", "5");
    });
    it("a callee that is passed the parameter all the same (h(3) was 9, by the definitions 21)", () => {
      define("a:=7", "f(x):=a*x");
      refused("h(a):=f(a)", words("f", "a", "h"));
    });
    it("a callee that stores the name: the caller's parameter would be set (h(3) was 2, by the definitions 4)", () => {
      define("f(x):={a:=x;a}");
      refused("h(a):=f(1)+a", words("f", "a", "h"));
    });
    it("a parameter that is the name of a function the callee calls", () => {
      define("g(x):=2*x", "f(x):=g(x)");
      refused("h(g):=f(1)+g", words("f", "g", "h"));
    });
    it("the second of two parameters, and one with a default", () => {
      define("a:=7", "f(x):=a*x");
      refused("h(b,a):=f(b)+a", words("f", "a", "h"));
      refused("h(b,a=2):=f(b)+a", words("f", "a", "h"));
    });
    it("written with ▶ and with an arrow", () => {
      define("a:=7", "f:=x->a*x");
      refused("h:=a->f(1)+a", words("f", "a", "h"));
      refused("(a->f(1)+a) ▶ h", words("f", "a", "h"));
      define("m(a):=k(1)+a");
      refused("(x->a*x) ▶ k", words("k", "a", "m"));
    });
    it("a function under a second name, or in a list, and the second name stored last", () => {
      define("a:=7", "f(x):=a*x", "j:=f", "L:=[f]", "m(a):=n(1)+a");
      refused("h(a):=j(1)+a", words("j", "a", "h"));
      refused("h(a):=(L[0])(1)+a", words("L", "a", "h"));
      refused("n:=f", words("f", "a", "m"));
      refused("f ▶ n", words("f", "a", "m"));
    });
    it("unapply, the callee last (k(6) was 7, by the definitions 1 + x) and the callee first", () => {
      define("k(x):=g(1)");
      refused("g:=unapply(t+x,t)", words("g", "x", "k"));
      refused("unapply(t+x,t) ▶ g", words("g", "x", "k"));
      refused("g:=unapply(t+x*s,[t,s])", words("g", "x", "k"));
      refused("g:=unapply(t+x,t)", words("g", "x", "k"), cas);
      define("k(y):=g(1)", "g:=unapply(t+x,t)");
      refused("k(x):=g(1)", words("g", "x", "k"));
    });
    it("unapply as the caller, and with a function or a stored expression put into its body", () => {
      define("f(x):=q*x", "m(n):=when(n>0,m(n-1)+q,0)");
      refused("h:=unapply(m(n)+q*n,q)", words("m", "q", "h"));
      define("k(q):=g(1)");
      refused("g:=unapply(f(t),t)", words("g", "q", "k"));
      expect(cas("w:=2*q").result.ok).toBe(true);
      refused("g:=unapply(w*t,t)", words("g", "q", "k"));
    });
    it("unapply whose body stores, read as typed: it does not run", () => {
      define("c:=0", "k(x):=g(1)");
      refused("g:=unapply((c:=c+1)*t+x,t)", words("g", "x", "k"));
      shows("c", "0");
    });
    it("an arrow in a list, the list last (h(3) was 6, by the definitions 10)", () => {
      define("a:=7", "L:=[x->2*x]", "h(a):=(L[0])(1)+a");
      shows("h(3)", "5");
      refused("L:=[x->a*x]", words("L", "a", "h"));
      refused("L:=[sin(1),[2,x->a*x]]", words("L", "a", "h"));
      refused("[x->a*x] ▶ L", words("L", "a", "h"));
      refused("L[0]:=x->a*x", words("L", "a", "h"));
      refused("L:=[x->a*x]", words("L", "a", "h"), cas);
      shows("h(3)", "5");
    });
    it("a stored function in a list with a call in it, the list last", () => {
      define("a:=7", "f(x):=a*x", "L:=[2]", "h(a):=(L[0])(1)+a");
      refused("L:=[f,sin(1)]", words("f", "a", "h"));
      refused("L[0]:=f", words("f", "a", "h"));
    });
    it("two arrows stored by one line, and in one list", () => {
      define("a:=7");
      refused("[f,h]:=[x->a*x,a->f(1)+a]", words("f", "a", "h"));
      refused("[f,h]:=[unapply(x*z,x),z->f(1)+z]", words("f", "z", "h"));
      refused("L:=[x->a*x,a->(L[0])(1)+a]", words("L", "a", "L"));
    });
    it("a list whose arrow is the caller", () => {
      define("a:=7", "f(x):=a*x");
      refused("L:=[2,a->f(1)+a]", words("f", "a", "L"));
    });
    it("two names that swap their functions", () => {
      define("a:=7", "f(x):=a*x", "g(x):=2*x", "h(a):=g(1)+a");
      refused("[f,g]:=[g,f]", words("g", "a", "h"));
    });
    it("an arrow that a choice gives", () => {
      define("a:=7", "h(a):=g(1)+a");
      refused("g:=when(1>0,x->a*x,3)", words("g", "a", "h"));
    });
    it("an arrow longer than the bridge gives in a list", () => {
      define("a:=7", "h(a):=(L[0])(1)+a");
      refused(`L:=[x->a+${Array.from({ length: 600 }, (_, k) => `x^${k + 2}`).join("+")},2]`, words("L", "a", "h"));
    });
    it("in CAS, and across the two views", () => {
      for (const t of ["a:=7", "f(x):=a*x"]) expect(cas(t).result.ok).toBe(true);
      refused("h(a):=f(1)+a", words("f", "a", "h"), cas);
      refused("h(a):=f(1)+a", words("f", "a", "h"));
      refused("(a->f(1)+a) ▶ h", words("f", "a", "h"), cas);
    });
    it("after a relaunch, the callee not yet given to Giac (G83)", async () => {
      define("a:=7", "f(x):=a*x", "h(b):=f(1)+b");
      const again = await loadNodeGiac();
      const next = new EngineHost(again.giac, again.bridge);
      next.restore(log);
      expect(next.home("h(a):=f(1)+a", defaultHomeSettings).result).toMatchObject({ ok: false, display: words("f", "a", "h") });
      expect(next.home("f(x):=b*x", defaultHomeSettings).result).toMatchObject({ ok: false, display: words("f", "b", "h") });
      expect(next.home("h(3)", defaultHomeSettings).result.display).toBe("10");
    });
    it("a body past the bridge's tree of 2000 nodes", () => {
      define("a:=7", "f(x):=a*x");
      refused(`h(b,a):=f(1)+${Array.from({ length: 1500 }, (_, k) => `a^${k + 2}`).join("+")}`, words("f", "a", "h"));
    });
  });

  describe("allowed", () => {
    it("another parameter name", () => {
      define("a:=7", "f(x):=a*x", "h(b):=f(1)+b");
      shows("h(3)", "10");
    });
    it("a function reading its own parameter, passed on under the same name", () => {
      define("g(t):=2*t", "h(x):=g(x)", "g2(x):=x^2", "h2(x):=g2(x+1)+x");
      shows("h(3)", "6");
      shows("h2(3)", "19");
    });
    it("a recursion, and two functions that call each other", () => {
      define("r(n):=when(n<=1,1,n*r(n-1))", "even2(n):=when(n==0,1,odd2(n-1))", "odd2(n):=when(n==0,0,even2(n-1))");
      shows("r(5)", "120");
      shows("even2(4)", "1");
    });
    it("a sum's and a seq's index (they do not capture)", () => {
      define("a:=7", "f(x):=a*x", "s(n):=sum(f(1),a,1,n)", "v(n):=seq(f(1),a,1,n)");
      shows("s(3)", "21");
      shows("v(3)", "[7,7,7]");
    });
    it("a stored expression that holds the name: its value is not evaluated again", () => {
      expect(cas("w:=2*z").result.ok).toBe(true);
      define("h(z):=w+z");
      expect(cas("h(3)").result.text).toBe("2*z+3");
    });
    it("unapply that reads its own parameter, or a name whose number Giac puts in", () => {
      define("f:=unapply(x^2,x)", "h(x):=f(x)");
      shows("h(3)", "9");
      define("a:=7", "m(a):=g(1)+a", "g:=unapply(a*t,t)");
      shows("m(3)", "10");
      define("p(t):=q(1)+t", "q:=unapply(t*2,t)");
      shows("p(3)", "5");
    });
    it("arrows in a list that read their own parameters, and a list with one under each target", () => {
      define("a:=7", "h(a):=(L[0])(1)+a", "L:=[x->2*x,a->a+1]");
      shows("h(3)", "5");
      define("[u,v]:=[x->a*x,b->u(1)+b]");
      shows("v(3)", "10");
    });
    it("a list whose values call a function that reads the name", () => {
      define("a:=7", "f(x):=a*x", "h(a):=(L[0])+a", "L:=[f(1),2]", "M:=makelist(a->a^2,1,3)");
      shows("h(3)", "10");
    });
    it("a redefinition that takes the read away, then the definition", () => {
      define("a:=7", "f(x):=a*x");
      refused("h(a):=f(1)+a", words("f", "a", "h"));
      define("f(x):=2*x", "h(a):=f(1)+a");
      shows("h(3)", "5");
    });
    it("a definition apart from two stored ones that already do it, which a replay leaves", async () => {
      const e = (name: string, cmd: string): DefEntry => ({ name, kind: "fn", cmds: [cmd], preview: "", view: "home", time: 0 });
      host.restore([e("f", "f(x):=a*x"), e("h", "h(a):=f(1)+a")]);
      define("z(a):=a+1", "y(x):=f(x)");
      expect(host.byName.has("h")).toBe(true);
    });
  });

  it("a line that defines no function reads no stored function's tree", () => {
    define("a:=7", "f(x):=a*x");
    const seen: string[] = [];
    const parse = L.bridge.parse.bind(L.bridge);
    L.bridge.parse = (t) => (seen.push(t), parse(t));
    define("b:=5", "c:=a", "a:=8");
    expect(seen.filter((t) => t.includes("f"))).toEqual([]);
  });

  describe("a library file", () => {
    const lib = (...defs: string[]): string => `// n62 library ${LIBRARY_FORMAT.version}\n${defs.map((d) => `// d\n${d}\n`).join("\n")}`;
    const load = (text: string, replace = false) => importText(host, text, LIBRARY_FORMAT, log, replace).result;
    it("is refused with the definition's words", () => {
      define("a:=7", "f(x):=a*x");
      const r = load(lib("h(a):=f(1)+a"));
      expect(!r.ok && r.error).toBe(`line 3: h: ${words("f", "a", "h")}`);
    });
    it("two definitions of the file itself", () => {
      const r = load(lib("f(x):=a*x", "h(a):=f(1)+a"));
      expect(!r.ok && r.error).toBe(`line 6: h: ${words("f", "a", "h")}`);
    });
    it("one that replaces both functions is read as the file leaves them", () => {
      define("f(x):=2*x", "h(a):=f(1)+a");
      const r = load(lib("f(x):=a*x", "h(b):=f(1)+b"), true);
      if (!r.ok) throw new Error(r.error);
      log = r.log;
      const bad = load(lib("h(a):=f(1)+a", "f(x):=a*x+1"), true);
      expect(!bad.ok && bad.error).toBe(`line 6: f: ${words("f", "a", "h")}`);
    });
  });
});

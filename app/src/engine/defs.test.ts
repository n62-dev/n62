// SPDX-License-Identifier: GPL-3.0-or-later
// The definitions log (docs/04 6.2) and the helpers the engine uses to build it and to check evalf(e,n) (M4-6).
import { describe, expect, it } from "vitest";
import { applyDefChanges, MAX_DEFS, replayOrder, userNamesOf, type DefChange, type DefEntry } from "./defs.ts";
import { validDefs } from "./defsCheck.ts";
import { userArraysOf } from "../input/latex-to-giac.ts";
import { floatsAsEvalf } from "./homeEval.ts";
import { askedDigits, withAskedPrecision } from "./numeric.ts";
import { namesIn } from "./giacPrint.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";

const entry = (name: string, kind: DefEntry["kind"], cmd: string, extra: Partial<DefEntry> = {}): DefEntry => ({
  name,
  kind,
  cmds: [cmd],
  preview: "",
  view: "home",
  time: 0,
  ...extra,
});

describe("applyDefChanges", () => {
  it("keeps the last definition per name, at the end", () => {
    const log = applyDefChanges([], [{ set: entry("A", "var", "A:=(1)") }, { set: entry("B", "var", "B:=(2)") }, { set: entry("A", "var", "A:=(3)") }]);
    expect(log.map((e) => e.cmds[0])).toEqual(["B:=(2)", "A:=(3)"]);
  });
  it("a function and a variable of the same name replace each other; assume too", () => {
    const log = applyDefChanges([], [{ set: entry("f", "var", "f:=(1)") }, { set: entry("f", "fn", "f(x):=x") }, { set: entry("x", "assume", "assume(x>0)") }, { set: entry("x", "var", "x:=(5)") }]);
    expect(log.map((e) => `${e.name}:${e.kind}`)).toEqual(["f:fn", "x:var"]);
  });
  it("purge drops names but never the inputs kept as typed", () => {
    const log = applyDefChanges([], [{ set: entry("A", "var", "A:=(1)") }, { set: entry("", "other", "a,b:=1,2") }, { purge: ["A", "a"] }]);
    expect(log.map((e) => e.cmds[0])).toEqual(["a,b:=1,2"]);
  });
  it("inputs kept as typed are one entry per command", () => {
    const log = applyDefChanges([], [{ set: entry("", "other", "a,b:=1,2") }, { set: entry("", "other", "c,d:=1,2") }, { set: entry("", "other", "a,b:=1,2") }]);
    expect(log.map((e) => e.cmds[0])).toEqual(["c,d:=1,2", "a,b:=1,2"]);
  });
  it(`keeps at most ${MAX_DEFS} entries, dropping the oldest`, () => {
    const changes = Array.from({ length: MAX_DEFS + 3 }, (_, k) => ({ set: entry(`v${k}`, "var", `v${k}:=(${k})`) }));
    const log = applyDefChanges([], changes);
    expect(log).toHaveLength(MAX_DEFS);
    expect(log[0]!.name).toBe("v3");
  });
});

describe("replayOrder, validDefs, userNamesOf", () => {
  it("symbolic values go first, the rest keeps its order", () => {
    const log = [entry("A", "var", "A:=(5)"), entry("S", "var", "S:=(K*x+1)", { early: true }), entry("f", "fn", "f(x):=x")];
    expect(replayOrder(log).map((e) => e.name)).toEqual(["S", "A", "f"]);
  });
  it("stored data: entries with the right shape only", () => {
    const good = entry("A", "var", "A:=(5)", { facts: { exact: false, reliableDigits: 11, warn: "unaudited" } });
    expect(validDefs([good, { name: "B" }, { ...good, kind: "nope" }, { ...good, name: "1x" }, { ...good, facts: { reliableDigits: "x" } }, null])).toEqual([good]);
    expect(validDefs("junk")).toEqual([]);
  });
  it("G49: `inexact` facts are kept; any other value of it drops the entry", () => {
    const v = entry("A", "var", "A:=(66743/500000000000000)", { facts: { exact: false, reliableDigits: null, inexact: true } });
    expect(validDefs([v, { ...v, name: "B", facts: { reliableDigits: null, inexact: false } }])).toEqual([v]);
  });
  it("G49f1: a function keeps the facts it was built from", () => {
    const f = entry("q", "fn", "q(x):=x+899450126402", { facts: { exact: false, reliableDigits: null, warn: "unchecked", inexact: true } });
    expect(validDefs(JSON.parse(JSON.stringify([f])))).toEqual([{ ...f, shape: "function" }]); // R818: a function gets its shape as the log is read
  });
  it("G34: a variable keeps the angle mode it was stored in; a wrong or foreign one is dropped", () => {
    const v = entry("A", "var", "A:=(5)", { angle: "deg" });
    const f = entry("f", "fn", "f(x):=x");
    expect(validDefs([v, { ...entry("B", "var", "B:=(1)"), angle: "grad" }, { ...f, angle: "deg" }])).toEqual([v, entry("B", "var", "B:=(1)"), { ...f, shape: "function" }]); // R818: a function gets its shape as the log is read
  });
  it("Vars lists variables and functions, not assumptions or other inputs", () => {
    const log = [entry("A", "var", "A:=(5)"), entry("x", "assume", "assume(x>0)"), entry("f", "fn", "f(x):=x"), entry("", "other", "a,b:=1,2")];
    expect(userNamesOf(log).map((u) => `${u.name}:${u.kind}`)).toEqual(["A:var", "f:fn"]);
  });
});

describe("G507: a function keeps the line that defined it (src)", () => {
  const f = entry("f", "fn", "f(x):=a*x^2", { shape: "function" });
  const SRC = "f\\left(x\\right):=a\\cdot x^{2}";
  const read = (e: DefEntry) => validDefs(JSON.parse(JSON.stringify([e])))[0];
  it("a string src on a fn entry is kept", () => {
    expect(read({ ...f, src: SRC })?.src).toBe(SRC);
  });
  it("a var, an assume and an other entry drop it", () => {
    for (const kind of ["var", "assume", "other"] as const) expect(read(entry(kind === "other" ? "" : "A", kind, "A:=(5)", { src: SRC }))?.src, kind).toBeUndefined();
  });
  it("over 2000 characters it is dropped, not cut (R504: a cut line could parse as another function), and a non-string is dropped", () => {
    expect(read({ ...f, src: "x".repeat(2000) })?.src).toBe("x".repeat(2000));
    expect("src" in (read({ ...f, src: "x".repeat(2001) }) ?? {})).toBe(false);
    for (const bad of [5, null, { a: 1 }, ["x"], true]) expect("src" in (read({ ...f, src: bad as unknown as string }) ?? {}), JSON.stringify(bad)).toBe(false);
  });
  it("control: an entry without src reads as before", () => {
    expect(read(f)).toEqual(f);
  });
});

describe("R818: what a name holds", () => {
  const shapes = (log: DefEntry[]) => Object.fromEntries(userNamesOf(validDefs(JSON.parse(JSON.stringify(log)))).map((u) => [u.name, u.shape ?? null]));
  it("an entry with a shape lists it; a plain number, none", () => {
    const log = [entry("L", "var", "L:=(1)", { shape: "list", preview: "5" }), entry("a", "var", "a:=(5)", { preview: "5" })];
    expect(shapes(log)).toEqual({ L: "list", a: null });
  });
  it("an entry stored before R818 gets its shape when the log is read: from its preview, a function and a unit from the entry", () => {
    const log = [
      entry("L", "var", "L:=(1)", { preview: "{1,2}" }),
      entry("M", "var", "M:=(1)", { preview: "[[1,2],[3,4]]" }),
      entry("z", "var", "z:=(1)", { preview: "3+4i" }),
      entry("y", "var", "y:=(1)", { preview: "2.5i" }),
      entry("f", "fn", "f(x):=x", { preview: "done" }),
      entry("U", "var", "U:=(1)", { preview: "12", unit: { text: "m/s", dim: "m1s-1", slot: {} } }),
      entry("a", "var", "a:=(5)", { preview: "5" }),
      entry("s", "var", "s:=(1)", { preview: "sin(x)" }),
      entry("q", "var", "q:=(1)", { preview: "1/3" }),
    ];
    expect(shapes(log)).toEqual({ L: "list", M: "matrix", z: "complex", y: "complex", f: "function", U: "unit", a: null, s: null, q: null });
  });
  it("stored data: a known shape is kept, any other dropped", () => {
    const good = entry("L", "var", "L:=(1)", { shape: "list" });
    expect(validDefs([good, { ...good, name: "B", shape: "tensor" }, { ...good, name: "C", kind: "assume" }]).map((e) => e.shape)).toEqual(["list", undefined, undefined]);
  });
});

describe("R630: the stored values a bracket indexes (userArraysOf)", () => {
  const arrays = (log: DefEntry[]) => [...userArraysOf(userNamesOf(validDefs(JSON.parse(JSON.stringify(log)))))].sort();
  it("a stored list or matrix (R818's shape), or a vector shown in brackets; a number, a complex value or a function none", () => {
    const log = [
      entry("K", "var", "K:=(list[1,2])", { shape: "list", preview: "{1,2}" }),
      entry("M", "var", "M:=([[1,2,3],[4,5,6]])", { shape: "matrix", preview: "[[1,2,3],[4,5,6]]" }),
      entry("L", "var", "L:=([3/2,9/4,3])", { preview: "[1.5,2.25,3]" }),
      entry("a", "var", "a:=(5)", { preview: "5" }),
      entry("z", "var", "z:=(3+4*i)", { shape: "complex", preview: "3+4i" }),
      entry("f", "fn", "f(x):=[x,x]", { preview: "[x,x]" }),
    ];
    expect(arrays(log)).toEqual(["K", "L", "M"]);
  });
  it("an entry stored before R818 (no shape) is read from its preview as the log is read", () => {
    const log = [entry("K", "var", "K:=(list[1,2])", { preview: "{1,2}" }), entry("M", "var", "M:=([[1,2],[3,4]])", { preview: "[[1,2],[3,4]]" }), entry("b", "var", "b:=(7)", { preview: "7" })];
    expect(arrays(log)).toEqual(["K", "M"]);
  });
});

describe.skipIf(!giacAvailable())("R630: a stored list or matrix is indexed, real engine", () => {
  it("Home and CAS: a list and a matrix are, a number is not", async () => {
    const host = await nodeHost();
    let log: DefEntry[] = [];
    const run = (r: { defs: DefChange[] }) => (log = applyDefChanges(log, r.defs));
    run(host.home("L:=[1.5,2.25,3]", defaultHomeSettings));
    run(host.home("M:=[[1,2,3],[4,5,6]]", defaultHomeSettings));
    run(host.home("a:=5", defaultHomeSettings));
    run(host.cas("K:=list[1,2]", defaultCasSettings));
    run(host.cas("b:=7", defaultCasSettings));
    expect([...userArraysOf(userNamesOf(log))].sort()).toEqual(["K", "L", "M"]);
  });
});

describe("floatsAsEvalf", () => {
  it("floats come back with their digits in MPFR (at least 15), integers and names stay", () => {
    expect(floatsAsEvalf("[0.7468241328124270416001155918698308916810,2]")).toBe("[evalf((7468241328124270416001155918698308916810/10^40),40),2]");
    expect(floatsAsEvalf("0.123e401")).toBe("evalf((123*10^398),15)"); // a double literal would overflow
    expect(floatsAsEvalf("1.5*x+B2")).toBe("evalf((15/10^1),15)*x+B2");
  });
});

describe("evalf(e,n) in an input (decisions M4-6)", () => {
  it("withAskedPrecision rewrites the literal n of every evalf and approx, nested ones too", () => {
    expect(withAskedPrecision("evalf(pi,50)", (n) => n + 20)).toBe("evalf(pi,70)");
    expect(withAskedPrecision("1+approx(evalf(sqrt(2),20)*3, 30)-evalf(x)", (n) => n * 2)).toBe("1+approx(evalf(sqrt(2),40)*3,60)-evalf(x)");
    expect(withAskedPrecision('evalf(a,n)+"evalf(pi,5)"', () => 99)).toBe('evalf(a,n)+"evalf(pi,5)"');
    expect(withAskedPrecision("myevalf(pi,5)", () => 99)).toBe("myevalf(pi,5)");
  });
  it("askedDigits: only a lone evalf(e,n) or approx(e,n), 1 ≤ n ≤ 1000", () => {
    expect(askedDigits(" evalf(pi,50) ")).toBe(50);
    expect(askedDigits("approx(exp(1),30)")).toBe(30);
    expect(askedDigits("evalf(pi,50)+1")).toBeNull();
    expect(askedDigits("evalf(pi)")).toBeNull();
    expect(askedDigits("evalf(pi,5000)")).toBeNull();
    expect(askedDigits("evalf(pi,0)")).toBeNull();
  });
  it("namesIn: names that are not called, not exponents or strings", () => {
    expect(namesIn('B*2+f(x)-2e5+"C"+B_1', "typed")).toEqual(["B", "x", "B_1"]);
  });
});

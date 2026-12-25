// SPDX-License-Identifier: GPL-3.0-or-later
// G97 (backlog F69): a power, inverse or division of a non-square matrix is refused; a square matrix, a flat vector and
// the first power keep Giac's answer. Expected values are derived (the golden cases g97-* in home.yaml and precision.yaml).
import { engineGiac } from "./nodeGiac.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost, type GiacApi } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { defaultCasSettings } from "./types.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import { divisionRefusal, mayCombineLists, mayPowerMatrix, NO_BODIES, nonSquarePower, type Bodies } from "./nonsquare.ts";

describe("mayPowerMatrix", () => {
  it("needs an operator and a list or a name", () => {
    expect(mayPowerMatrix("[[5],[1]]^-1")).toBe(true);
    expect(mayPowerMatrix("A^2")).toBe(true);
    expect(mayPowerMatrix("inv(pasr_1)")).toBe(true);
    expect(mayPowerMatrix("1/3+2^64")).toBe(false);
    expect(mayPowerMatrix("sin(pi/6)")).toBe(false);
    expect(mayPowerMatrix("[1,2]+[3,4]")).toBe(false);
  });
});

describe("divisionRefusal", () => {
  // shapeCodes: n+1 a flat vector of n, LIST+n+1 a flat list, -(r*100000+c) an r by c matrix, -1 no matrix, 0 no list
  const m22 = -200002;
  it("G555: a list or matrix over a matrix, and operands of different size", () => {
    expect(divisionRefusal([m22, m22])).toBe("matrixOverMatrix");
    expect(divisionRefusal([-100003, m22])).toBe("matrixOverMatrix");
    expect(divisionRefusal([3, m22])).toBe("matrixOverMatrix");
    expect(divisionRefusal([1000000003, m22])).toBe("matrixOverMatrix");
    expect(divisionRefusal([4, m22])).toBe("lengthsDiffer");
    expect(divisionRefusal([m22, 4])).toBe("lengthsDiffer");
    expect(divisionRefusal([m22, 3])).toBe("lengthsDiffer");
    expect(divisionRefusal([3, 4])).toBe("lengthsDiffer");
    expect(divisionRefusal([-1, m22])).toBe("lengthsDiffer");
    expect(divisionRefusal([3, 3])).toBeNull();
    expect(divisionRefusal([0, m22])).toBeNull();
    expect(divisionRefusal([m22, 0])).toBeNull();
  });
});

describe("mayCombineLists", () => {
  it("needs an operator and a list, or a name that holds one", () => {
    expect(mayCombineLists("[1,2]+[3,4]", () => false)).toBe(true);
    expect(mayCombineLists("[1,2].*a", () => false)).toBe(true);
    expect(mayCombineLists("[1,2]./a", () => false)).toBe(true);
    expect(mayCombineLists("[1,2].^a", () => false)).toBe(true);
    expect(mayCombineLists("[1,2]/a", () => false)).toBe(false);
    expect(mayCombineLists("L+1", (n) => n === "L")).toBe(true);
    expect(mayCombineLists("a+b*2", () => false)).toBe(false);
    expect(mayCombineLists("sin(1)-2", () => false)).toBe(false);
    expect(mayCombineLists("mean([1,2])", () => false)).toBe(false);
  });
});

// G103 fix round 1 (audit 5): the walks read the tree through bridge-3 and define no name in Giac; on the branch before
// the fix they called our program pastree, which a user's pastree:=5 replaced, so both walks found nothing. Expected
// values: G97's refusal (g97-* golden cases) and F51's 1/(1/0) (novalue.ts).
describe.skipIf(!giacAvailable())("G103 the walks after a user's pastree:=5", () => {
  it("still refuses a non-square power and a division by zero", async () => {
    const host = await nodeHost();
    const home = (input: string) => host.home(input, defaultHomeSettings).result;
    expect(home("pastree:=5")).toMatchObject({ ok: true, display: "5" });
    expect(home("[[1,2,3]]^2")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("1/(1/0)")).toMatchObject({ ok: false, error: "divisionByZero" });
    expect(host.cas("pastree:=5", defaultCasSettings).result).toMatchObject({ ok: true });
    expect(host.cas("[[1,2,3]]^2", defaultCasSettings).result).toMatchObject({ ok: false, error: "notSquare" });
  });
});

describe.skipIf(!giacAvailable())("G97 on the real engine", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;

  it("refuses a stored non-square matrix to a power, and stores nothing", () => {
    expect(home("A:=[[5],[1]]")).toMatchObject({ ok: true });
    expect(home("A^2")).toMatchObject({ ok: false, error: "notSquare", display: "The matrix is not square" });
    expect(home("A^1")).toMatchObject({ ok: true, display: "[[5],[1]]" });
    expect(cas("B:=A^-1")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("B")).toMatchObject({ ok: true, text: "B" });
  });

  it("keeps a square matrix and a flat vector", () => {
    expect(cas("[[2,1],[1,-1]]^-1*[[5],[1]]")).toMatchObject({ ok: true, text: "[[2],[1]]" });
    expect(home("[1,2]^2")).toMatchObject({ ok: true, display: "5" });
  });
});

// G101 (backlog F74): the power sits in a called function's body. Source: derived (as G97's: f([[5],[1]]) is
// [[5],[1]]^-1, a power of a non-square matrix; f([[1,2],[3,4]]) is the inverse, Giac's own answer, as G97's square case).
describe.skipIf(!giacAvailable())("G101 a stored function's body", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;

  it("refuses f([[5],[1]]) for f(x):=x^-1 in CAS and Home", () => {
    expect(cas("f(x):=x^-1")).toMatchObject({ ok: true });
    expect(cas("f([[5],[1]])")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("f([[5],[1]])")).toMatchObject({ ok: false, error: "notSquare" });
  });

  it("refuses one level deeper, g(x):=f(x)", () => {
    expect(cas("g(x):=f(x)")).toMatchObject({ ok: true });
    expect(cas("g([[5],[1]])")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("g([[5],[1]])")).toMatchObject({ ok: false, error: "notSquare" });
  });

  it("keeps the inverse of a square matrix", () => {
    expect(cas("f([[1,2],[3,4]])")).toMatchObject({ ok: true, text: "[[-2,1],[3/2,-1/2]]" });
  });

  it("binds each parameter, and a stored x does not leak into the body", () => {
    expect(cas("h(x,y):=x^y")).toMatchObject({ ok: true });
    expect(cas("h([[5],[1]],2)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("h([[5],[1]],1)")).toMatchObject({ ok: true, text: "[[5],[1]]" });
    expect(cas("x:=3")).toMatchObject({ ok: true });
    expect(home("f([[5],[1]])")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("purge(x)")).toMatchObject({ ok: true });
  });

  // G101 fix 1: a local or a loop variable is no parameter; the body is not walked, so the global of the same name is
  // never read for it. Derived: inv([[1,2],[3,4]]) = [[-2,1],[3/2,-1/2]] (det -2); in the loop k is 1, so the matrix
// inverted is x = [[1,2],[3,4]] (the global k, 2, would pick [[1],[2]]).
  it("a local of the same name as a non-square global keeps the inverse", () => {
    expect(cas("y:=[[1],[2]]")).toMatchObject({ ok: true });
    expect(cas("p(x):={local y; y:=[[1,2],[3,4]]; return inv(y);}")).toMatchObject({ ok: true });
    expect(cas("p(5)")).toMatchObject({ ok: true, text: "[[-2,1],[3/2,-1/2]]" });
    expect(home("p(5)")).toMatchObject({ ok: true });
    expect(cas("purge(y)")).toMatchObject({ ok: true });
  });

  it("a loop variable is not read from the global of the same name", () => {
    expect(cas("k:=2")).toMatchObject({ ok: true });
    expect(cas("r(x):={local s,k; s:=0; for k from 1 to 1 do s:=inv(when(k==1,x,[[1],[2]])); od; return s;}")).toMatchObject({ ok: true });
    expect(cas("r([[1,2],[3,4]])")).toMatchObject({ ok: true, text: "[[-2,1],[3/2,-1/2]]" });
    expect(home("r([[1,2],[3,4]])")).toMatchObject({ ok: true });
    expect(cas("purge(k)")).toMatchObject({ ok: true });
  });
});

// G101f1 (backlog F84): bridge-2's tree writes both a/b and inv(M) as the head "/", and a body's heads are read also
// when the typed text has an operator of its own. Derived: A = [[5],[1]] is 2x1, so inv(A), 2/A (2·inv(A)) and A^2 are
// powers of a non-square matrix (G97); B = [[1,2],[3,4]] (det -2) has inv(B) = [[-2,1],[3/2,-1/2]], 2·inv(B) =
// [[-4,2],[3,-1]], and w(3) = 3^2 = 9.
describe.skipIf(!giacAvailable())("G101f1 a body's division, and a body next to a typed operator", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;

  it("refuses v(A) for v(M):=inv(M) and u(A) for u(M):=2/M, in Home and CAS", () => {
    expect(cas("A:=[[5],[1]]")).toMatchObject({ ok: true });
    expect(cas("v(M):=inv(M)")).toMatchObject({ ok: true });
    expect(cas("u(M):=2/M")).toMatchObject({ ok: true });
    expect(cas("v(A)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("v(A)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("u(A)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("u(A)")).toMatchObject({ ok: false, error: "notSquare" });
  });

  it("refuses w(A)+inv(B) for w(M):=M^2, in Home and CAS", () => {
    expect(cas("B:=[[1,2],[3,4]]")).toMatchObject({ ok: true });
    expect(cas("w(M):=M^2")).toMatchObject({ ok: true });
    expect(cas("w(A)+inv(B)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("w(A)+inv(B)")).toMatchObject({ ok: false, error: "notSquare" });
  });

  it("keeps v(B), u(B) and w(3)", () => {
    expect(cas("v(B)")).toMatchObject({ ok: true, text: "[[-2,1],[3/2,-1/2]]" });
    expect(cas("u(B)")).toMatchObject({ ok: true, text: "[[-4,2],[3,-1]]" });
    expect(cas("w(3)")).toMatchObject({ ok: true, text: "9" });
    expect(home("w(3)")).toMatchObject({ ok: true, display: "9" });
  });
});

// G101 fix 3: binding a call's arguments evaluates them again; not when that could take the walk past its budget.
describe.skipIf(!giacAvailable())("G101 the walk's time budget", () => {
  const known: Bodies = { reads: () => ["pasf"], of: (n) => (n === "pasf" ? { params: ["x"], reads: [], heads: ["program", "^"] } : undefined) };
  it("evaluates no argument once an evaluation could pass WALK_BUDGET_MS", async () => {
    const real = engineGiac(await loadNodeGiac());
    const calls: string[] = [];
    const spy = { ...real, eval: (t: string) => (calls.push(t), real.eval(t)) };
    real.eval("pasf(x):=x^-1");
    try {
      expect(nonSquarePower(spy, "pasf([[5],[1]])", "[[1/5],[1]]", true, () => false, 0, () => false, known)).toBe(true);
      calls.length = 0;
      expect(nonSquarePower(spy, "pasf([[5],[1]])", "[[1/5],[1]]", true, () => false, 501, () => false, known)).toBe(false);
      expect(calls.some((c) => c.includes("eval("))).toBe(false);
    } finally {
      real.eval("purge(pasf)");
    }
  });
});

describe.skipIf(!giacAvailable())("G97 in the Num table", () => {
  let host: EngineHost;
  const calls: string[] = [];
  beforeAll(async () => {
    const { giac: real, bridge } = await loadNodeGiac();
    const spy: GiacApi = {
      eval: (input) => {
        calls.push(input);
        return real.eval(input);
      },
      setPowLimit: (l) => real.setPowLimit(l),
      messages: () => real.messages(),
      clearMessages: () => real.clearMessages(),
    };
    host = new EngineHost(spy, bridge);
  });

  it("a table of x^2 has no shape walk: Giac printed no warning", () => {
    calls.length = 0;
    const t = host.table({ fns: ["x^2"], xs: ["1", "2", "3"] }, defaultHomeSettings);
    expect(t.map((row) => row[0]!.display)).toEqual(["1", "4", "9"]); // derived: 1², 2², 3²
    expect(calls.some((c) => c.includes("quote("))).toBe(false);
  });

  it("a table of a non-square matrix to the power x still refuses the cell", () => {
    const t = host.table({ fns: ["[[5],[1]]^x"], xs: ["2"] }, defaultHomeSettings);
    // a cell's error is the table's "engine"; its text keeps the reason
    expect(t[0]![0]).toMatchObject({ ok: false, display: "The matrix is not square" });
  });
});

// G171 (backlog F88): an input that runs once (it calls g, which stores) keeps G97's refusal for a part that calls
// nothing and reads nothing the run wrote, and is never `=` for a part it cannot evaluate. Source: derived (as G97's: A =
// [[1,2,3]] is 1x3, so A², A⁻¹ and 2/A have no value; g(M) and h(M) return M, so g(A)^2 is A^2; [[1,2],[3,4]]² =
// [[7,10],[15,22]] and 2² = 4). Each input runs once: cnt rises by 1.
describe.skipIf(!giacAvailable())("G171 a non-square power next to a call of a program that stores", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const cnt = (): number => Number(cas("cnt").text);
  const setup = () => {
    for (const d of ["cnt:=0", "g(M):={cnt:=cnt+1;return M;}", "h(M):=M", "A:=[[1,2,3]]"]) expect(cas(d)).toMatchObject({ ok: true });
  };

  it("guards: g(2)^2 = 4 exact, a square matrix kept, h([[1,2,3]])^2 refused", () => {
    setup();
    expect(home("g(2)^2")).toMatchObject({ ok: true, display: "4", approximate: false });
    expect(cnt()).toBe(1);
    expect(home("g([[1,2],[3,4]])^2")).toMatchObject({ ok: true, display: "[[7,10],[15,22]]" });
    expect(cas("g([[1,2],[3,4]])^2")).toMatchObject({ ok: true, text: "[[7,10],[15,22]]" });
    expect(home("h([[1,2,3]])^2")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("h([[1,2,3]])^2")).toMatchObject({ ok: false, error: "notSquare" });
  });

  it("refuses A^2+g(1) and h([[1,2,3]])^2+g(1), running each once", () => {
    setup();
    expect(home("A^2+g(1)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(1);
    expect(cas("A^2+g(1)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(2);
    expect(home("h([[1,2,3]])^2+g(1)")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(3);
  });

  it("refuses inv(g(A)) and 2/g(A) by the answer's shape, in Home and CAS", () => {
    setup();
    for (const [input, n] of [["inv(g(A))", 1], ["2/g(A)", 2], ["g(A)^3", 3]] as const) {
      expect(home(input)).toMatchObject({ ok: false, error: "notSquare" });
      expect(cnt()).toBe(2 * n - 1);
      expect(cas(input)).toMatchObject({ ok: false, error: "notSquare" });
      expect(cnt()).toBe(2 * n);
    }
  });

  it("g(A)^2 is ⚠, never = (Giac's 14 is a dot product; the warning cannot tell a flat vector)", () => {
    setup();
    const r = home("g(A)^2");
    expect(r).toMatchObject({ ok: true, display: "14", approximate: true, facts: { exact: false, warn: "unchecked", why: { once: true, squareUnchecked: true } } });
    expect(cnt()).toBe(1);
    expect(cas("g(A)^2")).toMatchObject({ ok: true, text: "14", approximate: true, facts: { warn: "unchecked", why: { once: true, squareUnchecked: true } } });
    expect(cnt()).toBe(2);
  });

  // fix round 1: a refused store keeps the name's earlier value in CAS as in Home (which stores only on success)
  it("a refused store keeps the earlier value: B:=5 then B:=inv(g(A)), and A:=inv(g(A))", () => {
    setup();
    expect(cas("B:=inv(g(A))")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(1);
    expect(cas("B")).toMatchObject({ ok: true, text: "B" });
    expect(cas("B:=5")).toMatchObject({ ok: true, text: "5" });
    expect(cas("B:=inv(g(A))")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("B")).toMatchObject({ ok: true, text: "5" });
    expect(home("B:=inv(g(A))")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("B")).toMatchObject({ ok: true, display: "5" });
    expect(cas("A:=inv(g(A))")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cas("A")).toMatchObject({ ok: true, text: "[[1,2,3]]" });
    expect(home("A^2")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(4);
  });

  // fix round 1: the answer's shape is read in Giac, not from its print; Giac's matrix type (tran gives one) prints
  // `matrix[[1,8,27]]` in CAS before G130's plain rows. Derived: T = tran([[1],[2],[3]]) = [[1,2,3]] is 1x3, so T^3 has
  // no value (G97).
  it("refuses g(T)^3 for T of Giac's matrix type, in Home and CAS", () => {
    setup();
    expect(cas("T:=tran([[1],[2],[3]])")).toMatchObject({ ok: true });
    expect(cas("g(T)^3")).toMatchObject({ ok: false, error: "notSquare" });
    expect(home("g(T)^3")).toMatchObject({ ok: false, error: "notSquare" });
    expect(cnt()).toBe(2);
  });
});

// G171 (F88): a candidate read as Giac prints the part, not as a string, so its call of g is seen and g is not run
// again. No input reaches this on phase-1 through the host (an input calling a program that stores ran once and was not
// walked), so the walk is called directly. Derived: g(A) is A = [[1,2,3]], 1x3; Giac's g(A)^2 is 14.
describe.skipIf(!giacAvailable())("G171 F88 the candidate filter", () => {
  it("does not evaluate a candidate that calls a function of the user's", async () => {
    const giac = engineGiac(await loadNodeGiac());
    giac.eval("pask:=0");
    giac.eval("pasg(M):={pask:=pask+1;return M;}");
    giac.eval("pasA:=[[1,2,3]]");
    try {
      expect(nonSquarePower(giac, "pasg(pasA)^2", "14", true, () => false, 0, (n) => n === "pasg", NO_BODIES)).toBe("unchecked");
      expect(giac.eval("pask").trim()).toBe("0");
      // the answer's shape decides only with the answer's name, read in Giac
      giac.eval("pasZ:=[[1,1/2,1/3]]");
      expect(nonSquarePower(giac, "inv(pasg(pasA))", "[[1,1/2,1/3]]", undefined, () => false, 0, (n) => n === "pasg", NO_BODIES)).toBe("unchecked");
      expect(nonSquarePower(giac, "inv(pasg(pasA))", "[[1,1/2,1/3]]", undefined, () => false, 0, (n) => n === "pasg", NO_BODIES, false, "pasZ")).toBe(true);
      expect(giac.eval("pask").trim()).toBe("0");
    } finally {
      giac.eval("purge(pask,pasg,pasA,pasZ)");
    }
  });

  // A program with a local has no known body (G101): its call in a candidate is not run again, so p(A)^2 is ⚠ (phase-1
  // ran it again through the string and refused); inv(p(A)) is still refused by the answer's shape.
  it("a candidate that calls a program with a local is ⚠ in Home and CAS", async () => {
    const { giac, bridge } = await loadNodeGiac();
    const host = new EngineHost(giac, bridge);
    expect(host.cas("A:=[[1,2,3]]", defaultCasSettings).result).toMatchObject({ ok: true });
    expect(host.cas("p(M):={local t; t:=M; return t;}", defaultCasSettings).result).toMatchObject({ ok: true });
    expect(host.home("p(A)^2", defaultHomeSettings).result).toMatchObject({ ok: true, display: "14", approximate: true, facts: { warn: "unchecked", why: { squareUnchecked: true } } });
    expect(host.cas("p(A)^2", defaultCasSettings).result).toMatchObject({ ok: true, text: "14", approximate: true, facts: { why: { squareUnchecked: true } } });
    expect(host.home("inv(p(A))", defaultHomeSettings).result).toMatchObject({ ok: false, error: "notSquare" });
  });
});

// G225 (F194): expected values by hand. dot and cross of flat vectors of different lengths are refused (Giac pads the short
// one with zeros); a matrix times a vector is no such pair, whatever their sizes.
describe.skipIf(!giacAvailable())("G225 dot and cross of different lengths", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const refused = { ok: false, error: "lengthsDiffer", display: "The sizes do not match" };

  it("refuses them typed, under Giac's other names, inside a larger input and as one list of two", () => {
    for (const input of ["dot([1,2],[3,4,5])", "dot(list[1,2],list[3,4,5])", "cross([1,2,3],[4,5])", "cross([1,2],[3,4,5])", "dotP([1,2],[3,4,5])", "dotprod([1,2],[3,4,5])", "scalar_product([1,2],[3,4,5])", "scalarProduct([1,2],[3,4,5])", "crossP([1,2,3],[4,5])", "crossproduct([1,2,3],[4,5])", "2*dot([1,2],[3,4,5])+1", "dot([[1,2],[3,4,5]])", "dot([x,y],[1,2,3])"]) {
      expect(home(input), input).toMatchObject(refused);
      expect(cas(input), input).toMatchObject({ ok: false, error: "lengthsDiffer" });
    }
    // the upper-case spellings reach the CAS view only (Home's parser refuses them, equal lengths too)
    expect(cas("DOT([1,2],[3,4,5])")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(cas("CROSS([1,2,3],[4,5])")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(cas("DOT([1,2],[3,4])")).toMatchObject({ ok: true, text: "11" });
  });

  it("reads stored vectors, and stores nothing when refused", () => {
    home("gu:=[1,2]");
    home("gv:=[3,4,5]");
    expect(home("dot(gu,gv)")).toMatchObject(refused);
    expect(home("gw:=dot(gu,gv)")).toMatchObject(refused);
    home("gl:=[[1,2],[3,4,5]]");
    expect(home("dot(gl)")).toMatchObject(refused);
    expect(cas("dot(gl)")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(home("gw")).toMatchObject({ ok: true, display: "gw" });
    expect(cas("gz:=cross(gv,gu)")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(cas("gz")).toMatchObject({ ok: true, text: "gz" });
  });

  it("walks into a stored function's body", () => {
    home("gd(a,b):=dot(a,b)");
    expect(home("gd([1,2],[3,4,5])")).toMatchObject(refused);
    expect(cas("gd([1,2],[3,4,5])")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(home("gd([1,2],[3,4])")).toMatchObject({ ok: true, display: "11" });
  });

  // Fix round 1 (audit): an operand that cannot be evaluated again leaves the lengths unknown, so ⚠ and never =; the why
  // line for the flag says "a matrix shape or vector length not checked" (whyLine.test.ts holds the text).
  it("an operand that cannot be evaluated again is ⚠ with the why, in Home and CAS", () => {
    const why = { squareUnchecked: true };
    expect(home("dot(randvector(3),[1,2,3])")).toMatchObject({ ok: true, facts: { exact: false, warn: "unchecked", why } });
    expect(cas("dot(randvector(3),[1,2,3])")).toMatchObject({ ok: true, facts: { warn: "unchecked", why } });
    expect(home("cross(randvector(3),[1,2,3])")).toMatchObject({ ok: true, facts: { exact: false, warn: "unchecked", why } });
    expect(home("dot(gs:=[1,2],[3,4])")).toMatchObject({ ok: true, display: "11", facts: { exact: false, warn: "unchecked", why } });
    expect(cas("dot(gt:=[1,2],[3,4])")).toMatchObject({ ok: true, text: "11", facts: { warn: "unchecked", why } });
  });

  it("keeps equal lengths and Giac's matrix forms", () => {
    expect(home("dot([1,2],[3,4])")).toMatchObject({ ok: true, display: "11" });
    expect(home("cross([1,2],[3,4])")).toMatchObject({ ok: true, display: "[0,0,-2]" });
    // G225f1: a matrix operand is not a vector
    expect(home("dot([[1,2,3],[4,5,6]],[1,2,3])")).toMatchObject({ ok: false, error: "vectorsOnly" });
    expect(cas("dot([[1,2,3],[4,5,6]],[1,2,3])")).toMatchObject({ ok: false, error: "vectorsOnly" });
    // a name is no vector: Giac's symbolic dot stays
    expect(home("dot(gfree,[1,2,3])")).toMatchObject({ ok: true });
  });
});

// G225f1 (pass 119): expected values by hand (the g225f1-* golden cases hold the full list); here what the goldens cannot
// say: a refused store stores nothing, the unchecked mark, and that an input with no list makes no walk.
describe.skipIf(!giacAvailable())("G225f1 operands of different shape", () => {
  let host: EngineHost;
  let quotes = 0;
  // G225f2: the eval calls of the walk: its candidates (they read pasq) and its purge
  let walkEvals = 0;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    const spy = new Proxy(bridge, {
      get(t, k, r) {
        if (k !== "value") return Reflect.get(t, k, r);
        return (text: string, p: readonly number[], tree?: boolean) => {
          if (text.startsWith("pasq:=")) quotes++;
          return t.value(text, p, tree);
        };
      },
    });
    const evals = new Proxy(giac, {
      get(t, k, r) {
        if (k !== "eval") return Reflect.get(t, k, r);
        return (text: string) => {
          if (text.includes("pasq")) walkEvals++;
          return t.eval(text);
        };
      },
    });
    host = new EngineHost(evals, spy);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const differ = { ok: false, error: "lengthsDiffer", display: "The sizes do not match" };

  it("refuses a sum and a product of stored names, and a refused store stores nothing", () => {
    home("su:=[1,2]");
    home("sv:=[3,4,5]");
    expect(home("su+sv")).toMatchObject(differ);
    expect(home("su*sv")).toMatchObject(differ);
    expect(home("sw:=su+sv")).toMatchObject(differ);
    expect(home("sw")).toMatchObject({ ok: true, display: "sw" });
    expect(cas("sy:=su*sv")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(cas("sy")).toMatchObject({ ok: true, text: "sy" });
    // a matrix operand of dot, stored
    home("sm:=[[1,2],[3,4]]");
    expect(home("dot(sm,sv)")).toMatchObject({ ok: false, error: "vectorsOnly", display: "Dot and cross take two vectors" });
    expect(cas("dot(sm,su)")).toMatchObject({ ok: false, error: "vectorsOnly" });
  });

  // G352: a matrix times a list scales row k by element k (R80); a list of another length than the row count drops or
  // keeps rows, a value with no meaning. Kept: [[1,2,3],[4,5,6]]*list[1,2] = [[1,2,3],[8,10,12]] by hand.
  it("refuses stored names of a matrix times a list of another length, and stores nothing", () => {
    home("gm:=[[1,2,3],[4,5,6]]");
    home("gl:=list[1,2,3]");
    home("gk:=list[1,2]");
    expect(home("gm*gl")).toMatchObject(differ);
    expect(home("gr:=gm*gl")).toMatchObject(differ);
    expect(home("gr")).toMatchObject({ ok: true, display: "gr" });
    expect(cas("gs:=gm*gl")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(cas("gs")).toMatchObject({ ok: true, text: "gs" });
    expect(home("gm.*gk")).toMatchObject(differ);
    expect(home("gm*gk")).toMatchObject({ ok: true, display: "[[1,2,3],[8,10,12]]" });
  });

  it("walks a stored function's body whose list only the body or an argument holds", () => {
    home("sb(p,q):=p*q");
    expect(home("sb([1,2],[3,4,5])")).toMatchObject(differ);
    expect(cas("sb([1,2],[3,4,5])")).toMatchObject({ ok: false, error: "lengthsDiffer" });
    expect(home("sb([1,2],[3,4])")).toMatchObject({ ok: true, display: "11" });
    home("sk(p):=p+[1,2,3]");
    expect(home("sk(su)")).toMatchObject(differ);
  });

  // G555 (F306): Giac's `/` of two lists is element by element; a list or matrix over a matrix is refused, operands of
  // different size get the shapes refusal. Kept: [1,2]/[3,4] = [1/3,1/2] and 2/[[1,2],[3,4]] = [[-4,2],[3,-1]] by hand.
  it("G555 refuses a body's division of a matrix by a matrix and of different sizes, and stores nothing", () => {
    const over = { ok: false, error: "matrixOverMatrix" };
    home("dva:=[[1,2],[3,4]]");
    home("dvb:=[[2,0],[0,4]]");
    expect(home("dva/dvb")).toMatchObject(over);
    expect(home("dvr:=dva/dvb")).toMatchObject(over);
    expect(home("dvr")).toMatchObject({ ok: true, display: "dvr" });
    expect(cas("dvs:=dva/dvb")).toMatchObject(over);
    expect(cas("dvs")).toMatchObject({ ok: true, text: "dvs" });
    home("dv(p,q):=p/q");
    expect(home("dv(dva,dvb)")).toMatchObject(over);
    expect(cas("dv(dva,dvb)")).toMatchObject(over);
    expect(home("dv([1,2],[3,4,5])")).toMatchObject(differ);
    expect(home("dv([1,2],[3,4])")).toMatchObject({ ok: true, display: "[0.333333333333,0.5]" });
    expect(home("dv(2,dva)")).toMatchObject({ ok: true, display: "[[-4,2],[3,-1]]" });
  });

  it("an operand that cannot be evaluated again is ⚠, in Home and CAS", () => {
    const why = { squareUnchecked: true };
    expect(home("[1,2,3]+randvector(3)")).toMatchObject({ ok: true, facts: { exact: false, warn: "unchecked", why } });
    expect(cas("[1,2,3]*randvector(3)")).toMatchObject({ ok: true, facts: { warn: "unchecked", why } });
  });

  it("keeps a coefficient vector and a stored polynomial, read from its value", () => {
    home("pp:=symb2poly(x+2)");
    home("pq:=symb2poly(x^2+1)");
    expect(home("pp+pq")).toMatchObject({ ok: true, display: "poly1[1,1,3]" });
    expect(home("symb2poly(x+2)+symb2poly(x^2+1)")).toMatchObject({ ok: true, display: "poly1[1,1,3]" });
    expect(cas("pp+pq")).toMatchObject({ ok: true, text: "poly1[1,1,3]" });
  });

  // G225f2 fix round 1, probed: Giac cuts `.*` of its matrix type (`matrix[…]`) to the smaller shape and pads operands that
  // only evaluate to flat lists; `+` of its matrix type is its own "Invalid dimension" error, named as the plain rows' refusal.
  // Expected values: pass 119's refusal; the sums by hand (identity plus zero).
  const kept = "[[1,0],[0,1]]";
  const differCas = { ok: false, error: "lengthsDiffer" };
  it("refuses stored values of Giac's matrix type of different shape, keeps equal shapes, in Home and CAS", () => {
    cas("ma:=idn(2)");
    cas("mb:=zeros(2,3)");
    cas("mc:=zeros(2,2)");
    expect(home("ma.*mb")).toMatchObject(differ);
    expect(cas("ma.*mb")).toMatchObject(differCas);
    expect(home("ma+mb")).toMatchObject(differ);
    expect(cas("ma+mb")).toMatchObject(differCas);
    expect(home("ma+mc")).toMatchObject({ ok: true, display: kept });
    expect(cas("ma+mc")).toMatchObject({ ok: true, text: kept });
    // a refused store stores nothing
    expect(home("md:=ma.*mb")).toMatchObject(differ);
    expect(home("md")).toMatchObject({ ok: true, display: "md" });
    expect(cas("me:=ma.*mb")).toMatchObject(differCas);
    expect(cas("me")).toMatchObject({ ok: true, text: "me" });
    // what only the table's reading of `matrix[` decides. The store that reads its own name runs guarded (the walk may read
    // the name), and a body's operands are walked only when a list is in play; Giac's cut value otherwise
    cas("mi:=idn(2)");
    expect(cas("mi:=mi.*mb")).toMatchObject(differCas);
    expect(cas("mi")).toMatchObject({ ok: true, text: kept });
    home("mp(p,q):=p.*q");
    expect(home("mp(ma,mb)")).toMatchObject(differ);
    expect(cas("mp(ma,mb)")).toMatchObject(differCas);
  });

  it("refuses operands that only evaluate to lists, and a refused store stores nothing, in Home and CAS", () => {
    for (const input of ["idn(2)+zeros(2,3)", "idn(2).*zeros(2,3)", "col(idn(2),0)+col(zeros(3,3),0)"]) {
      expect(home(input), input).toMatchObject(differ);
      expect(cas(input), input).toMatchObject(differCas);
    }
    expect(home("idn(2)+zeros(2,2)")).toMatchObject({ ok: true, display: kept });
    expect(cas("idn(2)+zeros(2,2)")).toMatchObject({ ok: true, text: kept });
    expect(home("idn(2)*zeros(2,3)")).toMatchObject({ ok: true, display: "[[0,0,0],[0,0,0]]" });
    expect(home("mf:=idn(2).*zeros(2,3)")).toMatchObject(differ);
    expect(home("mf")).toMatchObject({ ok: true, display: "mf" });
    expect(cas("mg:=idn(2).*zeros(2,3)")).toMatchObject(differCas);
    expect(cas("mg")).toMatchObject({ ok: true, text: "mg" });
    expect(cas("mh:=idn(2)+zeros(2,3)")).toMatchObject(differCas);
    expect(cas("mh")).toMatchObject({ ok: true, text: "mh" });
    // random operands are not evaluated again, so the answer cannot be called checked
    expect(home("randvector(2)+randvector(3)")).toMatchObject({ ok: true, facts: { exact: false, warn: "unchecked" } });
    expect(cas("randvector(2)+randvector(3)")).toMatchObject({ ok: true, facts: { warn: "unchecked" } });
  });

  it("an input with no list makes no walk (G52, the calls-home budget)", () => {
    home("sn:=5");
    home("sf(p):=p+2");
    quotes = 0;
    for (const input of ["1+2*3", "sin(1)-2", "sn+1", "sn*sn", "sf(3)+1"]) expect(home(input).ok, input).toBe(true);
    expect(cas("1+2").ok).toBe(true);
    // G225f2 fix round 1: calls in the text and an operator, but no list in the result
    for (const input of ["abs(-2)+1", "max(1,2)*3"]) expect(home(input).ok, input).toBe(true);
    expect(quotes).toBe(0);
    expect(home("[1,2]+[3,4]")).toMatchObject({ ok: true, display: "[4,6]" });
    expect(quotes).toBe(1);
    // G225f2: a chip counts only when its value is a list. Expected values derived (2.5+1, 2.5+0.25, the sum by position)
    // and from G225f1's refusals.
    const chip = (value: string) => ({ value, reliableDigits: null, exact: false });
    const held = (input: string, ...values: string[]) => host.home(input, defaultHomeSettings, undefined, Object.fromEntries(values.map((v, k) => [String(k), chip(v)]))).result;
    quotes = 0;
    walkEvals = 0;
    expect(held("pasr_0+1", "2.5")).toMatchObject({ ok: true, display: "3.5" });
    expect(held("pasr_0+pasr_1", "2.5", "0.25")).toMatchObject({ ok: true, display: "2.75" });
    expect(quotes).toBe(0);
    expect(walkEvals).toBe(0);
    expect(held("pasr_0+pasr_1", "[1.5,2.5]", "[1.5,2.5,3.5]")).toMatchObject(differ);
    expect(quotes).toBe(1);
    expect(held("pasr_0+pasr_1", "list[1.5,2.5]", "list[1.5,2.5,3.5]")).toMatchObject(differ);
    expect(held("pasr_0+pasr_1", "[1.5,2.5]", "[0.5,0.5]")).toMatchObject({ ok: true, display: "[2,3]" });
    const m22 = "[[1.5,2.5],[3.5,4.5]]";
    expect(held("pasr_0+pasr_1", m22, "[[1.5,2.5,3.5],[4.5,5.5,6.5]]")).toMatchObject(differ);
    expect(held("dot(pasr_0,pasr_1)", m22, "[1.5,2.5]")).toMatchObject({ ok: false, error: "vectorsOnly" });
    expect(held("pasr_0+pasr_1", m22, m22)).toMatchObject({ ok: true });
  });
});

// G913 (backlog F593): a non-square matrix has no determinant and Giac pads it (det of a 3x2 showed 0, of a 2x3 -3), so it
// is refused as inv is; a matrix product whose sizes Giac calls invalid says the sizes do not match, as + and - do.
// Source: derived (det [[1,2],[3,4]] = 1·4-2·3 = -2; det [[1,2,3],[4,5,6],[7,8,10]] = 2+4-9 = -3; [[1,2]]·[[3],[4]] = 11).
describe.skipIf(!giacAvailable())("G913 det of a non-square matrix, and a product of sizes that do not match", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;
  const cas = (input: string) => host.cas(input, defaultCasSettings).result;
  const notSquare = { ok: false, error: "notSquare" };
  const sizes = { ok: false, error: "lengthsDiffer" };

  it.each([
    "det([[1,2],[3,4],[5,6]])",
    "det([[1,2,3],[4,5,6]])",
    "det([[1,2]])",
    "det([1,2],[3,4],[5,6])",
    "det([[1,2,3],[4,5,6]],lagrange)",
    "Det([[1,2],[3,4],[5,6]])",
    "det(list[list[1,2],list[3,4],list[5,6]])",
    "det([[1,2],[3,4],[5,6]])+1",
  ])("refuses %s, in Home and CAS", (input) => {
    expect(home(input)).toMatchObject(notSquare);
    expect(cas(input)).toMatchObject(notSquare);
  });

  // Home answers any DET(…) with a syntax error, a square one too; CAS computes it
  it("refuses DET in CAS, its name for det", () => {
    expect(cas("DET([[1,2],[3,4],[5,6]])")).toMatchObject(notSquare);
  });

  it("refuses a stored 2x3 and a stored 2x3 result, stores nothing, and walks a body", () => {
    expect(cas("M:=[[1,2,3],[4,5,6]]")).toMatchObject({ ok: true });
    for (const input of ["det(M)", "det(M*1)", "gdet:=det(M)"]) {
      expect(home(input)).toMatchObject(notSquare);
      expect(cas(input)).toMatchObject(notSquare);
    }
    expect(cas("gdet")).toMatchObject({ ok: true, text: "gdet" });
    expect(cas("dt(X):=det(X)")).toMatchObject({ ok: true });
    expect(home("dt(M)")).toMatchObject(notSquare);
    expect(cas("dt(M)")).toMatchObject(notSquare);
    expect(cas("dt([[1,2],[3,4]])")).toMatchObject({ ok: true, text: "-2" });
  });

  it("refuses det of Ans when Ans is a 2x3 result", () => {
    const value = home("[[1,2,3],[4,5,6]]").exact!;
    const input = latexToGiac("\\operatorname{det}\\left(\\ans\\right)", { chips: { ans: { value, exact: true } } });
    expect(home(input)).toMatchObject(notSquare);
    expect(cas(input)).toMatchObject(notSquare);
  });

  it("keeps the determinant of a square matrix", () => {
    expect(cas("N:=[[1,2],[3,4]]")).toMatchObject({ ok: true });
    for (const [input, value] of [
      ["det([[1,2],[3,4]])", "-2"],
      ["det([[1,2,3],[4,5,6],[7,8,10]])", "-3"],
      ["det([1,2],[3,4])", "-2"],
      ["det([[1,2],[3,4]],lagrange)", "-2"],
      ["det(N)", "-2"],
    ] as const) {
      expect(home(input)).toMatchObject({ ok: true, display: value, approximate: false });
      expect(cas(input)).toMatchObject({ ok: true, text: value });
    }
  });

  it.each([
    "[[1,2]]*[[3,4]]",
    "[[1,2],[3,4]]*[[1,2]]",
    "[[1],[2]]*[[1],[2]]",
    "[[1,2]]*[1,2,3]",
    "idn(2)*idn(3)",
    "[[1,2]]*[[3],[4]]*[[1,2],[3,4]]",
    "gprod:=[[1,2]]*[[3,4]]",
  ])("says the sizes do not match for %s, in Home and CAS", (input) => {
    expect(home(input)).toMatchObject(sizes);
    expect(cas(input)).toMatchObject(sizes);
  });

  it("keeps a product whose sizes match, and Giac's elementwise product of { } lists", () => {
    expect(home("[[1,2]]*[[3],[4]]")).toMatchObject({ ok: true, display: "[[11]]" });
    expect(cas("[[1,2]]*[[3],[4]]")).toMatchObject({ ok: true, text: "[[11]]" });
    expect(cas("[[1,2],[3,4]]*[5,6]")).toMatchObject({ ok: true, text: "[17,39]" });
    expect(cas("list[list[1,2]]*list[list[3,4]]")).toMatchObject({ ok: true });
  });
});

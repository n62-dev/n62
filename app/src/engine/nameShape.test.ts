// SPDX-License-Identifier: GPL-3.0-or-later
// R818: a stored name records what it holds (defs.ts NameShape), read from the engine's answer when it is stored, against the
// real Giac build (skipped when no build is found; see nodeGiac.ts).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { applyDefChanges, userNamesOf, type DefEntry } from "./defs.ts";
import { shapeOfEntry, validDefs } from "./defsCheck.ts";
import { giacAvailable, loadNodeGiac } from "./nodeGiac.ts";

describe.skipIf(!giacAvailable())("a stored name records its shape (R818)", () => {
  let host: EngineHost;
  let log: DefEntry[] = [];
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  const home = (i: string, chips?: Parameters<EngineHost["home"]>[3]) => {
    const out = host.home(i, defaultHomeSettings, undefined, chips);
    log = applyDefChanges(log, out.defs);
    return out.result;
  };
  const shape = (n: string) => log.find((e) => e.name === n)?.shape;

  it("a list, a matrix, a complex number and a function carry their shape; a plain number none", () => {
    home("L:=list[1,2]");
    home("M:=[[1,2],[3,4]]");
    home("z:=3+4*i");
    home("f(x):=x^2");
    home("a:=5");
    home("b:=2.5");
    expect([shape("L"), shape("M"), shape("z"), shape("f"), shape("a"), shape("b")]).toEqual(["list", "matrix", "complex", "function", undefined, undefined]);
  });

  it("a vector is not a list, a list of lists is, an exact complex number Giac holds symbolically is complex, a real surd is not", () => {
    home("v:=[1,2]");
    home("N:=list[list[1,2],list[3,4]]");
    home("zs:=sqrt(2)+i");
    home("zq:=(1+i)/sqrt(2)");
    home("r:=sqrt(2)");
    home("x1:=x+i");
    expect([shape("v"), shape("N"), shape("zs"), shape("zq"), shape("r"), shape("x1")]).toEqual([undefined, "list", "complex", "complex", undefined, undefined]);
  });

  it("the shape a fresh store records is the one the old-log fallback reads from the same entry's preview", () => {
    for (const n of ["L", "M", "z", "f", "a", "b", "v", "N", "zs", "zq", "r"]) {
      const e = log.find((x) => x.name === n) as DefEntry;
      expect([n, shapeOfEntry(e.kind, false, e.preview)]).toEqual([n, e.shape]);
    }
  });

  it("a name stored again as a number loses the shape it had", () => {
    home("W:=list[1,2]");
    expect(shape("W")).toBe("list");
    home("W:=7");
    expect(shape("W")).toBeUndefined();
  });

  it("a unit chip's store: unit; the log keeps it, the names list it (a backup restores the tags)", () => {
    const unit = { text: "N", dim: "kg1m1s-2", slot: { tokens: [{ unit: "N" }] } };
    home("F:=pasr_1", { "1": { value: "68670/100", exact: true, reliableDigits: null, unit } });
    expect(shape("F")).toBe("unit");
    const back = validDefs(JSON.parse(JSON.stringify(log)));
    expect(Object.fromEntries(userNamesOf(back).map((u) => [u.name, u.shape ?? null]))).toMatchObject({ L: "list", M: "matrix", z: "complex", f: "function", a: null, F: "unit" });
  });
});

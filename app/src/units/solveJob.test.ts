// SPDX-License-Identifier: GPL-3.0-or-later
// G500 (S45, docs/archive/r-solveunits.md): Solve's unit job builder on the real engine (skipped without a build, see
// nodeGiac.ts), on a hand-made slice of Find's table. The requests are written as the units-mode parser writes them
// (`X*(2*pasu1)=6*pasu2`, tools/probes/solve-units.ts part 1). Expected dimensions and factors are derived (exact).
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings } from "../engine/homeEval.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import type { IndexItem } from "../find/types.ts";
import { shownUnits, slotFactor } from "./build.ts";
import { factorTable } from "./factors.ts";
import { answerUnit, factorOf, solveJob, solveUnitErrorText, type SolveJob, type SolveJobInput } from "./solveJob.ts";
import type { SolveUnitError, UnitDims, UnitSlot, UnitToken } from "./types.ts";

const item = (kind: string, id: string, x: Record<string, unknown>): IndexItem =>
  ({ id: `${kind}:${id}`, kind, names: [id], title: id, tier: 0, insert: "", ...x }) as unknown as IndexItem;
const unit = (id: string, dim: string, si: string, symbol = id): IndexItem => item("unit", id, { dim, si, names: [symbol] });
const TABLE = factorTable([
  unit("m", "m1", "1"), unit("s", "s1", "1"), unit("h", "s1", "3600"), unit("kg", "kg1", "1"), unit("K", "K1", "1"),
  unit("J", "kg1m2s-2", "1"), unit("N", "kg1m1s-2", "1"), unit("W", "kg1m2s-3", "1"), unit("var", "kg1m2s-3", "1"),
  unit("C", "s1A1", "1"), unit("F", "kg-1m-2s4A2", "1"), unit("deg", "rad1", "pi/180", "°"), unit("rad", "rad1", "1"),
  unit("oC", "K1", "1+5463/20", "°C"), unit("oF", "K1", "5/9+45967/180", "°F"),
  item("unit", "dB", { dim: "" }),
  item("pfx", "k", { si: "1000" }), item("pfx", "p", { si: "1/1000000000000" }),
  item("const", "G", { value: "6.67430E-11", unc: "1.5E-15", dim: "kg-1m3s-2" }),
  item("const", "g0", { value: "9.80665", dim: "m1s-2" }),
]);

/** A slot of tokens written "m", "k:m", "m^2"; a "/" starts the part below the ÷. */
function slot(text: string): UnitSlot {
  const [up, down] = text.split("/");
  const tokens = (t: string): UnitToken[] =>
    t.split(" ").filter(Boolean).map((w) => {
      const [head, power] = w.split("^") as [string, string?];
      const [a, b] = head.split(":") as [string, string?];
      return { ...(b ? { prefix: a, unit: b } : { unit: a }), ...(power ? { power } : {}) };
    });
  const [n, d] = [tokens(up!), tokens(down ?? "")];
  return d.length ? { tokens: [...n, ...d], per: n.length } : { tokens: n };
}
const eq = (formula: string, ...slots: string[]) => ({ formula, slots: slots.map(slot) });
const at = (name: string, guess = "1", unitText?: string) => ({ name, guess, ...(unitText ? { slot: slot(unitText) } : {}) });
/** A known with a unit that no equation reads: it makes a request a unit request. */
const UNUSED = { name: "L0", value: "1", slot: slot("m") };

function ok(r: SolveJob | SolveUnitError): SolveJob {
  if ("error" in r) throw new Error(JSON.stringify(r));
  return r;
}

describe.skipIf(!giacAvailable)("solveJob (G500)", () => {
  let host: EngineHost;
  let calls = 0;
  const engine = {
    unitDims: (equations: string[], unknowns: string[]): Promise<UnitDims> => {
      calls++;
      return Promise.resolve(host.unitDims(equations, unknowns));
    },
  };
  const job = (input: SolveJobInput) => solveJob(input, TABLE, engine);
  beforeAll(async () => {
    const { giac, bridge } = await loadNodeGiac();
    host = new EngineHost(giac, bridge);
  });
  beforeEach(() => {
    calls = 0;
  });

  describe("the probe's eight cases: the fits", () => {
    const rows: [string, SolveJobInput, string[]][] = [
      ["X·(2 s) = 6 m", { equations: [eq("X*(2*pasu1)=6*pasu2", "s", "m")], targets: [at("X")] }, ["m1s-1"]],
      ["X² = 9 m²", { equations: [eq("X^2=9*pasu1", "m^2")], targets: [at("X")] }, ["m1"]],
      ["X + 3 m = 5 m", { equations: [eq("X+3*pasu1=5*pasu2", "m", "m")], targets: [at("X")] }, ["m1"]],
      ["½·m·X² = 8 J", { equations: [eq("1/2*M*X^2=8*pasu1", "J")], knowns: [{ name: "M", value: "1", slot: slot("kg") }], targets: [at("X")] }, ["m1s-1"]],
      ["X·Y = 6 m², X − Y = 1 m", { equations: [eq("X*Y=6*pasu1", "m^2"), eq("X-Y=1*pasu1", "m")], targets: [at("X"), at("Y")] }, ["m1", "m1"]],
      ["exp(X) = 2: X is a pure number", { equations: [eq("exp(X)=2")], knowns: [UNUSED], targets: [at("X")] }, [""]],
    ];
    it.each(rows)("%s", async (_, input, dims) => {
      expect(ok(await job(input)).units.map((u) => u.dimension)).toEqual(dims);
    });
  });

  describe("the refusals, with their words", () => {
    const rows: [string, SolveJobInput, SolveUnitError, string][] = [
      ["X + 3 m = 5 s", { equations: [eq("X+3*pasu1=5*pasu2", "m", "s")], targets: [at("X")] }, { error: "dimension", eq: 1, dims: ["L", "T"] }, "Units don't match in E1: L vs T"],
      ["X² + X = 4 m²", { equations: [eq("X^2+X=4*pasu1", "m^2")], targets: [at("X")] }, { error: "nofit", eq: 1, name: "X" }, "No unit of X fits E1"],
      ["2·X = X", { equations: [eq("2*X=X")], knowns: [UNUSED], targets: [at("X")] }, { error: "unfixed", name: "X" }, "E1 does not fix the unit of X: give X a unit in its row"],
      ["exp(X/(2·m))", { equations: [eq("exp(X/(2*pasu1))=2", "m")], targets: [at("X")] }, { error: "inside", name: "X", fn: "exp" }, "X sits inside exp(): give X a unit in its row"],
      ["sin(X·2 s)", { equations: [eq("sin(pasdeg*(X*(2*pasu1)))=1/2", "s")], targets: [at("X")] }, { error: "inside", name: "X", fn: "sin" }, "X sits inside sin(): give X a unit in its row"],
      ["a system that leaves both open", { equations: [eq("X*Y=6*pasu1", "m^2"), eq("2*X*Y=12*pasu1", "m^2")], targets: [at("X"), at("Y")] }, { error: "unfixed", name: "X", system: true }, "The equations do not fix the unit of X: give X a unit in its row"],
      ["the second equation", { equations: [eq("X=3*pasu1", "m"), eq("X+Y=Y+2*pasu1", "s")], targets: [at("X"), at("Y")] }, { error: "nofit", eq: 2, name: "X" }, "No unit of X fits E2"],
      ["a term worth 0 keeps its unit", { equations: [eq("X+0*pasu1=5*pasu2", "m", "s")], targets: [at("X")] }, { error: "dimension", eq: 1, dims: ["L", "T"] }, "Units don't match in E1: L vs T"],
      ["two terms that cancel keep theirs", { equations: [eq("X+3*pasu1-3*pasu1=5*pasu2", "m", "s")], targets: [at("X")] }, { error: "dimension", eq: 1, dims: ["L", "T"] }, "Units don't match in E1: L vs T"],
      ["a pure number beside a length", { equations: [eq("X+3*pasu1=5", "m")], targets: [at("X")] }, { error: "dimension", eq: 1, dims: ["L", "1"] }, "Units don't match in E1: L vs a pure number"],
      ["a slot on X that does not fit", { equations: [eq("X+3*pasu1=5*pasu2", "m", "m")], targets: [at("X", "1", "s")] }, { error: "dimension", eq: 1, dims: ["L", "T"] }, "Units don't match in E1: L vs T"],
      ["a function of a length, X given", { equations: [eq("X=ln(3*pasu1)", "m")], targets: [at("X")] }, { error: "unit", eq: 1, why: { error: "function" } }, "A function takes a pure number (sin, cos and tan also an angle)"],
      ["max of a length and a time", { equations: [eq("X=max(3*pasu1,2*pasu2)", "m", "s")], targets: [at("X")] }, { error: "dimension", eq: 1, dims: ["L", "T"] }, "Units don't match in E1: L vs T"],
      ["W + var", { equations: [eq("X=3*pasu1+4*pasu2", "k:W", "k:var")], targets: [at("X")] }, { error: "unit", eq: 1, why: { error: "power" } }, "VA, var and W differ by the power factor"],
      ["X in var, the term in kW", { equations: [eq("X=3*pasu1", "k:W")], targets: [at("X", "1", "var")] }, { error: "unit", eq: 1, why: { error: "power" } }, "VA, var and W differ by the power factor"],
      ["± in an equation", { equations: [eq("X=pasupm(3,1/10)*pasu1", "m")], targets: [at("X")] }, { error: "uncertainty" }, "± comes to Solve later"],
      ["an end slot", { equations: [{ ...eq("X=3*pasu1", "m"), end: slot("m") }], targets: [at("X")] }, { error: "unit", eq: 1, why: { error: "equationEnd" } }, "An equation has no end slot"],
      ["two =", { equations: [eq("X=3*pasu1=4*pasu1", "m")], targets: [at("X")] }, { error: "unit", eq: 1, why: { error: "equationMany" } }, "An equation has one ="],
    ];
    it.each(rows)("%s", async (_, input, error, words) => {
      const r = await job(input);
      expect(r).toEqual(error);
      expect(solveUnitErrorText(r as SolveUnitError)).toBe(words);
    });
  });

  describe("the scale rule", () => {
    it("X·(2 s) = 6 m with no slot on X: X in m/s", async () => {
      const r = ok(await job({ equations: [eq("X*(2*pasu1)=6*pasu2", "s", "m")], targets: [at("X")] }));
      expect(r.request).toEqual({ kind: "equations", equations: ["X*2=6"], unknowns: ["X"], guesses: ["1"] });
      expect(r.units[0]!.scale).toEqual({ text: "m/s", factor: "1" });
      expect(r.units[0]!.factor).toBe("1");
    });
    it("X's slot km/h: the factor goes in exactly", async () => {
      const r = ok(await job({ equations: [eq("X*(2*pasu1)=6*pasu2", "s", "m")], targets: [at("X", "10", "k:m/h")] }));
      expect(r.request).toEqual({ kind: "equations", equations: ["X*(5/18)*2=6"], unknowns: ["X"], guesses: ["10"] });
      expect(r.units[0]!.scale.text).toBe("km/h");
      expect(r.units[0]!.scale.factor).toBe("5/18");
      expect(r.units[0]!.shown.text).toBe("km/h");
      const out = host.solve(r.request, defaultHomeSettings);
      expect(out.ok && !out.warn).toBe(true);
      expect(out.roots[0]!.result.value && out.roots[0]!.result.display).toBe("10.8");
    });
    it("no slot on X: the first typed unit of its dimension", async () => {
      const r = ok(await job({ equations: [eq("X+3*pasu1=5*pasu1", "k:m")], targets: [at("X")] }));
      expect(r.request).toMatchObject({ equations: ["(X*1000+3*1000)/1000=(5*1000)/1000"] });
      expect(r.units[0]!.scale.text).toBe("km");
      expect(r.units[0]!.shown.text).toBe("km");
      expect(host.solve(r.request, defaultHomeSettings).roots[0]!.result.display).toBe("2");
    });
    it("no typed unit of the dimension: coherent SI, shown with the answer's prefix", async () => {
      const r = ok(await job({ equations: [eq("X*(2*pasu1)=6*pasu2", "s", "m")], targets: [at("X")] }));
      // m/s takes no prefix; m does
      expect(r.units[0]!.shown.prefix).toBeUndefined();
      expect(answerUnit(r.units[0]!, 3000)).toEqual({ text: "m/s", factor: "1" });
      const d = ok(await job({ equations: [eq("X^2=9*pasu1", "m^2")], knowns: [], targets: [at("X")] }));
      expect(d.units[0]!.scale.text).toBe("m");
      expect(d.units[0]!.shown.prefix).toBe(true);
      expect(answerUnit(d.units[0]!, 3).text).toBe("m");
      expect(answerUnit(d.units[0]!, 3000)).toEqual({ text: "km", factor: "1000" });
      expect(answerUnit(d.units[0]!, -0.003)).toEqual({ text: "mm", factor: "1/1000" });
    });
  });

  describe("solved through the real solver", () => {
    const qcv = (): SolveJobInput => ({
      equations: [eq("Q=C*V")],
      knowns: [{ name: "C", value: "1", slot: slot("p:F") }, { name: "Q", value: "3", slot: slot("p:C") }],
      targets: [at("V")],
    });
    it("Q = C·V with C = 1 pF, Q = 3 pC: V = 3 V, the knowns kept as typed", async () => {
      const r = ok(await job(qcv()));
      expect(r.request.kind === "equations" && r.request.knowns).toEqual([{ name: "C", value: "1" }, { name: "Q", value: "3" }]);
      const out = host.solve(r.request, defaultHomeSettings);
      expect(out.ok).toBe(true);
      expect(out.warn).toBe(false);
      expect(out.roots[0]!.result.display).toBe("3");
      expect(answerUnit(r.units[0]!, 3).text).toBe("V");
    });
    it("the wrong root V = 3.0003 stays caught: residual 9.999e-5 in pF and pC", async () => {
      const r = ok(await job(qcv()));
      const e = (r.request as { equations: string[] }).equations[0]!;
      const [l, rr] = e.split("=").map((s) => `subst(${s},[C,Q,V],[1,3,30003/10000])`);
      const res = Number(host.eval(`evalf(abs((${l})-(${rr}))/max(1,abs(${l}),abs(${rr})),20)`).output);
      expect(res).toBeGreaterThan(1e-15);
      expect(res.toExponential(3)).toBe("9.999e-5");
    });
    it("a known's facts stay on it, for G68f1's check", async () => {
      const input = qcv();
      const facts = { exact: false, reliableDigits: 6 };
      const r = ok(await job({ ...input, knowns: [input.knowns![0]!, { ...input.knowns![1]!, facts }] }));
      expect(r.request.knowns).toEqual([{ name: "C", value: "1" }, { name: "Q", value: "3", facts }]);
    });
    it("an exact constant: m·g₀ = 2 kg · g₀", async () => {
      const r = ok(await job({ equations: [{ ...eq("X=2*pasu1*pask1", "kg"), consts: ["g0"] }], targets: [at("X")] }));
      expect(r.units[0]!.dimension).toBe("kg1m1s-2");
      expect(host.solve(r.request, defaultHomeSettings).roots[0]!.result.display).toBe("19.6133");
    });
    it("a constant with a σ confirms no more digits than it has (G: 4 above its σ)", async () => {
      const r = ok(await job({ equations: [{ ...eq("X=pask1"), consts: ["G"] }], targets: [at("X", "0.0000000001")] }));
      expect(r.request.knowns).toEqual([{ name: "paskc1", value: "6.67430E-11", facts: { exact: false, reliableDigits: 4 } }]);
      const out = host.solve(r.request, defaultHomeSettings);
      expect(out.ok).toBe(true);
      expect(out.roots[0]!.result.facts.reliableDigits).toBeLessThanOrEqual(4);
    });
    it("an angle in ° goes into sin once, in DEG and in RAD", async () => {
      const input: SolveJobInput = { equations: [eq("sin(pasdeg*X)=1/2")], targets: [at("X", "25", "deg")] };
      for (const angle of ["deg", "rad"] as const) {
        const r = ok(await job(input));
        const out = host.solve(r.request, { ...defaultHomeSettings, angle });
        expect(out.ok && !out.warn, angle).toBe(true);
        expect(out.roots[0]!.result.display, angle).toBe("30");
        expect(r.units[0]!.shown.text).toBe("°");
      }
    });
    it("an inverse gives an angle: X = atan(3 m/(3 m)) in °", async () => {
      const input: SolveJobInput = { equations: [eq("X=(atan(3*pasu1/(3*pasu1))/pasdeg)", "m")], targets: [at("X", "40", "deg")] };
      for (const angle of ["deg", "rad"] as const) {
        const out = host.solve(ok(await job(input)).request, { ...defaultHomeSettings, angle });
        expect(out.roots[0]!.result.display, angle).toBe("45");
      }
    });
  });

  describe("temperature and levels", () => {
    it("X's slot °C: solved in K, the guess by the offset, shown in °C with the offset", async () => {
      const r = ok(await job({ equations: [eq("X=300*pasu1", "K")], targets: [at("X", "20", "oC")] }));
      expect(r.request).toEqual({ kind: "equations", equations: ["X=300"], unknowns: ["X"], guesses: ["(20)+(5463/20)"] });
      expect(r.units[0]!.scale).toMatchObject({ text: "K", factor: "1" });
      expect(r.units[0]!.shown.text).toBe("°C");
      expect(r.units[0]!.factor).toBe("1");
      expect(r.units[0]!.offset).toBe("5463/20");
    });
    it("°F: factor 5/9 and its offset", async () => {
      const r = ok(await job({ equations: [eq("X=300*pasu1", "K")], targets: [at("X", "70", "oF")] }));
      expect(r.units[0]!.factor).toBe("5/9");
      expect(r.units[0]!.offset).toBe("45967/180");
      expect((r.request as { guesses: string[] }).guesses).toEqual(["(5/9)*(70)+(45967/180)"]);
    });
    const temp = { error: "temperature", unit: "°C" } as const;
    const rows: [string, SolveJobInput, SolveUnitError, string][] = [
      ["a known in °C", { equations: [eq("X=T0")], knowns: [{ name: "T0", value: "20", slot: slot("oC") }], targets: [at("X")] }, { error: "unit", why: temp }, "Use K or Δ°C for a temperature difference"],
      ["X = 20 °C", { equations: [eq("X=20*pasu1", "oC")], targets: [at("X")] }, { error: "unit", eq: 1, why: temp }, "Use K or Δ°C for a temperature difference"],
      ["X's slot in dB", { equations: [eq("X=3")], targets: [at("X", "1", "dB")] }, { error: "unit", why: { error: "logarithmic", unit: "dB" } }, "dB converts only"],
      ["a known in dB", { equations: [eq("X=A")], knowns: [{ name: "A", value: "3", slot: slot("dB") }], targets: [at("X")] }, { error: "unit", why: { error: "logarithmic", unit: "dB" } }, "dB converts only"],
      ["a number in dB", { equations: [eq("X=3*pasu1", "dB")], targets: [at("X")] }, { error: "unit", eq: 1, why: { error: "logarithmic", unit: "dB" } }, "dB converts only"],
    ];
    it.each(rows)("%s is refused", async (_, input, error, words) => {
      const r = await job(input);
      expect(r).toEqual(error);
      expect(solveUnitErrorText(r as SolveUnitError)).toBe(words);
      expect(calls).toBe(0);
    });
    it("a bracketed difference of two °C is an interval", async () => {
      const r = ok(await job({ equations: [eq("X=(80*pasu1-20*pasu2)", "oC", "oC")], targets: [at("X")] }));
      expect(r.units[0]!.dimension).toBe("K1");
      expect(host.solve(r.request, defaultHomeSettings).roots[0]!.result.display).toBe("60");
    });
  });

  describe("one factor to SI per slot", () => {
    it("factorOf is slotFactor's value and shownUnits' factor: every unit and prefix, powers ±1, 2, 1/2, above and below the ÷", () => {
      const ids = [...TABLE.units].filter(([, u]) => u.si).map(([id]) => id);
      expect(ids.length).toBeGreaterThan(10);
      const differences: string[] = [];
      let shown = 0;
      for (const id of ids) {
        for (const prefix of [undefined, ...TABLE.prefixes.keys()]) {
          for (const power of ["1", "-1", "2", "1/2"]) {
            const t: UnitToken = { ...(prefix !== undefined ? { prefix } : {}), unit: id, power };
            for (const s of [{ tokens: [t] }, { tokens: [{ unit: "kg" }, t], per: 1 }]) {
              const f = factorOf(s, TABLE);
              differences.push(`(${f})-(${slotFactor(s, TABLE)})`);
              for (const u of shownUnits({ formula: "", slots: [s] }, TABLE)) {
                differences.push(`(${f})-(${u.factor})`);
                shown++;
              }
            }
          }
        }
      }
      expect(shown).toBeGreaterThan(200);
      const wrong = differences.filter((d) => host.eval(`simplify(${d})`).output !== "0");
      expect(wrong).toEqual([]);
    });
  });

  describe("one worker call", () => {
    it("still answers after a restart cleared our definitions", async () => {
      host.home("restart(0)", defaultHomeSettings);
      const r = ok(await job({ equations: [eq("X*(2*pasu1)=6*pasu2", "s", "m")], targets: [at("X")] }));
      expect(r.units[0]!.dimension).toBe("m1s-1");
    });
    it("the dimensions of a three-equation system come from one unitDims call", async () => {
      const r = ok(await job({ equations: [eq("X*Y=6*pasu1", "m^2"), eq("X-Y=1*pasu1", "m"), eq("Z*(2*pasu1)=X", "s")], targets: [at("X"), at("Y"), at("Z")] }));
      expect(r.units.map((u) => u.dimension)).toEqual(["m1", "m1", "m1s-1"]);
      expect(calls).toBe(1);
    });
  });

  describe("controls: a request with no unit", () => {
    // tests/golden/solve.yaml: lambert-xexp, dottie, kepler
    const rows = [
      ["lambert-xexp", "x*exp(x)=5", "x", "1"],
      ["dottie", "cos(x)=x", "x", "0"],
      ["kepler", "E-0.5*sin(E)=1", "E", "1"],
    ] as const;
    it.each(rows)("%s is today's request, with no engine call", async (_, formula, name, guess) => {
      const r = ok(await job({ equations: [eq(formula)], targets: [at(name, guess)] }));
      expect(r.request).toEqual({ kind: "equations", equations: [formula], unknowns: [name], guesses: [guess] });
      expect(r.units).toEqual([{ name, dimension: "", scale: { text: "", factor: "1" }, shown: { text: "", factor: "1" }, factor: "1" }]);
      expect(calls).toBe(0);
    });
  });
});

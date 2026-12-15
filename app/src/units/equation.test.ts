// SPDX-License-Identifier: GPL-3.0-or-later
// G388: an equation in the unit view (docs/04 4.3) is a units check of its two sides, then a value check: exact sides
// are compared exactly, letters or an inexact side leave the values uncompared; the other relations and an end slot are
// refused. On the real Find index and the real engine (skipped without them, unless FIND_INDEX=required or a build is
// found, nodeGiac.ts). Expected values derived by hand (tests/golden/units.yaml's g388 rows): 5 kg × 2 m/s² = 10 N,
// 5 kg × 3 m/s² = 15 N, 1000 m = 1 km.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings } from "../engine/homeEval.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import type { IndexItem } from "../find/types.ts";
import { requestOf, type LetterKeys } from "../../scripts/unit-case.ts";
import { buildJob } from "./build.ts";
import { factorTable } from "./factors.ts";
import { equationSides, sideRequest } from "./equationJob.ts";
import { unitCheckText, unitErrorMessage } from "./messages.ts";
import { isCheck, isUnitError } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "../find/_gen/find-index.json");
const items: IndexItem[] = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
const hasIndex = items.some((i) => i.kind === "const") || process.env["FIND_INDEX"] === "required";
const table = factorTable(items);

describe.skipIf(!giacAvailable() || !hasIndex)("an equation in the unit view (G388)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  /** What the view reads: the verdict, or the refusal's message. */
  const text = (input: string, to?: string, keys: LetterKeys = {}): string => {
    const job = buildJob(requestOf(input, to, table, keys), table);
    const r = isUnitError(job) ? job : host.unitsOrFormula(job, defaultHomeSettings);
    if (isUnitError(r)) return `refused: ${unitErrorMessage(r)}`;
    return isCheck(r) ? unitCheckText(r) : `no verdict: ${JSON.stringify(r)}`;
  };

  it("10 N = 5 kg · 2 m/s²: the units match and both sides are 10 N", () => {
    expect(text("10*{N}=5*{kg}*2*{m / s^2}")).toBe("Units match: N. Both sides 10 N");
  });

  it("10 N = 5 kg · 3 m/s²: the units match, the values differ (finding 12: the units alone are no pass)", () => {
    expect(text("10*{N}=5*{kg}*3*{m / s^2}")).toBe("Units match: N. The values differ: 10 N and 15 N");
  });

  it("1 km = 1000 m: equal in SI, both shown in the left side's unit", () => {
    expect(text("1*{k:m}=1000*{m}")).toBe("Units match: km. Both sides 1 km");
  });

  it("the check's result holds the dimension, the unit, both values and whether they are equal", () => {
    const job = buildJob(requestOf("10*{N}=5*{kg}*3*{m / s^2}", undefined, table), table);
    const r = isUnitError(job) ? job : host.unitsOrFormula(job, defaultHomeSettings);
    expect(r).toMatchObject({ kind: "check", dimension: "kg1m1s-2", unit: "N", equal: false });
    expect(isCheck(r) && r.values?.map((v) => v.value.display)).toEqual(["10", "15"]);
  });

  it("10 N = 5 kg · 2 m/s: the mismatch names both sides' dimensions, the left first", () => {
    expect(text("10*{N}=5*{kg}*2*{m / s}")).toBe("refused: Units don't match: M·L·T⁻² vs M·L·T⁻¹");
  });

  it("F N = m kg · a m/s² with letters: the units match, the values are not compared", () => {
    expect(text("F*{N}=m*{kg}*a*{m / s^2}", undefined, { letters: true, slotted: ["F", "m", "a"] })).toBe("Units match: N (values not compared: letters)");
  });

  it("a side with a σ is not exact: the units stand, the values are shown with their marks, never 'differ'", () => {
    expect(text("pasupm(10,0.1)*{N}=5*{kg}*2*{m / s^2}")).toBe("Units match: N. ≈ 10.00 ± 0.10 N and = 10 N, not compared exactly");
    expect(text("pasupm(10,0.1)*{N}=5*{kg}*3*{m / s^2}")).toBe("Units match: N. ≈ 10.00 ± 0.10 N and = 15 N, not compared exactly");
  });

  it("a float side is not exact: both values with their marks, never 'Both sides' or 'differ' from rounding", () => {
    // √2 = 1.41421356237309…, 1.41421356237 at 12 digits; the float's rounding is no difference
    expect(text("sqrt(2.)*{m}=1.41421356237*{m}")).toBe("Units match: m. ≈ 1.41421356237 m and = 1.41421356237 m, not compared exactly");
    expect(text("sqrt(2.)*{m}=sqrt(2.)*{m}")).toBe("Units match: m. ≈ 1.41421356237 m and ≈ 1.41421356237 m, not compared exactly");
  });

  it("G388f1: an exact irrational side is not compared exactly: the values with their marks, never 'differ' or 'Both sides'", () => {
    // √2 = 1.41421356237309…, 1.41421356237 at 12 digits (rounded: ≈); 1.4142 is exact (=) and ≠ √2, still not 'differ'
    expect(text("sqrt(2)*{m}=sqrt(2)*{m}")).toBe("Units match: m. ≈ 1.41421356237 m and ≈ 1.41421356237 m, not compared exactly");
    expect(text("sqrt(2)*{m}=1.4142*{m}")).toBe("Units match: m. ≈ 1.41421356237 m and = 1.4142 m, not compared exactly");
  });

  it("G388f1: brackets around the whole equation are taken off: its two sides are checked", () => {
    expect(text("(10*{N}=5*{kg}*2*{m / s^2})")).toBe("Units match: N. Both sides 10 N");
    expect(text("(1*{m}=1*{m})")).toBe("Units match: m. Both sides 1 m");
  });

  it("a side with an inexact constant (job.inexact) is not compared, even where the shown values agree", () => {
    // G = 6.6743E-11 m³/(kg·s²) ± 1.5E-15 (CODATA, units.yaml d42): G·1 kg²/1 m² is 6.6743E-11 N
    expect(text("{=G}*{kg^2}/{m^2}=6.6743E-11*{N}")).toBe("Units match: N. ≈ 6.67430E-11 ± 1.5E-15 N and = 6.6743E-11 N, not compared exactly");
    // μ₀·ε₀·c² is exactly 1 (units.yaml q05), its σ 0: still a value of inexact constants, never "Both sides"
    expect(text("{=mu_0}*{=epsilon_0}*{=c}^2=1")).toBe("Units match: a pure number. ≈ 1 ± 0 and = 1, not compared exactly");
  });

  it("a value not shown exactly keeps its ≈ in the 'differ' and 'Both sides' verdicts (principle 3)", () => {
    // 1/3 = 0.333…, shown 0.333333333333 (≈); 0.333333333333 is exact: they differ, and the marks say why
    expect(text("1/3*{m}=0.333333333333*{m}")).toBe("Units match: m. The values differ: ≈ 0.333333333333 m and 0.333333333333 m");
    expect(text("1/3*{m}=(2/6)*{m}")).toBe("Units match: m. Both sides ≈ 0.333333333333 m");
  });

  it("two = are refused with words, not the engine's error; so is a side that is a relation (a = b < c)", () => {
    expect(text("1*{m}=1*{m}=1*{m}")).toBe("refused: An equation has one =");
    expect(text("1*{m}=1*{m}<2*{m}")).toBe("refused: The unit view checks = only");
  });

  it("R121: a stored name read as a pure number is named after the verdict, as without the =", () => {
    host.home("B:=5", defaultHomeSettings);
    expect(text("B*2*{m}=10*{m}")).toBe("Units match: m. Both sides 10 m; B has no unit: a Home value");
    host.home("purge(B)", defaultHomeSettings);
  });

  it("<, ≤, >, ≥ and ≠ are refused: the view checks = only", () => {
    for (const r of ["<", "<=", ">", ">=", "!="]) expect(text(`x*{m}${r}2*{m}`)).toBe("refused: The unit view checks = only");
  });

  it("an equation with an end slot is refused", () => {
    expect(text("10*{N}=5*{kg}*2*{m / s^2}", "N")).toBe("refused: An equation has no end slot");
  });

  it("controls: a sum of a length and a time stays the mismatch (core c69), and a lone product still converts", () => {
    expect(text("1*{m}+1*{s}")).toBe("refused: Units don't match: L vs T");
    const job = buildJob(requestOf("5*{kg}*2*{m / s^2}", "N", table), table);
    const r = isUnitError(job) ? job : host.unitsOrFormula(job, defaultHomeSettings);
    expect(!isUnitError(r) && "value" in r && r.value.display).toBe("10");
  });
});

describe("an equation's two sides (G388, equationJob.ts)", () => {
  it("one = outside brackets splits the formula; the other relations, a store and a nested = do not", () => {
    expect(equationSides("10*pasu1=(5*pasu2)*(2*pasu3)")).toEqual(["10*pasu1", "(5*pasu2)*(2*pasu3)"]);
    for (const f of ["x*pasu1<=2*pasu2", "x*pasu1>=2*pasu2", "x*pasu1!=2*pasu2", "x*pasu1==2*pasu2", "x:=2*pasu1", "3*pasu1=>x", "sin(1*pasu1=2)", "=2*pasu1"])
      expect(equationSides(f)).toBeNull();
    expect(equationSides("a*pasu1=b*pasu2=c*pasu3")).toBe("many");
    // G388f1: brackets that hold the whole formula go first; brackets of each side stay
    expect(equationSides("((1*pasu1=1*pasu2))")).toEqual(["1*pasu1", "1*pasu2"]);
    expect(equationSides("(1*pasu1)=(1*pasu2)")).toEqual(["(1*pasu1)", "(1*pasu2)"]);
  });

  it("a side keeps its own slots and constants, renumbered from 1 in the request's order, and no end slot", () => {
    const m = { tokens: [{ unit: "m" }] };
    const s = { tokens: [{ unit: "s" }] };
    const kg = { tokens: [{ unit: "kg" }] };
    const req = { formula: "", slots: [m, s, kg], consts: ["c", "h"], end: m, lone: 0 };
    expect(sideRequest(req, "2*pasu3*pask2/pasu2")).toEqual({ formula: "2*pasu2*pask1/pasu1", slots: [s, kg], consts: ["h"] });
  });
});

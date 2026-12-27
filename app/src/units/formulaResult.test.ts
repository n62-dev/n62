// SPDX-License-Identifier: GPL-3.0-or-later
// G387: the formula result (docs/04 4.2): a request with `letters` whose value holds free names only gives Giac's text
// in the shown unit, its unit and dimension, whether it is exact, and the free names with no unit (no note for them, R1005), instead of "Not a
// number". On the real Find index and the real engine (skipped without them, unless FIND_INDEX=required or a build is
// found, nodeGiac.ts). Expected values are derived by hand (tests/golden/units.yaml's g387 rows, which oracle.py proves
// by an identity): ½·1/1000·(1000/3600)² = 1/25920, g0 = 9.80665 = 196133/20000, G = 66743/10¹⁵, 273.15 = 5463/20.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings, precisionFacts, type HomeSettings } from "../engine/homeEval.ts";
import { markOf } from "../engine/format.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import { chipFactsOf } from "../state/resultItem.ts";
import type { IndexItem } from "../find/types.ts";
import type { Calc, CalcSettings } from "../calc/port.ts";
import { requestOf, type LetterKeys } from "../../scripts/unit-case.ts";
import { buildJob } from "./build.ts";
import { factorTable } from "./factors.ts";
import { unitErrorMessage } from "./messages.ts";
import { formulaNotesText } from "./formulaNotes.ts";
import { isCheck, isFormula, isUnitError, type FormulaResult, type NumberRequest, type Quantity, type UnitCheck, type UnitError, type UnitRequest } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const indexFile = join(here, "../find/_gen/find-index.json");
const items: IndexItem[] = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as IndexItem[]) : [];
const hasIndex = items.some((i) => i.kind === "const") || process.env["FIND_INDEX"] === "required";
const table = factorTable(items);
const DEG: HomeSettings = { ...defaultHomeSettings, angle: "deg" };

describe.skipIf(!giacAvailable() || !hasIndex)("the formula result (G387)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });
  const run = (input: string, to: string | undefined, keys: LetterKeys, s: HomeSettings = defaultHomeSettings): Quantity | FormulaResult | UnitCheck | UnitError => {
    const job = buildJob(requestOf(input, to, table, keys), table);
    return isUnitError(job) ? job : host.unitsOrFormula(job, s);
  };
  const formula = (input: string, to: string | undefined, keys: LetterKeys, s?: HomeSettings): FormulaResult => {
    const r = run(input, to, { letters: true, ...keys }, s);
    if (!isFormula(r)) throw new Error(`no formula: ${JSON.stringify(r)}`);
    return r;
  };
  const refusal = (input: string, to: string | undefined, keys: LetterKeys, s?: HomeSettings): string => {
    const r = run(input, to, keys, s);
    return isUnitError(r) ? unitErrorMessage(r) : `not refused: ${JSON.stringify(r)}`;
  };
  const home = (line: string, chips?: Parameters<typeof chipFactsOf>[0]): void => {
    expect(host.home(line, defaultHomeSettings, undefined, chips && chipFactsOf(chips)).result.ok).toBe(true);
  };

  it("m·g·(v km/h)²/2 → J: m·v²/25920 in J, exact, no note (the slot before the power, as R346 sends it)", () => {
    const r = formula("m*{g}*(v*{k:m / h})^2/2", "J", { slotted: ["m", "v"] });
    expect(r).toMatchObject({ expression: "1/25920*m*v^2", unit: "J", dimension: "kg1m2s-2", exact: true, free: [] });
    expect(formulaNotesText(r)).toEqual([]);
  });

  it("m·c·ΔT → kJ: Delta·T·c·m/1000, Δ (its slot left empty) a pure number with no note (R1005)", () => {
    const r = formula("m*{kg}*c*{J / kg K}*Delta*T*{K}", "k:J", { slotted: ["m", "c", "T"] });
    expect(r).toMatchObject({ expression: "1/1000*Delta*T*c*m", unit: "kJ", exact: true, free: ["Delta"] });
    expect(formulaNotesText(r)).toEqual([]);
  });

  it("m·g0·h → kJ: 196133/20000000·h·m, exact (g0 has no σ)", () => {
    expect(formula("m*{kg}*{=g_0}*h*{m}", "k:J", { slotted: ["m", "h"] })).toMatchObject({ expression: "196133/20000000*h*m", exact: true });
  });

  it("m·G·M/r²: 66743/10¹⁵·M·m/r² in N (coherent SI), ≈, and G's σ needs values; with m's slot empty the σ line alone (R1005)", () => {
    const r = formula("m*{kg}*{=G}*M*{kg}/(r*{m})^2", undefined, { slotted: ["m", "M", "r"] });
    expect(r).toMatchObject({ expression: "66743*M*m/(1000000000000000*r^2)", unit: "N", dimension: "kg1m1s-2", exact: false, sigmaConsts: ["G"] });
    expect(formulaNotesText(r)).toEqual(["G's σ needs values"]);
    const free = formula("m*{=G}*M*{kg}/(r*{m})^2", undefined, { slotted: ["M", "r"] });
    expect(free).toMatchObject({ free: ["m"], sigmaConsts: ["G"] });
    expect(formulaNotesText(free)).toEqual(["G's σ needs values"]);
  });

  it("the mark: a stored float A beside a letter gives ≈; a stored name with inexact facts too; control 2·x m is =", () => {
    home("A:=evalf(1/3)");
    expect(formula("A*x*{m}", undefined, { slotted: ["x"] }).exact).toBe(false);
    // G49: X holds 5 (an exact print) from a chip shown ≈ (12 confirmed digits): its facts make the formula ≈
    home("X:=pasr_1", { "1": { value: "5", exact: false, reliableDigits: 12 } });
    expect(formula("X*x*{m}", undefined, { slotted: ["x"] })).toMatchObject({ expression: "5*x", exact: false });
    expect(formula("2*x*{m}", undefined, { slotted: ["x"] })).toMatchObject({ expression: "2*x", exact: true });
  });

  it("no value with ±: a typed ± or a stored name's σ beside a free letter is refused", () => {
    expect(refusal("pasupm(2,0.1)*{m}*x*{m}", undefined, { letters: true, slotted: ["x"] })).toBe("± needs a value for every letter");
    home("F:=1373.4");
    // R315: a name stored with a unit and σ is read as pasupm(name,σ,pasn_<name>) with its slot
    expect(refusal("pasupm(F,0.7,pasn_F)*{N}*x*{m}", undefined, { letters: true, slotted: ["F", "x"] })).toBe("± needs a value for every letter");
    // control: with values the ± stands (2 ± 0.1 m · 3 m)
    const q = run("pasupm(2,0.1)*{m}*3*{m}", undefined, { letters: true });
    expect(!isUnitError(q) && !isFormula(q) && !isCheck(q) ? q.unc?.text : q).toBe("0.30");
  });

  it("a free letter with no unit is a pure number, with no note (R1005): x m · y is x·y in m; two of them; control x m + y stays a mismatch", () => {
    const one = formula("x*{m}*y", undefined, { slotted: ["x"] });
    expect(one).toMatchObject({ expression: "x*y", unit: "m", free: ["y"] });
    expect(formulaNotesText(one)).toEqual([]);
    const two = formula("x*y*z*{m}", undefined, { slotted: ["z"] });
    expect(two).toMatchObject({ free: ["x", "y"] });
    expect(formulaNotesText(two)).toEqual([]);
    expect(refusal("x*{m}+y", undefined, { letters: true, slotted: ["x"] })).toBe("Units don't match: L vs a pure number"); // G391
  });

  it("size: (a+b+c+d m)¹² is too long to show (past FULL_LIMIT); one term keeps the user's form scaled by its factor", () => {
    expect(refusal("(a*{m}+b*{m}+c*{m}+d*{m})^12", undefined, { letters: true, slotted: ["a", "b", "c", "d"] })).toBe("The formula is too long to show");
    expect(formula("(a*{m}*b*{m})^6", undefined, { slotted: ["a", "b"] })).toMatchObject({ expression: "a^6*b^6", unit: "m¹²" });
    // G916: a power keeps the typed unit, (a cm)²/2 = a²/2 cm² (= a²/20000 m²)
    expect(formula("(a*{c:m})^2/2", undefined, { slotted: ["a"] })).toMatchObject({ expression: "1/2*a^2", unit: "cm²" });
  });

  it("angles: sin(t) in DEG is sin(π·t/180), written out, never left to the mode; sin(t°) the same", () => {
    // the parser's degree factor (R64), as it sends sin(t)
    const bare = formula("sin(pasdeg*t)", undefined, {}, DEG);
    expect(bare).toMatchObject({ expression: "sin(pi*t/180)", dimension: "", unit: "", free: ["t"] });
    expect(formula("sin(pasdeg*(t*{deg}))", undefined, { slotted: ["t"] }, DEG)).toMatchObject({ expression: "sin(pi*t/180)", free: [] });
    expect(formula("sin(pasdeg*t)", undefined, {}).expression).toBe("sin(t)");
    // R347: the bridge's heads say it calls sin (the key's "angles in rad"); control: m·v² does not
    expect(formula("sin(pasdeg*t)", undefined, {}).trig).toBe(true);
    expect(formula("cos(pasdeg*t)*tan(pasdeg*t)", undefined, {}, DEG).trig).toBe(true);
    expect(formula("m*{g}*(v*{k:m / h})^2/2", "J", { slotted: ["m", "v"] }).trig).toBeUndefined();
  });

  it("a letter alone with °C (lone): T °C → K is T + 5463/20; T stored as 20 gives 293.15 K, a number; dB converts only", () => {
    expect(formula("T*{oC}", "K", { slotted: ["T"], lone: 0 })).toMatchObject({ expression: "T+5463/20", unit: "K", exact: true });
    expect(refusal("T*{oC}", "K", { letters: true, slotted: ["T"] })).toBe("Use K or Δ°C for a temperature difference");
    expect(refusal("L*{dB}", undefined, { letters: true, slotted: ["L"], lone: 0 })).toBe("dB converts only");
    home("T:=20");
    const q = run("T*{oC}", "K", { letters: true, slotted: ["T"], lone: 0 });
    if (isUnitError(q) || isFormula(q) || isCheck(q)) throw new Error(JSON.stringify(q));
    expect(q.value.display).toBe("293.15");
    expect(markOf(precisionFacts(q.value), { format: "STD", digits: 12 })?.mark).toBe("=");
    // R121: T took a slot, so it is no pure number of the note
    expect(q.names).toBeUndefined();
  });

  it("R121's note leaves out a stored name that took a slot (UnitRequest.slotted); control: one with none is named", () => {
    home("B:=5");
    const slotted = run("B*{m}", undefined, { slotted: ["B"] });
    expect(!isUnitError(slotted) && !isFormula(slotted) && !isCheck(slotted) ? [slotted.value.display, slotted.names] : slotted).toEqual(["5", undefined]);
    const plain = run("B*2*{m}", undefined, { slotted: [] });
    expect(!isUnitError(plain) && !isFormula(plain) && !isCheck(plain) ? plain.names : plain).toEqual(["B"]);
  });

  it("controls: without letters the same inputs keep Not a number; host.units never gives a formula; a mismatch stays", () => {
    expect(refusal("m*{g}*(v*{k:m / h})^2/2", "J", {})).toBe("Not a number: 1/25920*m*v^2");
    expect(refusal("x*{m}*y", undefined, { slotted: ["x"] })).toBe("Not a number: x*y");
    const job = buildJob(requestOf("x*{m}*y", undefined, table, { letters: true, slotted: ["x"] }), table);
    expect(isUnitError(job) ? job : unitErrorMessage(host.units(job, defaultHomeSettings) as UnitError)).toBe("Not a number: x*y");
    expect(refusal("m*{kg}*c*{J / kg K}*T*{K}", "W", { letters: true, slotted: ["m", "c", "T"] })).toBe("Units don't match: J vs W (M·L²·T⁻² vs M·L²·T⁻³)");
    expect(refusal("m*{kg}*c*{J / kg K}*T*{K}", "W", {})).toBe("Units don't match: J vs W (M·L²·T⁻² vs M·L²·T⁻³)");
  });
});

// G387 fix round 2 (P20): the formula's float leaf and free names come from the bridge's tree of pasuv's print, never
// from Giac's text (a regex, lname split by a prefix rule). A bridge that answers otherwise than the print for that one
// text shows which source the host reads: the print `2*x` holds no float and names x alone.
describe.skipIf(!giacAvailable() || !hasIndex)("the formula result reads its tree through the bridge (G387, P20; R347: its heads)", () => {
  let host: EngineHost;
  const seen: string[] = [];
  beforeAll(async () => {
    const L = await loadNodeGiac();
    const bridge = {
      ...L.bridge,
      parse: (text: string) => {
        const p = L.bridge.parse(text);
        if (text !== "2*x") return p;
        seen.push(text);
        // a float leaf the print does not show; our names, a stored name and a user name the print does not hold; R347: a sin head
        return { ...p, float: true, reads: ["pasz1", "pcasans", "W", "x", "q"], heads: [...p.heads, "sin"] };
      },
    };
    host = new EngineHost(L.giac, bridge);
  });

  it("exact and free follow the bridge: float leaf → not exact; ours (isOurs) and stored names left out", () => {
    expect(host.home("W:=7", defaultHomeSettings).result.ok).toBe(true);
    const job = buildJob(requestOf("2*x*{m}", undefined, table, { letters: true, slotted: ["x"] }), table);
    const r = isUnitError(job) ? job : host.unitsOrFormula(job, defaultHomeSettings);
    expect(r).toMatchObject({ expression: "2*x", exact: false, free: ["q"], trig: true });
    expect(seen).toContain("2*x");
  });
});

describe("Calc.units's type (G387, finding 15)", () => {
  it("a NumberRequest gets a Quantity, an equation's verdict (G388) or a refusal; a request that may carry letters may get a FormulaResult", () => {
    const plain = (c: Calc, r: NumberRequest, s: CalcSettings) => c.units(r, s);
    const wide = (c: Calc, r: UnitRequest, s: CalcSettings) => c.units(r, s);
    const asked = (c: Calc, r: UnitRequest & { letters: true }, s: CalcSettings) => c.units(r, s);
    expectTypeOf(plain).returns.toEqualTypeOf<Promise<Quantity | UnitCheck | UnitError>>();
    expectTypeOf(wide).returns.toEqualTypeOf<Promise<Quantity | FormulaResult | UnitCheck | UnitError>>();
    expectTypeOf(asked).returns.toEqualTypeOf<Promise<Quantity | FormulaResult | UnitCheck | UnitError>>();
  });
});

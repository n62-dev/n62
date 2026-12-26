// SPDX-License-Identifier: GPL-3.0-or-later
// G916 (F611, owner 2026-12-24): a power or a root of a quantity keeps the typed unit, (3 km)² = 9 km². The formulas are
// the parser's units text; on the real engine (skipped without a build, see nodeGiac.ts), on a hand-made slice of Find's
// table. The oracles are exact and by hand.
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "../engine/host.ts";
import { defaultHomeSettings } from "../engine/homeEval.ts";
import { giacAvailable, loadNodeGiac } from "../engine/nodeGiac.ts";
import type { IndexItem } from "../find/types.ts";
import { alternatives } from "./alternatives.ts";
import { buildJob } from "./build.ts";
import { factorTable } from "./factors.ts";
import { isUnitError, type Quantity, type UnitRequest, type UnitSlot } from "./types.ts";

const item = (kind: string, id: string, x: Record<string, unknown>): IndexItem =>
  ({ id: `${kind}:${id}`, kind, names: [id], title: id, tier: 0, insert: "", ...x }) as unknown as IndexItem;
const TABLE = factorTable([
  item("unit", "m", { dim: "m1", si: "1" }), item("unit", "s", { dim: "s1", si: "1" }), item("unit", "kg", { dim: "kg1", si: "1" }),
  item("unit", "m^2", { dim: "m2", si: "1", symbol: "m^2" }),
  item("pfx", "k", { si: "1000" }), item("pfx", "m", { si: "1/1000" }), item("pfx", "c", { si: "1/100" }),
]);
const KM: UnitSlot = { tokens: [{ prefix: "k", unit: "m" }] };
const M: UnitSlot = { tokens: [{ unit: "m" }] };
const KM2: UnitSlot = { tokens: [{ prefix: "k", unit: "m", power: "2" }] };

describe.skipIf(!giacAvailable())("a power keeps the typed unit (G916, real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    host = new EngineHost(L.giac, L.bridge);
  });

  const run = (formula: string, ...slots: UnitSlot[]): { q: Quantity; req: UnitRequest } => {
    const req = { formula, slots };
    const job = buildJob(req, TABLE);
    if (isUnitError(job)) throw new Error(JSON.stringify(job));
    const q = host.units(job, defaultHomeSettings);
    if (isUnitError(q)) throw new Error(JSON.stringify(q));
    return { q, req };
  };
  const shown = (formula: string, ...slots: UnitSlot[]): string => {
    const { q } = run(formula, ...slots);
    return `${q.value.display} ${q.unit}`;
  };

  it.each([
    ["(3 km)² = 9 km²", "(3*pasu1)^2", [KM], "9 km²"],
    ["(2 ms)³ = 8 ms³", "(2*pasu1)^3", [{ tokens: [{ prefix: "m", unit: "s" }] }], "8 ms³"],
    // 1/3, as the app writes a lone negative power (1/m, 1/s)
    ["(3 km)⁻¹ = 1/3 km⁻¹", "(3*pasu1)^(-1)", [KM], "0.333333333333 1/km"],
    ["√(9 km²) = 3 km", "sqrt(9*pasu1)", [KM2], "3 km"],
    // phase-1 gave the SI prefix's "3 Mm"
    ["√(9 000 000 km²) = 3000 km", "sqrt(9000000*pasu1)", [KM2], "3000 km"],
    ["∛(8 m³) = 2 m", "surd(8*pasu1,3)", [{ tokens: [{ unit: "m", power: "3" }] }], "2 m"],
    ["√ of Find's m² id is m", "sqrt(9*pasu1)", [{ tokens: [{ unit: "m^2" }] }], "3 m"],
    ["2·(3 km)² = 18 km²", "2*(3*pasu1)^2", [KM], "18 km²"],
    ["(3 km)²/2", "(3*pasu1)^2/2", [KM], "4.5 km²"],
    ["(3 km × 2 m)² = 36 km²·m²", "((3*pasu1)*(2*pasu2))^2", [KM, M], "36 km²·m²"],
    ["(2 km + 3 km)² = 25 km²", "((2*pasu1)+(3*pasu2))^2", [KM, KM], "25 km²"],
    ["√((3 km)² + (4 km)²) = 5 km", "sqrt((3*pasu1)^2+(4*pasu2)^2)", [KM, KM], "5 km"],
    // controls: as before
    ["(3 m)² = 9 m²", "(3*pasu1)^2", [M], "9 m²"],
    ["3 km × 2 km = 6 km²", "3*pasu1*2*pasu2", [KM, KM], "6 km²"],
    ["(3 km)² + 1 km² keeps the sum's km²", "(3*pasu1)^2+1*pasu2", [KM, KM2], "10 km²"],
    // a power inside a product is not a power of the quantity: m·v²/2 stays J
    ["½ · 2 kg · (3 m/s)² = 9 J", "2*pasu1*(3*pasu2)^2/2", [{ tokens: [{ unit: "kg" }] }, { tokens: [{ unit: "m" }, { unit: "s" }], per: 1 }], "9 J"],
  ] as [string, string, UnitSlot[], string][])("%s", (_, formula, slots, want) => {
    expect(shown(formula, ...slots)).toBe(want);
  });

  it("the row still offers m² for (3 km)²", () => {
    const { q, req } = run("(3*pasu1)^2", KM);
    expect(alternatives(q, { table: TABLE, pad: [], user: [], req }).map((a) => a.text)).toContain("m²");
  });

  it("σ is in the same unit: (3 ± 0.1 km)², σ² = (2·3·0.1)² + 2·0.1⁴ = 0.3602 km⁴, σ = 0.6001666…", () => {
    const { q } = run("(pasupm(3,0.1)*pasu1)^2", KM);
    expect([q.value.display, q.unit, q.unc?.text]).toEqual(["9", "km²", "0.60"]);
    expect(q.unc?.value.value?.re.digits.startsWith("600166643")).toBe(true);
  });
});

// The unit's factor to SI is a BigInt power on the main thread, out of Cancel's reach: 1000^100000000 froze it.
describe("a huge power keeps the SI unit (G916)", () => {
  it.each([
    "(3*pasu1)^100000000",
    "(3*pasu1)^(-10000000000)",
    "(3*pasu1)^(1/10000000000)",
    "((3*pasu1)^9999)^9999",
    // each step is small, the product is not
    "((3*pasu1)^999)^999",
  ])("%s: buildJob returns at once, no raised unit", (formula) => {
    const job = buildJob({ formula, slots: [KM] }, TABLE);
    if (isUnitError(job)) throw new Error(JSON.stringify(job));
    expect(job.shows?.map((u) => u.text)).toEqual(["km"]);
  });

  it("three digits are still raised", () => {
    const job = buildJob({ formula: "(3*pasu1)^999", slots: [KM] }, TABLE);
    if (isUnitError(job)) throw new Error(JSON.stringify(job));
    expect(job.shows?.map((u) => u.text)).toEqual(["km⁹⁹⁹", "km"]);
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// The unit view's builder (G16): tokens → Giac text with the index's factors and the dimension symbols. A small table
// written here (factors as the index writes them), so the test runs without the generated index.
import { describe, expect, it } from "vitest";
import { buildJob, shownUnits, slotGiac } from "./build.ts";
import { chipName } from "../input/chip-giac.ts";
import { ANS_KEY } from "../input/chips.ts";
import { CHIP_PREFIX, NAME_PREFIX, isChipName } from "../engine/ourNames.ts";
import { factorTable } from "./factors.ts";
import { dimKeyOf, dimensionText, parseDimKey } from "./dims.ts";
import { unitErrorMessage } from "./messages.ts";
import type { IndexItem } from "../find/types.ts";
import type { UnitSlot } from "./types.ts";

const unit = (id: string, si: string | undefined, dim: string | undefined, symbol = id): IndexItem => ({
  id: `unit:${id}`, kind: "unit", names: [id], title: id, ...(si ? { si } : {}), ...(dim !== undefined ? { dim } : {}), tier: 0, insert: `\\unit{${id}}{\\mathrm{${symbol}}}`,
});
const pfx = (id: string, si: string, symbol = id): IndexItem => ({ id: `pfx:${id}`, kind: "pfx", names: [id], title: id, si, tier: 0, insert: `\\pfx{${id}}{\\mathrm{${symbol}}}` });
const table = factorTable([
  unit("m", "1", "m1"), unit("h", "3600", "s1"), unit("s", "1", "s1"), unit("Hz", "1", "s-1"), unit("rev", "1", ""), unit("rpm", "1/60", "s-1"), unit("V", "1", "A-1kg1m2s-3"),
  unit("N", "1", "kg1m1s-2"), unit("deg", "pi/180", "rad1", "1°"), unit("oC", "1+5463/20", "K1", "°C"), unit("dB", undefined, "Np1"),
  unit("dBm", undefined, "kg1m2s-3"), unit("hp", undefined, "kg1m2s-3"), unit("W", "1", "kg1m2s-3"), unit("Wh", "3600", "kg1m2s-2"),
  unit("VA", "1", "kg1m2s-3"), unit("var", "1", "kg1m2s-3"), unit("TR", "52752792631/15000000", "kg1m2s-3"), unit("A", "1", "A1"), unit("J", "1", "kg1m2s-2"), unit("kcal", "4184", "kg1m2s-2"), unit("Np", "1", "Np1"), unit("km/h", "5/18", "m1s-1"),
  pfx("k", "1000"), pfx("M", "1000000"), pfx("n", "1/1000000000"), pfx("u", "1/1000000", "µ"), pfx("Ki", "1024"),
  { id: "const:c", kind: "const", names: ["c"], title: "c", value: "299792458", dim: "m1s-1", tier: 0, insert: "\\const{c}{c}" },
  { id: "const:G", kind: "const", names: ["G"], title: "G", value: "6.67430E-11", unc: "1.5E-15", dim: "kg-1m3s-2", tier: 0, insert: "\\const{G}{G}" },
]);

describe("unit view builder (G16)", () => {
  it("takes the parser's degree factor (R64, G46): sin(pasdeg*30) and asin(1/2)/pasdeg are not a reserved name", () => {
    const sin = buildJob({ formula: "sin(pasdeg*(30*pasu1))", slots: [{ tokens: [{ unit: "deg" }] }] }, table);
    expect("error" in sin ? sin : sin.expr).toMatch(/^sin\(pasdeg\*\(30\*/);
    const asin = buildJob({ formula: "asin(1/2)/pasdeg", slots: [] }, table);
    expect("error" in asin ? asin : asin.expr).toBe("asin(1/2)/pasdeg");
    // another of our names stays refused
    expect(buildJob({ formula: "pasexp(1)", slots: [] }, table)).toMatchObject({ error: "engine" });
  });
  it("G40: a cycle unit on either side marks the job (no rad dropped); the degree's text is °, not the chip's 1°", () => {
    const deg = { tokens: [{ unit: "deg" }] };
    expect(buildJob({ formula: "30*pasu1", slots: [deg], end: { tokens: [{ unit: "rev" }] } }, table)).toMatchObject({ cycles: true });
    expect(buildJob({ formula: "30*pasu1", slots: [{ tokens: [{ prefix: "k", unit: "Hz" }] }] }, table)).toMatchObject({ cycles: true });
    const plain = buildJob({ formula: "30*pasu1*2*pasu2", slots: [deg, { tokens: [{ unit: "m" }] }], end: deg }, table);
    expect(plain).not.toHaveProperty("cycles");
    expect(plain).toMatchObject({ endUnit: "°" });
  });
  it("a unit is its factor times its dimension symbols", () => {
    expect(slotGiac({ tokens: [{ unit: "h" }] }, table)).toBe("(((3600)*pasdimT^(1)))");
    expect(slotGiac({ tokens: [{ unit: "V" }] }, table)).toBe("(((1)*pasdimM^(1)*pasdimL^(2)*pasdimT^(-3)*pasdimI^(-1)))");
  });
  it("a prefix multiplies the factor, inside the power (km² = (km)²)", () => {
    expect(slotGiac({ tokens: [{ prefix: "k", unit: "m", power: "2" }] }, table)).toBe("(((1000)*(1)*pasdimL^(1))^(2))");
    expect(slotGiac({ tokens: [{ prefix: "Ki", unit: "s" }] }, table)).toBe("(((1024)*(1)*pasdimT^(1)))");
  });
  it("the tokens after the ÷ are below it, with their powers", () => {
    expect(slotGiac({ tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }], per: 1 }, table)).toBe("(((1000)*(1)*pasdimL^(1))*((3600)*pasdimT^(1))^(-1))");
    expect(slotGiac({ tokens: [{ unit: "m" }, { unit: "s", power: "2" }], per: 1 }, table)).toBe("(((1)*pasdimL^(1))*((1)*pasdimT^(1))^(-2))");
    expect(slotGiac({ tokens: [{ unit: "m" }, { unit: "s", power: "-1" }], per: 1 }, table)).toBe("(((1)*pasdimL^(1))*((1)*pasdimT^(1)))");
  });
  it("√ is the power 1/2 on the unit after it (nV/√Hz)", () => {
    expect(slotGiac({ tokens: [{ prefix: "n", unit: "V" }, { unit: "Hz", power: "1/2" }], per: 1 }, table)).toBe(
      "(((1/1000000000)*(1)*pasdimM^(1)*pasdimL^(2)*pasdimT^(-3)*pasdimI^(-1))*((1)*pasdimT^(-1))^(-1/2))",
    );
  });
  it("a user cell's prefixed unit is one token with its prefix", () => {
    const job = buildJob({ formula: "2*pasu1*3*pasu2", slots: [{ tokens: [{ prefix: "k", unit: "N" }] }, { tokens: [{ unit: "m" }] }] }, table);
    expect(job).toEqual({ expr: "2*(((1000)*(1)*pasdimM^(1)*pasdimL^(1)*pasdimT^(-2)))*3*(((1)*pasdimL^(1)))", number: "2*(((1000)*(1)))*3*(((1)))", inexact: false,
      check: "pasz1*(((1000)*(1)*pasdimM^(1)*pasdimL^(1)*pasdimT^(-2)))*(((1)*pasdimL^(1)))",
      shows: [
        { text: "kN·m", dim: "kg1m2s-2", factor: "1000", slot: { tokens: [{ prefix: "k", unit: "N" }, { unit: "m" }] } },
        { text: "kN", dim: "kg1m1s-2", factor: "1000", slot: { tokens: [{ prefix: "k", unit: "N" }] } },
        { text: "m", dim: "m1", factor: "1", slot: { tokens: [{ unit: "m" }] } },
      ] });
  });
  it("G25: typed units that multiply to factor 1 are kept (N·m), the end slot is named", () => {
    const job = buildJob({ formula: "5*pasu1*2*pasu2", slots: [{ tokens: [{ unit: "N" }] }, { tokens: [{ unit: "m" }] }] }, table);
    expect((job as { shows: unknown[] }).shows[0]).toEqual({ text: "N·m", dim: "kg1m2s-2", factor: "1", slot: { tokens: [{ unit: "N" }, { unit: "m" }] } });
    // R60: the tokens as `text` reads them, the powers merged, the negative ones below the ÷
    const per = buildJob({ formula: "pasu1", slots: [{ tokens: [{ unit: "m" }, { unit: "s" }, { unit: "s" }], per: 1 }] }, table);
    expect((per as { shows: unknown[] }).shows[0]).toEqual({ text: "m/s²", dim: "m1s-2", factor: "1", slot: { tokens: [{ unit: "m" }, { unit: "s", power: "2" }], per: 1 } });
    const end = buildJob({ formula: "pasu1", slots: [{ tokens: [{ unit: "m" }, { unit: "s", power: "-1" }], per: 1 }], end: { tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }], per: 1 } }, table);
    expect(end).toMatchObject({ endUnit: "km/h" });
  });
  it("G25f1: a product with at most one prefixed token is kept, two prefixes go to SI", () => {
    const kw = buildJob({ formula: "2*pasu1*3*pasu2", slots: [{ tokens: [{ prefix: "k", unit: "N" }] }, { tokens: [{ unit: "m" }] }] }, table);
    expect((kw as { shows: { text: string }[] }).shows[0]!.text).toBe("kN·m");
    const two = buildJob({ formula: "4.7*pasu1*2.2*pasu2", slots: [{ tokens: [{ prefix: "k", unit: "ohm" }] }, { tokens: [{ prefix: "n", unit: "F" }] }] }, table);
    expect(((two as { shows?: { text: string }[] }).shows ?? []).map((x) => x.text)).not.toContain("kΩ·nF");
  });
  it("G161: a job whose units name two of W, VA and var carries them (J counts as W); V·A and one kind alone carry none", () => {
    const one = (u: string, prefix?: string) => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit: u }] });
    const conv = (from: ReturnType<typeof one>, to: ReturnType<typeof one>) => buildJob({ formula: "2*pasu1", slots: [from], end: to }, table);
    expect(conv(one("VA", "k"), one("W"))).toMatchObject({ powers: ["VA", "W"] });
    expect(conv(one("var", "k"), one("VA"))).toMatchObject({ powers: ["var", "VA"] });
    expect(conv(one("TR"), one("VA"))).toMatchObject({ powers: ["W", "VA"] });
    expect(conv(one("VA"), one("dBm"))).toMatchObject({ powers: ["VA", "W"] });
    // kVA·h is not kWh
    const kvah = buildJob({ formula: "2*pasu1*3*pasu2", slots: [one("VA", "k"), one("h")], end: one("Wh", "k") }, table);
    expect(kvah).toMatchObject({ powers: ["VA", "W"] });
    // a unit of energy is real energy: kVA·h is not MJ either, and VA is not J (fix round 1)
    const kvahJ = buildJob({ formula: "2*pasu1*3*pasu2", slots: [one("VA", "k"), one("h")], end: one("J", "M") }, table);
    expect(kvahJ).toMatchObject({ powers: ["VA", "W"] });
    expect(conv(one("VA"), one("J"))).toMatchObject({ powers: ["VA", "W"] });
    expect(conv(one("var", "k"), one("kcal"))).toMatchObject({ powers: ["var", "W"] });
    // a sum of real and reactive power, no end slot
    expect(buildJob({ formula: "3*pasu1+4*pasu2", slots: [one("W", "k"), one("var", "k")] }, table)).toMatchObject({ powers: ["W", "var"] });
    for (const ok of [conv(one("VA", "k"), one("VA")), conv(one("var"), one("var", "k")), conv(one("W", "k"), one("TR")),
      buildJob({ formula: "230*pasu1*2*pasu2", slots: [one("V"), one("A")], end: one("VA") }, table),
      buildJob({ formula: "230*pasu1*2*pasu2*3*pasu3", slots: [one("V"), one("A"), one("s")], end: one("J") }, table),
      buildJob({ formula: "5*pasu1*2*pasu2", slots: [one("N"), one("m")], end: one("J") }, table),
      buildJob({ formula: "2*pasu1*3*pasu2", slots: [one("W", "k"), one("h")], end: one("J", "M") }, table)]) {
      expect("error" in ok).toBe(false);
      expect(ok).not.toHaveProperty("powers");
    }
    expect(unitErrorMessage({ error: "power" })).toBe("VA, var and W differ by the power factor");
  });
  it("G161 fix 2: a product or quotient of kinds of power (P/S, Q/P) is a number, not a conversion: no powers; a sum keeps them", () => {
    const one = (u: string, prefix?: string) => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit: u }] });
    const job = (formula: string, slots: ReturnType<typeof one>[], end?: ReturnType<typeof one>) => buildJob({ formula, slots, ...(end ? { end } : {}) }, table);
    for (const ok of [job("3*pasu1/(5*pasu2)", [one("W", "k"), one("VA", "k")]), job("4*pasu1/(3*pasu2)", [one("var", "k"), one("W", "k")]),
      job("4*pasu1/(5*pasu2)", [one("var", "k"), one("VA", "k")]), job("atan2(4*pasu1,3*pasu2)", [one("var", "k"), one("W", "k")], one("deg")),
      job("2*pasu1*3*pasu2/(4*pasu3)", [one("VA", "k"), one("h"), one("W", "k")], one("s"))]) {
      expect("error" in ok).toBe(false);
      expect(ok).not.toHaveProperty("powers");
    }
    // a sum inside a bracket, or a minus, still mixes them; an end slot of another kind too
    expect(job("(3*pasu1+4*pasu2)*2", [one("W", "k"), one("var", "k")])).toMatchObject({ powers: ["W", "var"] });
    expect(job("3*pasu1-4*pasu2/(5*pasu3)*pasu3", [one("W", "k"), one("var", "k"), one("h")])).toMatchObject({ powers: ["W", "var"] });
    expect(job("3*pasu1/(5*pasu2)*pasu2", [one("W", "k"), one("VA", "k")], one("W"))).toMatchObject({ powers: ["W", "VA"] });
  });
  it("G161f1 (Opus pass 60, decided): a sum whose terms name different kinds is refused, P/S + Q/S and √(P² + Q²) included", () => {
    const one = (u: string, prefix?: string) => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit: u }] });
    const job = (formula: string, slots: ReturnType<typeof one>[], end?: ReturnType<typeof one>) => buildJob({ formula, slots, ...(end ? { end } : {}) }, table);
    // kinds read from the text cannot tell a ratio from a power in disguise (3 kW + 2 kVA·4 kvar/(1 kvar) adds S to P)
    expect(job("3*pasu1/(5*pasu2)+4*pasu3/(5*pasu4)", [one("W", "k"), one("VA", "k"), one("var", "k"), one("VA", "k")])).toMatchObject({ powers: ["W", "VA", "var"] });
    expect(job("3*pasu1+2*pasu2*4*pasu3/(1*pasu4)", [one("W", "k"), one("VA", "k"), one("var", "k"), one("var", "k")])).toMatchObject({ powers: ["W", "VA", "var"] });
    expect(job("sqrt((3*pasu1)^2+(4*pasu2)^2)", [one("W", "k"), one("var", "k")], one("VA", "k"))).toMatchObject({ powers: ["W", "var", "VA"] });
    expect(job("sqrt((3*pasu1)^2+(4*pasu2)^2)", [one("W", "k"), one("var", "k")])).toMatchObject({ powers: ["W", "var"] });
  });
  it("G25: rev is a pure count of cycles and rpm is 1 rev/min", () => {
    expect(table.units.get("rev")).toMatchObject({ si: "1", dim: "" });
    expect(table.units.get("rpm")).toMatchObject({ si: "1/60", dim: "s-1" });
  });
  it("a compound unit of the index is one factor", () => {
    expect(slotGiac({ tokens: [{ unit: "km/h" }] }, table)).toBe("(((5/18)*pasdimL^(1)*pasdimT^(-1)))");
  });
  it("the end slot and the constants (an uncertain one makes the job inexact)", () => {
    const job = buildJob({ formula: "pask1*pask2*pasu1", slots: [{ tokens: [{ unit: "s" }] }], consts: ["c", "G"], end: { tokens: [{ unit: "m" }] } }, table);
    expect(job).toMatchObject({
      expr: "((299792458)*pasdimL^(1)*pasdimT^(-1))*((6.67430E-11)*pasdimM^(-1)*pasdimL^(3)*pasdimT^(-2))*(((1)*pasdimT^(1)))",
      end: "(((1)*pasdimL^(1)))",
      inexact: true,
    });
    expect(buildJob({ formula: "2*pask1", slots: [], consts: ["c"] }, table)).toMatchObject({ inexact: false });
  });
  it("refuses an absolute temperature, a logarithmic unit and a unit with no factor, naming it", () => {
    const refuse = (u: string, formula = "2*pasu1*3") => buildJob({ formula, slots: [{ tokens: [{ unit: u }] }] }, table);
    expect(refuse("oC")).toEqual({ error: "temperature", unit: "°C" });
    expect(refuse("dB")).toEqual({ error: "logarithmic", unit: "dB" });
    expect(refuse("dBm", "2+pasu1")).toEqual({ error: "logarithmic", unit: "dBm" });
    expect(refuse("oC", "2+3*pasu1")).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(refuse("oC", "2*pasu1+pasu2")).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ prefix: "k", unit: "dB" }] }] }, table)).toEqual({ error: "logarithmic", unit: "dB" });
    expect(refuse("hp", "2*pasu1")).toEqual({ error: "nofactor", unit: "hp" });
    expect(unitErrorMessage({ error: "nofactor", unit: "hp" })).toBe("No exact factor for hp yet");
    expect(unitErrorMessage({ error: "temperature", unit: "°C" })).toBe("Use K or Δ°C for a temperature difference");
    expect(unitErrorMessage({ error: "logarithmic", unit: "dB" })).toBe("dB converts only");
  });
  it("an absolute temperature or a logarithmic unit alone is its kelvin or ratio value; at the end, offset or level", () => {
    const one = (u: string, formula = "20*pasu1") => buildJob({ formula, slots: [{ tokens: [{ unit: u }] }] }, table);
    expect(one("oC")).toEqual({ expr: "(((1)*(20)+(5463/20))*pasdimK^(1))", number: "(((1)*(20)+(5463/20)))", inexact: false, absTemp: true, sourceDim: "K1" });
    expect(one("oC", "-(1+2)*3*pasu1")).toMatchObject({ expr: "(((1)*(-(1+2)*3)+(5463/20))*pasdimK^(1))" });
    expect(one("dB", "pasu1")).toEqual({ error: "logarithmic", unit: "dB" });
    expect(one("Np", "3*pasu1")).toEqual({ error: "logarithmic", unit: "Np" });
    expect(one("dBm", "3*pasu1")).toMatchObject({ expr: expect.stringContaining("pasup((3)/10)") });
    expect(one("oC", "1.5e-3*pasu1")).toMatchObject({ expr: expect.stringContaining("(1.5e-3)") });
    expect(one("oC", "2e3-1*pasu1")).toMatchObject({ error: "absoluteInSum" });
    expect(one("oC", "pasupm(20,0.5)*pasu1")).toMatchObject({ absTemp: true, inexact: true, unc: { vars: [{ name: "pasv1", value: "20", sigma: "0.5" }] } });
    expect(one("oC", "pasupm(20,0.5)*pasu1")).toMatchObject({ expr: expect.stringContaining("(20)") });
    expect(one("oC", "pasupm(20,0.5)*2*pasu1")).toMatchObject({ error: "temperature" });
    // R115: a chip keeps its minus outside its call, as the parser writes −chip °C
    expect(one("oC", "(-pasupm((20),(1/2),pasr_1))*pasu1")).toMatchObject({ absTemp: true, unc: { expr: expect.stringContaining("(-pasv1)"), vars: [{ name: "pasv1", value: "(20)" }] } });
    expect(one("oC", "(-pasupm((20),(1/2),pasr_1))*pasu1")).toMatchObject({ expr: expect.stringContaining("(-((20)))") });
    expect(one("dB", "pasupm(3,0.1)*pasu1")).toEqual({ error: "logarithmic", unit: "dB" });
    const to = (u: string) => buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ unit: "m" }] }], end: { tokens: [{ unit: u }] } }, table);
    expect(to("oC")).toMatchObject({ end: "((1)*pasdimK^(1))", endOffset: "5463/20" });
    expect(to("dBm")).toMatchObject({ end: "((1/1000)*pasdimM^(1)*pasdimL^(2)*pasdimT^(-3))", endLog: "10*log10(pasux)" });
    expect(to("Np")).toMatchObject({ endLog: "ln(pasux)" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ unit: "m" }] }], end: { tokens: [{ unit: "dB" }, { unit: "m" }] } }, table)).toEqual({ error: "logarithmic", unit: "dB" });
  });
  it("G370: T1 − T2 of one scale is a difference (its slots intervals); of two scales refused, naming them", () => {
    const oC = { tokens: [{ unit: "oC" }] };
    const job = (formula: string, slots: UnitSlot[] = [oC, oC], end?: UnitSlot) => buildJob({ formula, slots, ...(end ? { end } : {}) }, table);
    const k = ["(((1)*(80)+(5463/20)))", "(((1)*(20)+(5463/20)))"];
    const sc = factorTable([unit("oC", "1+5463/20", "K1", "°C"), unit("oF", "5/9+45967/180", "K1", "°F"), unit("K", "1", "K1"), unit("oR", "5/9", "K1", "°R")]);
    expect(job("80*pasu1-20*pasu2")).toMatchObject({ expr: "80*(((1)*pasdimK^(1)))-20*(((1)*pasdimK^(1)))", kelvin: k });
    expect(job("80*pasu1-20*pasu2")).not.toHaveProperty("absTemp");
    expect(job("(80*pasu1)-(20*pasu2)")).toMatchObject({ kelvin: k });
    expect(job("((80*pasu1-20*pasu2))")).toMatchObject({ kelvin: k });
    expect(job("-80*pasu1-20*pasu2")).toMatchObject({ kelvin: ["(((1)*(-80)+(5463/20)))", k[1]] });
    expect(job("pasupm(80,0.5)*pasu1-(-pasupm((20),(1/2),pasr_1))*pasu2")).toMatchObject({ kelvin: ["(((1)*((80))+(5463/20)))", "(((1)*((-((20))))+(5463/20)))"], unc: { vars: [{ value: "80" }, { value: "(20)" }] } });
    expect(buildJob({ formula: "80*pasu1-20*pasu2", slots: [oC, oC], end: { tokens: [{ unit: "K" }] } }, sc)).toMatchObject({ kelvin: k, end: "(((1)*pasdimK^(1)))" });
    // an absolute end slot would read the difference as a temperature
    expect(job("80*pasu1-20*pasu2", [oC, oC], oC)).toEqual({ error: "temperature", unit: "°C" });
    for (const f of ["80*pasu1+20*pasu2", "80*pasu1-20*pasu1*pasu2", "80*pasu1*20-pasu2", "x*pasu1-20*pasu2", "80*pasu1-20*pasu2,1", "-(80*pasu1)-20*pasu2", "2*80*pasu1-20*pasu2", "80*pasu1-20/2*pasu2"])
      expect(job(f)).toEqual({ error: "absoluteInSum", unit: "°C" });
    // G577: ΔT + T is a temperature
    expect(job("(80*pasu1-20*pasu2)+5*pasu3", [oC, oC, oC])).toMatchObject({ absTemp: true, kelvin: ["(((1)*(5)+(5463/20)))", ...k] });
    expect(job("80*pasu1-20*pasu2", [oC, { tokens: [{ prefix: "k", unit: "oC" }] }])).toEqual({ error: "absoluteInSum", unit: "°C" });
    const two = (a: string, b: string) => buildJob({ formula: "300*pasu1-20*pasu2", slots: [{ tokens: [{ unit: a }] }, { tokens: [{ unit: b }] }] }, sc);
    expect(two("K", "oC")).toEqual({ error: "scales", units: ["K", "°C"] });
    expect(two("oC", "oF")).toEqual({ error: "scales", units: ["°C", "°F"] });
    expect(unitErrorMessage({ error: "scales", units: ["K", "°C"] })).toBe("K and °C are two scales: write both temperatures in one");
    // K − K and K − °R have no offset: differences as before
    expect(two("K", "K")).not.toHaveProperty("kelvin");
    expect(two("K", "oR")).not.toHaveProperty("error");
  });
  it("G385: a bracketed T1 − T2 of one scale takes part in arithmetic; an absolute temperature outside it stays refused", () => {
    const one = (unit: string): UnitSlot => ({ tokens: [{ unit }] });
    const [oC, oF, K] = [one("oC"), one("oF"), one("K")] as const;
    const sc = factorTable([unit("oC", "1+5463/20", "K1", "°C"), unit("oF", "5/9+45967/180", "K1", "°F"), unit("K", "1", "K1"), unit("oR", "5/9", "K1", "°R")]);
    const job = (formula: string, slots: UnitSlot[], end?: UnitSlot) => buildJob({ formula, slots, ...(end ? { end } : {}) }, sc);
    const iv = "(((1)*pasdimK^(1)))";
    const k = ["(((1)*(80)+(5463/20)))", "(((1)*(20)+(5463/20)))"];
    expect(job("(80*pasu1-20*pasu2)+5*pasu3", [oC, oC, K])).toMatchObject({ expr: `(80*${iv}-20*${iv})+5*${iv}`, kelvin: k });
    expect(job("2*(80*pasu1-20*pasu2)", [oC, oC])).toMatchObject({ expr: `2*(80*${iv}-20*${iv})`, kelvin: k });
    expect(job("(80*pasu1-20*pasu2)^2", [oC, oC])).toMatchObject({ kelvin: k });
    expect(job("((80*pasu1-20*pasu2))/2", [oC, oC])).toMatchObject({ kelvin: k });
    expect(job("abs((80*pasu1-20*pasu2))", [oC, oC])).toMatchObject({ kelvin: k });
    // two groups, each of one scale: both pairs of temperatures are checked against 0 K
    expect(job("(80*pasu1-20*pasu2)-(50*pasu3-32*pasu4)", [oC, oC, oF, oF])).toMatchObject({ kelvin: [...k, "(((5/9)*(50)+(45967/180)))", "(((5/9)*(32)+(45967/180)))"] });
    expect(job("(pasupm(80,0.5)*pasu1-pasupm(20,0.5)*pasu2)*2", [oC, oC])).toMatchObject({ kelvin: ["(((1)*((80))+(5463/20)))", "(((1)*((20))+(5463/20)))"], unc: { vars: [{ value: "80" }, { value: "20" }] } });
    // a call's bracket is no group: sin(80 °C − 20 °C) is not read as an interval
    expect(job("abs(80*pasu1-20*pasu2)", [oC, oC])).toEqual({ error: "temperature", unit: "°C" });
    // refused as before: an absolute temperature outside a group (but G577's T + ΔT), a sum, a product on a side, an absolute end slot
    expect(job("(80*pasu1-20*pasu2)+5*pasu3+5*pasu4", [oC, oC, oC, oC])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("(80*pasu1+20*pasu2)*2", [oC, oC])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("(2*80*pasu1-20*pasu2)*2", [oC, oC])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("(80*pasu1-20*pasu2)*2", [oC, oC], oC)).toEqual({ error: "temperature", unit: "°C" });
    // two scales in a group: G370's message
    expect(job("(300*pasu1-20*pasu2)*2", [K, oC])).toEqual({ error: "scales", units: ["K", "°C"] });
    expect(job("(80*pasu1-20*pasu2)*(80*pasu3-20*pasu4)", [oC, oC, oC, oF])).toEqual({ error: "scales", units: ["°C", "°F"] });
    // no brackets in a longer formula: the refusal asks for them
    expect(job("80*pasu1-20*pasu2+5*pasu3", [oC, oC, K])).toEqual({ error: "bracket" });
    expect(job("5*pasu3+80*pasu1-20*pasu2", [oC, oC, K])).toEqual({ error: "bracket" });
    expect(job("(80*pasu1-20*pasu2+5*pasu3)*2", [oC, oC, K])).toEqual({ error: "bracket" });
    expect(job("80*pasu1-20*pasu2*2", [oC, oC])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(unitErrorMessage({ error: "bracket" })).toBe("Put the temperature difference in brackets: (T1 − T2)");
  });
  it("G577: an absolute temperature in a sum is refused with words that say what to do, not \"use K\"", () => {
    const one = (unit: string): UnitSlot => ({ tokens: [{ unit }] });
    const sc = factorTable([unit("oC", "1+5463/20", "K1", "°C"), unit("oF", "5/9+45967/180", "K1", "°F"), unit("K", "1", "K1")]);
    const job = (formula: string, slots: UnitSlot[], end?: UnitSlot) => buildJob({ formula, slots, ...(end ? { end } : {}) }, sc);
    expect(job("20*pasu1+30*pasu2", [one("oC"), one("oC")])).toEqual({ error: "absoluteInSum", unit: "°C" });
    // the one that breaks the sum is named: 5 °F meant as a difference
    expect(job("20*pasu1+5*pasu2", [one("oC"), one("oF")])).toEqual({ error: "absoluteInSum", unit: "°F" });
    expect(job("(20*pasu1+30*pasu2)*2", [one("oC"), one("oC")])).toEqual({ error: "absoluteInSum", unit: "°C" });
    const words = unitErrorMessage({ error: "absoluteInSum", unit: "°C" });
    expect(words).toBe("°C here is a temperature, not a difference: write a difference in K or as (T1 − T2)");
    expect(words).not.toBe(unitErrorMessage({ error: "temperature", unit: "°C" }));
    // no sum: the old words (5 °C · 2, °C⁻¹ in J/(kg·°C) is an interval)
    expect(job("5*pasu1*2", [one("oC")])).toEqual({ error: "temperature", unit: "°C" });
    expect(job("sin(20*pasu1+1)", [one("oC")])).toEqual({ error: "temperature", unit: "°C" });
    expect(job("1*pasu1", [{ tokens: [{ unit: "K" }, { unit: "oC" }], per: 1 }])).not.toHaveProperty("error");
  });
  it("G917 (owner, 2026-12-24): T + ΔT with no end slot is shown in the absolute one's unit; in K when the sum starts with a K difference, and as a side of an equation", () => {
    const one = (unit: string): UnitSlot => ({ tokens: [{ unit }] });
    const [oC, oF, K] = [one("oC"), one("oF"), one("K")] as const;
    const sc = factorTable([unit("oC", "1+5463/20", "K1", "°C"), unit("oF", "5/9+45967/180", "K1", "°F"), unit("K", "1", "K1")]);
    const job = (formula: string, slots: UnitSlot[], end?: UnitSlot) => buildJob({ formula, slots, ...(end ? { end } : {}) }, sc);
    expect(job("20*pasu1+5*pasu2", [oC, K])).toMatchObject({ endUnit: "°C", endSlot: oC, end: "((1)*pasdimK^(1))", endOffset: "5463/20" });
    expect(job("20*pasu1-5*pasu2", [oC, K])).toMatchObject({ endUnit: "°C", endOffset: "5463/20" });
    expect(job("68*pasu1+5*pasu2", [oF, K])).toMatchObject({ endUnit: "°F", endOffset: "45967/180" });
    expect(job("(80*pasu1-70*pasu2)+20*pasu3", [oC, oC, oC])).toMatchObject({ endUnit: "°C" });
    expect(job("5*pasu1+20*pasu2", [K, oC])).not.toHaveProperty("end");
    // the end slot typed wins
    expect(job("20*pasu1+5*pasu2", [oC, K], K)).toMatchObject({ endUnit: "K" });
    // both sides of an equation stay in one unit, K
    const eq = job("20*pasu1+5*pasu2=20*pasu3", [oC, K, oC]) as { sides: object[] };
    for (const side of eq.sides) expect(side).not.toHaveProperty("end");
  });
  it("G577 (owner, 2026-11-16): T + ΔT is a temperature: one absolute term, not subtracted, the rest intervals in K or bracketed differences", () => {
    const one = (unit: string): UnitSlot => ({ tokens: [{ unit }] });
    const [oC, oF, K] = [one("oC"), one("oF"), one("K")] as const;
    const sc = factorTable([unit("oC", "1+5463/20", "K1", "°C"), unit("oF", "5/9+45967/180", "K1", "°F"), unit("K", "1", "K1")]);
    const job = (formula: string, slots: UnitSlot[], end?: UnitSlot) => buildJob({ formula, slots, ...(end ? { end } : {}) }, sc);
    const iv = "(((1)*pasdimK^(1)))";
    const t20 = "(((1)*(20)+(5463/20)))";
    // the absolute slot as an interval, plus its scale's offset in K; A in K checked against 0 K, the result too (absTemp)
    expect(job("20*pasu1+5*pasu2", [oC, K])).toMatchObject({ expr: `(20*${iv}+5*${iv})+((5463/20)*pasdimK^(1))`, number: "(20*(((1)))+5*(((1))))+((5463/20))", inexact: false,
      check: `pasz1*${iv}+pasz2*${iv}`, checkSum: true, kelvin: [t20], absTemp: true, sourceDim: "K1" });
    // an absolute end slot is allowed: 25 °C
    expect(job("20*pasu1+5*pasu2", [oC, K], oC)).toMatchObject({ absTemp: true, end: "((1)*pasdimK^(1))", endOffset: "5463/20" });
    expect(job("5*pasu1+20*pasu2", [K, oC])).toMatchObject({ absTemp: true, kelvin: [t20] });
    expect(job("20*pasu1+5*pasu2-2*pasu3", [oC, K, K])).toMatchObject({ absTemp: true, kelvin: [t20] });
    // K22: 80 °C − 5 K (was two scales)
    expect(job("80*pasu1-5*pasu2", [oC, K], oC)).toMatchObject({ absTemp: true, kelvin: ["(((1)*(80)+(5463/20)))"], endOffset: "5463/20" });
    expect(job("-20*pasu1+5*pasu2", [oC, K])).toMatchObject({ absTemp: true, kelvin: ["(((1)*(-20)+(5463/20)))"] });
    expect(job("(20*pasu1+5*pasu2)", [oC, K])).toMatchObject({ absTemp: true });
    // °F: its factor on the slot, its offset added
    expect(job("68*pasu1+5*pasu2", [oF, K])).toMatchObject({ expr: "(68*(((5/9)*pasdimK^(1)))+5*(((1)*pasdimK^(1))))+((45967/180)*pasdimK^(1))", absTemp: true });
    // G385's bracketed difference as the interval: its temperatures checked too
    expect(job("20*pasu1+(80*pasu2-70*pasu3)", [oC, oC, oC])).toMatchObject({ absTemp: true, kelvin: [t20, "(((1)*(80)+(5463/20)))", "(((1)*(70)+(5463/20)))"] });
    expect(job("(80*pasu1-70*pasu2)+20*pasu3", [oC, oC, oC])).toMatchObject({ absTemp: true });
    // ± on the temperature: σ through the interval factor, the offset a constant
    expect(job("pasupm(20,0.5)*pasu1+5*pasu2", [oC, K])).toMatchObject({ absTemp: true, inexact: true, kelvin: ["(((1)*((20))+(5463/20)))"], unc: { vars: [{ value: "20", sigma: "0.5" }] } });
    // controls: two absolutes, a temperature subtracted or scaled, two scales, a sum in a product, an end slot of an interval sum
    expect(job("20*pasu1+30*pasu2", [oC, oC])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("20*pasu1+5*pasu2", [oC, oF])).toEqual({ error: "absoluteInSum", unit: "°F" });
    // a temperature subtracted: K − °C reads as two temperatures, G370's words (td12); among more terms ours
    expect(job("5*pasu1-20*pasu2", [K, oC])).toEqual({ error: "scales", units: ["K", "°C"] });
    expect(job("5*pasu1+1*pasu3-20*pasu2", [K, oC, K])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("2*20*pasu1+5*pasu2", [oC, K])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("(20*pasu1+5*pasu2)*2", [oC, K])).toEqual({ error: "absoluteInSum", unit: "°C" });
    expect(job("20*pasu1+5*pasu2", [oC, { tokens: [{ unit: "K" }, { unit: "K" }] }])).toEqual({ error: "absoluteInSum", unit: "°C" });
    // 2·(20 °C) and 20 °C·2 stay refused (2*20*pasu1 is (2·20) °C, the number typed before the slot, as before)
    expect(job("2*(20*pasu1)", [oC])).toEqual({ error: "temperature", unit: "°C" });
    expect(job("20*pasu1*2", [oC])).toEqual({ error: "temperature", unit: "°C" });
    expect(job("20*pasu1+(80*pasu2-70*pasu3)", [oC, oC, oF])).toEqual({ error: "scales", units: ["°C", "°F"] });
    expect(job("80*pasu1-20*pasu2", [oC, oC], oC)).toEqual({ error: "temperature", unit: "°C" });
  });
  it("refuses a request that does not fit together", () => {
    const one = { tokens: [{ unit: "m" }] };
    expect(buildJob({ formula: "2*pasu1*pasu2", slots: [one] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "2", slots: [one] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [] }] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ unit: "m" }], per: 1 }] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ unit: "m", power: "x" }] }] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "2*pasu1", slots: [{ tokens: [{ unit: "nope" }] }] }, table)).toMatchObject({ error: "engine" });
    expect(buildJob({ formula: "pasans*pasu1", slots: [one] }, table)).toMatchObject({ error: "engine" });
  });
});

describe("dimensions (G16)", () => {
  it("keys as the index writes them, text as a message writes them", () => {
    expect(parseDimKey("A-1kg1m2s-5/2")).toEqual(new Map([["A", "-1"], ["kg", "1"], ["m", "2"], ["s", "-5/2"]]));
    expect(dimKeyOf(["1", "1", "-2", "0", "0", "0", "0", "0", "0", "0"])).toBe("kg1m1s-2");
    expect(dimKeyOf(["0", "2", "-3", "0", "-1", "-1", "0", "0", "0", "0"])).toBe("K-1m2mol-1s-3");
    expect(dimKeyOf(Array(10).fill("0"))).toBe("");
    expect(dimensionText("kg1m2s-2")).toBe("M·L²·T⁻²");
    expect(dimensionText("m1s-1")).toBe("L·T⁻¹");
    expect(dimensionText("rad1s-1")).toBe("T⁻¹·angle");
    expect(dimensionText("A-1kg1m2s-5/2")).toBe("M·L²·T^(-5/2)·I⁻¹");
    expect(dimensionText("")).toBe("1");
    expect(unitErrorMessage({ error: "dimension", dims: ["m1", "s1"] })).toBe("Units don't match: L vs T");
    // G391: a pure number's side in words (the dimension text keeps "1"); the end slot's mismatch names both units first
    expect(unitErrorMessage({ error: "dimension", dims: ["m1", ""] })).toBe("Units don't match: L vs a pure number");
    expect(unitErrorMessage({ error: "dimension", dims: ["kg1m2s-2", "kg1m2s-3"], end: true, units: ["J", "W"] })).toBe("Units don't match: J vs W (M·L²·T⁻² vs M·L²·T⁻³)");
    expect(unitErrorMessage({ error: "dimension", dims: ["", "s1"], end: true, units: ["", "s"] })).toBe("Units don't match: a pure number vs s (a pure number vs T)");
    expect(unitErrorMessage({ error: "cycle", unit: "rpm" })).toBe("rpm counts turns: write tr/min for an angular speed");
    expect(unitErrorMessage({ error: "cycle", unit: "rev" })).toBe("rev counts turns: write tr for an angle");
  });
});

describe("the number part (G319)", () => {
  it("each slot and constant as its factor: no dimension symbol, decimals as typed", () => {
    const job = buildJob({ formula: "1.5*pasu1/(pasu2)*pask1", slots: [{ tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }], per: 1 }, { tokens: [{ unit: "s", power: "2" }] }], consts: ["c"] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.number).toBe("1.5*(((1000)*(1))*((3600))^(-1))/((((1))^(2)))*((299792458))");
  });
  it("rad is 1/pasdeg, so the parser's degree factor reads an angle in rad as it is", () => {
    const job = buildJob({ formula: "sin(pasdeg*(30*pasu1))", slots: [{ tokens: [{ unit: "deg" }] }] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.number).toBe("sin(pasdeg*(30*(((pi/180)*(1/pasdeg)^(1)))))");
  });
  it("an uncertain value is its value; an absolute temperature its K", () => {
    const pm = buildJob({ formula: "pasupm(12.34,0.05)*pasu1", slots: [{ tokens: [{ unit: "m" }] }] }, table);
    if ("error" in pm) throw new Error(pm.error);
    expect(pm.number).toBe("(12.34)*(((1)))");
    const t = buildJob({ formula: "20*pasu1", slots: [{ tokens: [{ unit: "oC" }] }] }, table);
    if ("error" in t) throw new Error(t.error);
    expect(t.number).toBe("(((1)*(20)+(5463/20)))");
  });
});

describe("uncertain inputs (G18)", () => {
  it("pasupm(value,sigma) is a symbol for the worker and its value for the nominal text", () => {
    const job = buildJob({ formula: "pasupm(12.34,0.05)*pasu1*pasupm(3.2,0.1)*pasu2", slots: [{ tokens: [{ unit: "m" }] }, { tokens: [{ unit: "m" }] }] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.inexact).toBe(true);
    expect(job.unc?.vars).toEqual([{ name: "pasv1", value: "12.34", sigma: "0.05" }, { name: "pasv2", value: "3.2", sigma: "0.1" }]);
    expect(job.unc?.expr).toBe("pasv1*(((1)*pasdimL^(1)))*pasv2*(((1)*pasdimL^(1)))");
    expect(job.expr).toBe("(12.34)*(((1)*pasdimL^(1)))*(3.2)*(((1)*pasdimL^(1)))");
  });
  it("commas inside the value and a nested call are kept apart", () => {
    const job = buildJob({ formula: "pasupm(max(1,2),0.1)*pasu1", slots: [{ tokens: [{ unit: "m" }] }] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.unc?.vars[0]).toEqual({ name: "pasv1", value: "max(1,2)", sigma: "0.1" });
  });
  it("a constant with a CODATA uncertainty is an input once, however often it is used; c has none", () => {
    const job = buildJob({ formula: "pask1*pask1*pask2", slots: [], consts: ["G", "c"] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.unc?.vars).toEqual([{ name: "pasv1", value: "6.67430E-11", sigma: "1.5E-15", key: "G" }]);
    expect(job.unc?.expr).toBe("(pasv1*pasdimM^(-1)*pasdimL^(3)*pasdimT^(-2))*(pasv1*pasdimM^(-1)*pasdimL^(3)*pasdimT^(-2))*((299792458)*pasdimL^(1)*pasdimT^(-1))");
  });
  it("G81: a constant with a basis enters as its basis, each leaf an input once, shared between constants", () => {
    const a = { fine_structure: { value: "7.3E-3", unc: "1E-12" }, exact_leaf: { value: "2", unc: "0" } };
    const t = factorTable([
      { id: "const:mu", kind: "const", names: ["mu"], title: "mu", value: "1.2E-6", unc: "2E-16", basis: "pasl_exact_leaf*pasl_fine_structure", basisLeaves: a, dim: "kg1", tier: 0, insert: "\\const{mu}{mu}" },
      { id: "const:eps", kind: "const", names: ["eps"], title: "eps", value: "8.8E-12", unc: "1E-21", basis: "1/pasl_fine_structure", basisLeaves: a, dim: "kg-1", tier: 0, insert: "\\const{eps}{eps}" },
    ]);
    const job = buildJob({ formula: "pask1*pask2", slots: [], consts: ["mu", "eps"] }, t);
    if ("error" in job) throw new Error(job.error);
    expect(job.unc?.vars).toEqual([{ name: "pasv1", value: "7.3E-3", sigma: "1E-12", key: "pasl_fine_structure" }]);
    expect(job.unc?.expr).toBe("(((2)*pasv1)*pasdimM^(1))*((1/pasv1)*pasdimM^(-1))");
    expect(job.expr).toBe("(((2)*(7.3E-3))*pasdimM^(1))*((1/(7.3E-3))*pasdimM^(-1))");
  });
  it("R115: a chip's key makes one input per key, wherever the chip stands; a typed ± stays an input of its own", () => {
    const m = { tokens: [{ unit: "m" }] };
    const once = buildJob({ formula: "pasupm(12.34,0.05,pasr_1)*pasu1-pasupm(12.34,0.05,pasr_1)*pasu2", slots: [m, m] }, table);
    if ("error" in once) throw new Error(once.error);
    expect(once.unc?.vars).toEqual([{ name: "pasv1", value: "12.34", sigma: "0.05", key: "pasr_1" }]);
    expect(once.unc?.expr).toBe("pasv1*(((1)*pasdimL^(1)))-pasv1*(((1)*pasdimL^(1)))");
    const two = buildJob({ formula: "pasupm(12.34,0.05,pasr_1)*pasu1-pasupm(12.34,0.05,pasr_2)*pasu2", slots: [m, m] }, table);
    if ("error" in two) throw new Error(two.error);
    expect(two.unc?.vars.map((v) => v.name)).toEqual(["pasv1", "pasv2"]);
    const typed = buildJob({ formula: "pasupm(12.34,0.05)*pasu1-pasupm(12.34,0.05)*pasu2", slots: [m, m] }, table);
    if ("error" in typed) throw new Error(typed.error);
    expect(typed.unc?.vars.map((v) => v.name)).toEqual(["pasv1", "pasv2"]);
    // one key with two values or a key that is not a chip's name is not the parser's: refused
    expect("error" in buildJob({ formula: "pasupm(1,0.1,pasr_1)*pasu1+pasupm(2,0.1,pasr_1)*pasu2", slots: [m, m] }, table)).toBe(true);
    expect("error" in buildJob({ formula: "pasupm(1,0.1,x)*pasu1", slots: [m] }, table)).toBe(true);
    expect("error" in buildJob({ formula: "pasupm(1,0.1,pasr_1,2)*pasu1", slots: [m] }, table)).toBe(true);
  });
  it("R115 (fix round 1): the key follows the parser's own chip names, from the one CHIP_PREFIX (P20, G145)", () => {
    const m = { tokens: [{ unit: "m" }] };
    // a pasr_ name the parser never writes is refused
    expect("error" in buildJob({ formula: "pasupm(1,0.1,pasr_foo)*pasu1", slots: [m] }, table)).toBe(true);
    expect("error" in buildJob({ formula: "pasupm(1,0.1,pasr_)*pasu1", slots: [m] }, table)).toBe(true);
    expect("error" in buildJob({ formula: "pasupm(1,0.1,pasn_)*pasu1", slots: [m] }, table)).toBe(true);
    // R315: a stored name's value is the name, the engine's (no pas in it), its key pasn_<name>
    const named = buildJob({ formula: "pasupm((F),0.7,pasn_F)*pasu1+pasupm((F),0.7,pasn_F)*pasu1", slots: [m] }, table);
    if ("error" in named) throw new Error(named.error);
    expect(named.unc?.vars).toEqual([{ name: "pasv1", value: "(F)", sigma: "0.7", key: "pasn_F" }]);
    // every name chipName writes is a key: a result chip's and Ans's; R315: a stored name's with a unit (pasn_F)
    for (const k of ["res:7", ANS_KEY, "name:F"]) {
      const name = chipName(k)!;
      expect(name.startsWith(k === "name:F" ? NAME_PREFIX : CHIP_PREFIX)).toBe(true);
      expect(isChipName(name)).toBe(true);
      const job = buildJob({ formula: `pasupm(1,0.1,${name})*pasu1+pasupm(1,0.1,${name})*pasu2`, slots: [m, m] }, table);
      if ("error" in job) throw new Error(job.error);
      expect(job.unc?.vars.map((v) => v.name)).toEqual(["pasv1"]);
    }
  });
  it("G271: each input keeps the key the builder has (a constant's id, pasl_<leaf>, a chip's name; none typed), names and order as before", () => {
    const m = { tokens: [{ unit: "m" }] };
    const job = buildJob({ formula: "pasupm(1,0.1)*pasu1+pasupm(2,0.2,pasr_3)*pasu2+pasupm(1,0.1)*pasu3+pask1*pasupm(2,0.2,pasr_3)", slots: [m, m, m], consts: ["G"] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.unc?.vars.map((v) => [v.name, v.key])).toEqual([["pasv1", undefined], ["pasv2", "pasr_3"], ["pasv3", undefined], ["pasv4", "G"]]);
    expect(job.unc?.vars.filter((v) => v.key === undefined).every((v) => !("key" in v))).toBe(true);
    // R271: a typed value with a result chip as σ has no key (the chip is σ, not the input)
    const s = buildJob({ formula: "pasupm(1,0.2,pasws1)*pasu1", slots: [m], sigmas: [{ slot: 0, reliableDigits: null }] }, table);
    if ("error" in s) throw new Error(s.error);
    expect(s.unc?.vars).toEqual([{ name: "pasv1", value: "1", sigma: "0.2", chip: true }]);
  });
  it("a value without ± has no uncertainty; a malformed ± is refused", () => {
    const job = buildJob({ formula: "12.34*pasu1", slots: [{ tokens: [{ unit: "m" }] }] }, table);
    if ("error" in job) throw new Error(job.error);
    expect(job.unc).toBeUndefined();
    expect(job.inexact).toBe(false);
    expect("error" in buildJob({ formula: "pasupm(1)*pasu1", slots: [{ tokens: [{ unit: "m" }] }] }, table)).toBe(true);
  });
});

describe("the dimension check's text (G35)", () => {
  const m = { tokens: [{ unit: "m" }] };
  const s = { tokens: [{ unit: "s" }] };
  const M = "(((1)*pasdimL^(1)))";
  const T = "(((1)*pasdimT^(1)))";
  const job = (formula: string, slots = [m, s], end?: typeof m) => {
    const j = buildJob({ formula, slots, ...(end ? { end } : {}) }, table);
    if ("error" in j) throw new Error(unitErrorMessage(j));
    return j;
  };
  it("each term with a slot gets its own symbol for its numbers, so 0 m + 1 s keeps both terms", () => {
    const j = job("0*pasu1+1*pasu2");
    expect(j.expr).toBe(`0*${M}+1*${T}`);
    expect(j.check).toBe(`pasz1*${M}+pasz2*${T}`);
    expect(j.checkSum).toBe(true);
  });
  it("terms that cancel, a slot alone, a bracketed 0 and a ± value each get one", () => {
    expect(job("5*pasu1-5*pasu1+pasu2").check).toBe(`pasz1*${M}-pasz2*${M}+pasz3*${T}`);
    expect(job("(5-5)*pasu1+pasu2").check).toBe(`pasz1*${M}+pasz2*${T}`);
    expect(job("pasupm(0,0.1)*pasu1", [m]).check).toBe(`pasz1*${M}`);
  });
  it("a number below the ÷ goes too; a minus in front and E notation stay one term", () => {
    expect(job("1*pasu1/(0*pasu2)").check).toBe(`pasz2*${M}/(pasz1*${T})`);
    expect(job("-1.5e-3*pasu1", [m]).check).toBe(`-pasz1*${M}`);
    expect(job("-1.5e-3*pasu1", [m]).checkSum).toBeUndefined();
  });
  it("inside a function each argument is checked; a power without a slot is kept", () => {
    expect(job("max(1*pasu1,50*pasu2)", [m, m]).check).toBe(`pasz3*max(pasz1*${M},pasz2*${M})`);
    expect(job("max(1*pasu1,50*pasu2)", [m, m]).checkSum).toBeUndefined();
    expect(job("pasu1^(pasupm(2,0.1))", [m]).check).toBe(`pasz1*${M}^((2))`);
    expect(job("(2*pasu1)^(1/2)+3*pasu2^(1/2)", [m, m]).check).toBe(`pasz2*(pasz1*${M})^(1/2)+pasz3*${M}^(1/2)`);
  });
  it("−(5 °C) is told to put the minus on the number; −5 °C converts", () => {
    const oC = { tokens: [{ unit: "oC" }] };
    const r = buildJob({ formula: "-(5*pasu1)", slots: [oC] }, table);
    expect("error" in r && unitErrorMessage(r)).toBe("Put the minus on the number, not before the bracket around °C");
    const pm = buildJob({ formula: "-(pasupm(20,0.5)*pasu1)", slots: [oC] }, table);
    expect("error" in pm && pm.error).toBe("minus");
    expect("error" in buildJob({ formula: "-5*pasu1", slots: [oC] }, table)).toBe(false);
    const sum = buildJob({ formula: "-(5*pasu1)+2", slots: [oC] }, table);
    expect("error" in sum && sum.error).toBe("absoluteInSum");
  });
});

describe("G369: a ratio unit (%, ‰, ppm, ppb) in the shown unit", () => {
  // the index's `ratio` flag (find/units.yaml; ratio.test.ts checks the real index carries it)
  const ratio = (id: string, si: string, symbol = id): IndexItem => ({ ...unit(id, si, "", symbol), ratio: true });
  const t = factorTable([
    unit("m", "1", "m1"), unit("s", "1", "s1"), unit("rev", "1", ""), ratio("percent", "1/100", "\\%"), ratio("permille", "1/1000", "‰"), ratio("ppm", "1/1000000"),
    pfx("k", "1000"),
  ]);
  const shown = (slots: UnitSlot[]): string[] => shownUnits({ formula: "", slots }, t).map((u) => `${u.text} ${u.dim} ${u.factor}`);
  it("alone it is shown as typed, by its symbol (% from the chip's \\%)", () => {
    expect(shown([{ tokens: [{ unit: "percent" }] }])).toEqual(["%  1/100"]);
    expect(shown([{ tokens: [{ unit: "permille" }] }])).toEqual(["‰  1/1000"]);
  });
  it("beside another unit it drops out: 5 % · 200 m is shown in m, not %·m", () => {
    expect(shown([{ tokens: [{ unit: "percent" }] }, { tokens: [{ unit: "m" }] }])[0]).toBe("m m1 1");
    expect(shown([{ tokens: [{ unit: "ppm" }, { prefix: "k", unit: "m" }] }])[0]).toBe("km m1 1000");
  });
  it("two ratios are no product unit (‰·%): each slot alone, the first term's first", () => {
    expect(shown([{ tokens: [{ unit: "permille" }] }, { tokens: [{ unit: "percent" }] }])).toEqual(["‰  1/1000", "%  1/100"]);
  });
  it("the flag decides, not the id: a pure number with a factor and no flag stays in the product", () => {
    const bare = factorTable([unit("m", "1", "m1"), unit("percent", "1/100", "", "\\%")]);
    expect(shownUnits({ formula: "", slots: [{ tokens: [{ unit: "percent" }] }, { tokens: [{ unit: "m" }] }] }, bare)[0]?.text).toBe("%·m");
  });
  it("control: rev is a count, not a ratio, and stays in rev/s", () => {
    expect(shown([{ tokens: [{ unit: "rev" }, { unit: "s" }], per: 1 }])[0]).toBe("rev/s s-1 1");
  });
});

describe("G389: a typed product of SI base units is shown in its named SI unit, but not J and not Hz", () => {
  const t = factorTable([
    unit("kg", "1", "kg1"), unit("g", "1/1000", "kg1"), unit("m", "1", "m1"), unit("m^2", "1", "m2", "m^2"), unit("m^3", "1", "m3", "m^3"), unit("s", "1", "s1"),
    unit("A", "1", "A1"), unit("h", "3600", "s1"), unit("N", "1", "kg1m1s-2"), unit("W", "1", "kg1m2s-3"), pfx("k", "1000"),
  ]);
  const tok = (text: string): UnitSlot["tokens"][number] => {
    const [u, p] = text.split("^");
    const [prefix, id] = u!.includes(":") ? u!.split(":") : [undefined, u!];
    const area = id === "m" && (p === "2" || p === "3") && !prefix;
    return { ...(prefix !== undefined ? { prefix } : {}), unit: area ? `m^${p}` : id!, ...(p && !area ? { power: p } : {}) };
  };
  /** A slot as `kg m / s^2` (unit-case.ts's syntax, a small subset). */
  const slot = (text: string): UnitSlot => {
    const parts = text.split(" ");
    const per = parts.indexOf("/");
    const tokens = parts.filter((x) => x !== "/").map(tok);
    return per >= 0 ? { tokens, per } : { tokens };
  };
  const first = (...slots: string[]): string => {
    const u = shownUnits({ formula: "", slots: slots.map(slot) }, t)[0];
    return u ? `${u.text} ${u.dim} ${u.factor} ${u.slot.tokens.map((x) => x.unit).join(",")}` : "none";
  };
  it("kg · m/s² is N, kg · m · m/s³ is W, kg/(m·s²) in one slot is Pa, A · s is C", () => {
    expect(first("kg", "m / s^2")).toBe("N kg1m1s-2 1 N");
    expect(first("kg", "m", "m / s^3")).toBe("W kg1m2s-3 1 W");
    expect(first("kg m^-1 s^-2")).toBe("Pa kg1m-1s-2 1 Pa");
    expect(first("A", "s")).toBe("C A1s1 1 C");
  });
  it("the kilogram as k·g and Find's m² count as base units", () => {
    expect(first("k:g", "m / s^2")).toBe("N kg1m1s-2 1 N");
    expect(first("kg", "m^2 / s^3")).toBe("W kg1m2s-3 1 W");
  });
  it("the typed product stays among the shown units, next after the named one", () => {
    expect(shownUnits({ formula: "", slots: [slot("kg"), slot("m / s^2")] }, t).map((u) => u.text)).toEqual(["N", "kg·m/s²", "kg", "m/s²"]);
  });
  it("controls: no J, no Hz, one base, no base units, a factor of 1000, a single slot of other units", () => {
    expect(first("kg", "m^2 / s^2")).toBe("kg·m²/s² kg1m2s-2 1 kg,m,s");
    expect(first("s^-1")).toBe("1/s s-1 1 s");
    expect(first("m", "m")).toBe("m² m2 1 m");
    expect(first("N", "m")).toBe("N·m kg1m2s-2 1 N,m");
    expect(first("k:W", "h")).toBe("kW·h kg1m2s-2 3600000 W,h");
    expect(first("k:m", "kg / s^2")).toBe("km·kg/s² kg1m1s-2 1000 m,kg,s");
    expect(first("k:m / h")).toBe("km/h m1s-1 1000/3600 m,h");
  });
  it("G389f1: Find's m² and m³ (symbols m^2, m^3 as the index writes them) merge as m², m³ in a product; a lone one stays", () => {
    const shown = (...slots: string[]) => shownUnits({ formula: "", slots: slots.map(slot) }, t)[0];
    expect(first("m", "m^2")).toBe("m³ m3 1 m");
    expect(shown("m", "m^2")?.slot).toEqual({ tokens: [{ unit: "m", power: "3" }] });
    expect(first("m^3", "m^-1")).toBe("m² m2 1 m");
    expect(shown("m^3", "m^-1")?.slot).toEqual({ tokens: [{ unit: "m", power: "2" }] });
    expect(shown("kg", "m^2 / s^2")?.slot).toEqual({ tokens: [{ unit: "kg" }, { unit: "m", power: "2" }, { unit: "s", power: "2" }], per: 2 });
    expect(first("m^3 / m^2")).toBe("m m1 1 m");
    // the slot's tokens are a valid slot (R60): they build the same Giac as the typed ones
    const ok = shown("m^3", "m^-1")!.slot;
    expect(slotGiac(ok, t)).toBe("(((1)*pasdimL^(1))^(2))");
    // controls: a lone m² or m³ slot as before; G389's W from Find's m²
    expect(first("m^2")).toBe("m^2 m2 1 m^2");
    expect(shown("m^3")?.slot).toEqual({ tokens: [{ unit: "m^3" }] });
    expect(first("kg", "m^2 / s^3")).toBe("W kg1m2s-3 1 W");
  });
  it("control: an end slot is used as given (G391: the shown units stay in the job, for a mismatch's words only; ns12)", () => {
    const job = buildJob({ formula: "5*pasu1*2*pasu2", slots: [slot("kg"), slot("m / s^2")], end: slot("kg m / s^2") }, t);
    expect("error" in job ? job : [job.endUnit, job.shows?.[0]?.text]).toEqual(["kg·m/s²", "N"]);
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// G919 (F616): a result from an inexact input (a measured constant, an inexact chip or name) keeps no exact rational, so
// there is no "the exact value is" and no Copy as › Exact (docs/04 2.4 and 2.8). The fraction is derived: G's CODATA
// value 6.67430E-11 twice is 133486/10^15 = 66743/500000000000000.
import { describe, expect, it } from "vitest";
import { casItem, homeItem } from "./resultItem.ts";
import { decimalFromString } from "../engine/format.ts";
import { copyExact, copyFull } from "../clipboard/text.ts";
import { restoredItem } from "./storedItem.ts";
import type { HistoryItem } from "./session.svelte.ts";
import { markFor } from "./displayMode.ts";

const TWICE = "66743/500000000000000";
const value = { re: decimalFromString("1.33486e-10")!, im: decimalFromString("0")! };
const home = { ok: true, display: "1.33486E-10", approximate: false, exact: TWICE, value, facts: { exact: true, reliableDigits: null }, full: "1.33486E-10" };
const cas = { ok: true, text: TWICE, facts: { exact: false, reliableDigits: null } };

describe("an inexact input keeps no rational (G919)", () => {
  it("homeItem", () => {
    expect(homeItem(home, true)).not.toHaveProperty("rational");
  });
  it("casItem", () => {
    expect(casItem(cas, true)).not.toHaveProperty("rational");
  });
  it("a result the engine marks approximate (a stored name's inexact facts) has none either", () => {
    expect(homeItem({ ...home, approximate: true, facts: { exact: false, reliableDigits: 40 } }, false)).not.toHaveProperty("rational");
    expect(casItem({ ...cas, approximate: true }, false)).not.toHaveProperty("rational");
  });
  it("Copy full value of a CAS fraction from an inexact input still rounds its 40th digit (2/3: …667)", () => {
    const item = { latex: "", status: "done", text: "2/3", ...casItem({ ...cas, text: "2/3" }, true) };
    expect(copyFull(item)).toBe(`0.${"6".repeat(39)}7`);
  });
  it("Copy full value in DEG, where the text drawn is the fraction and `full` the radian text: the digits", () => {
    // CAS DEG, G*asin(1/2): G's 66743/10^15 × 30 = 200229/10^14 = 2.00229E-9
    const r = { ...cas, text: "200229/100000000000000", full: "66743/1000000000000000*pi/6/(pi/180)" };
    const item = { latex: "", status: "done", text: r.text, ...casItem(r, true) };
    expect(copyFull(item)).toBe("2.00229E-9");
  });
  it("controls: an exact input keeps it", () => {
    const rational = { n: "66743", d: "500000000000000" };
    expect(homeItem(home, false).rational).toEqual(rational);
    expect(casItem(cas, false).rational).toEqual(rational);
  });
});

// G914 (F599): the row of a CAS number from a measured constant has facts, so it is marked (docs/04 2.4: never `=` with a
// CODATA input); the engine's σ-lost reason and ⚠ stay on the row, so its chip is ⚠ too.
describe("a CAS number from an inexact input is marked (G914)", () => {
  const ctx = { format: "std" as const, digits: 12, fixDecimals: 4, angle: "rad" as const };
  const g = { ok: true, text: "66743/1000000000000000", facts: { exact: false, reliableDigits: null } };
  it("facts.exact is false, the mark ≈, Giac's own text stays the drawn one", () => {
    const item = casItem(g, true);
    expect(item.facts?.exact).toBe(false);
    expect(item.asWritten).toBe(true);
    expect(markFor(item, undefined, ctx)).toEqual({ mark: "≈" });
  });
  it("the σ-lost reason and the warn are kept, the mark ⚠", () => {
    const item = casItem({ ...g, facts: { ...g.facts, warn: "unchecked", why: { sigmaLost: ["pasc_G"] } } }, true);
    expect(item.facts).toMatchObject({ exact: false, warn: "unchecked", why: { sigmaLost: ["pasc_G"] } });
    expect(markFor(item, undefined, ctx)?.mark).toBe("⚠");
  });
  it("a symbolic result whose σ is lost is ⚠ too", () => {
    const item = casItem({ ok: true, text: "66743/1000000000000000*x", facts: { exact: false, reliableDigits: null, why: { sigmaLost: ["pasc_G"] } } }, true);
    expect(markFor(item, undefined, ctx)).toEqual({ mark: "⚠" });
  });
  it("controls: an exact input has no facts and no mark; a symbolic one with no σ has no mark", () => {
    const third = casItem({ ...g, text: "1/3" }, false);
    expect(third.facts).toBeUndefined();
    expect(markFor(third, undefined, ctx)).toBeNull();
    expect(markFor(casItem({ ...g, text: "2*x" }, true), undefined, ctx)).toBeNull();
  });
});

// G918 (F613): a DEG answer drawn as its value. sin(1°) = 0.0174524064372835128… (mpmath).
describe("a value form keeps the exact text for Ans and copies the digits drawn (G918)", () => {
  const sine = { re: decimalFromString("0.0174524064372835128194189785163")!, im: decimalFromString("0")! };
  const numeric = { ok: true, display: "0.0174524064373", approximate: true, value: sine, facts: { exact: false, reliableDigits: 40 }, full: "0.0174524064372835128194189785163" };
  const r = { ok: true, text: numeric.display, exactFull: "sin(pi/180)", facts: numeric.facts, numeric };

  it("`full` is the exact text", () => {
    const item = casItem(r, false);
    expect(item).toMatchObject({ full: "sin(pi/180)", fullExact: true });
    expect(copyFull({ latex: "", status: "done" as const, text: r.text, ...item })).toBe("0.0174524064372835128194189785163");
  });
  it("an inexact input keeps the digits (R65)", () => {
    expect(casItem(r, true)).toMatchObject({ full: numeric.full, fullExact: false });
  });
});

// G918f1 (F613). cos(10^-10 °) = 0.999999999999999999999998476912901…, cos(10^-10) = 0.999999999999999999995000…, both drawn
// "1"; tanh(200) < 1, yet its 40 digits round to 1 with nothing cut off behind them (mpmath).
describe("a numeric row takes no rational from its rounded text (G918f1)", () => {
  const numeric = (digits: string, exp: number, sticky: boolean, exact = false) => ({
    ok: true,
    text: "1",
    facts: { exact, reliableDigits: exact ? null : 39 },
    numeric: { ok: true, display: "1", approximate: !exact, value: { re: { neg: false, digits, exp, sticky }, im: decimalFromString("0")! }, facts: { exact, reliableDigits: exact ? null : 39 }, full: "1" },
  });
  it("digits cut from the value", () => {
    expect(casItem(numeric("999999999999999999999998476912901066457", -1, true), false)).not.toHaveProperty("rational");
  });
  it("a float that rounded to a whole number (tanh(200))", () => {
    expect(casItem(numeric("1", 0, false), false)).not.toHaveProperty("rational");
  });
  it("control: a value proven exact that is the number drawn", () => {
    expect(casItem(numeric("1", 0, false, true), false).rational).toEqual({ n: "1", d: "1" });
  });
});

// G918f1: in DEG `full` (radians) does not read back as typed; the text the mode reads is what Copy as › Exact and the
// reason line give. sin(pi/180) typed in DEG is 0.000304617415076, sin(1) is 0.0174524064373.
describe("a value form carries the exact text the mode reads (G918f1)", () => {
  const value = { re: decimalFromString("0.0174524064372835128194189785163")!, im: decimalFromString("0")! };
  const numeric = { ok: true, display: "0.0174524064373", approximate: true, value, facts: { exact: false, reliableDigits: 40 }, full: "0.0174524064372835128194189785163" };
  const r = { ok: true, text: numeric.display, exactFull: "sin(pi/180)", exactShown: "sin(1)", facts: numeric.facts, numeric };
  const row = () => ({ latex: "", status: "done" as const, text: r.text, ...casItem(r, false) });

  it("Copy as Exact gives it; Ans keeps the radian text, Copy the digits", () => {
    expect(copyExact(row())).toBe("sin(1)");
    expect(row().full).toBe("sin(pi/180)");
    expect(copyFull(row())).toBe("0.0174524064372835128194189785163");
  });
  it("a stored row keeps it", () => {
    const stored = { ...row(), id: 1, view: "cas", startedAt: 0 } as unknown as HistoryItem;
    expect(copyExact(restoredItem(stored, 2))).toBe("sin(1)");
  });
  it("an inexact input has none", () => {
    const inexact = { latex: "", status: "done" as const, text: r.text, ...casItem(r, true) };
    expect(copyExact(inexact)).toBeUndefined();
  });
});

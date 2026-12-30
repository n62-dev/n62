// SPDX-License-Identifier: GPL-3.0-or-later
// G86: the rule that turns an engine result into a history item's chip text, facts and chip (state/results.ts), over
// every row the rules decide. The expected values are what the session gave on phase-1 before the rule moved out of
// state/session.svelte.ts (run 181: each row went through Session.submit with a stub engine; source: derived).
import { describe, expect, it } from "vitest";
import { decimalFromString, type ComplexValue } from "../engine/format.ts";
import { chipOf, type CasIn, type HomeIn, type ItemResult } from "./results.ts";
import { casItem, chipFactsOf, homeItem } from "./resultItem.ts";
import { validChips } from "../input/chips.ts";
import { restoredItem } from "./storedItem.ts";
import type { ResultFacts } from "./fmtModes.ts";
import type { HistoryItem } from "./session.svelte.ts";


const re = (s: string, sticky = false): ComplexValue => ({ re: { ...decimalFromString(s)!, ...(sticky ? { sticky: true } : {}) }, im: { neg: false, digits: "", exp: 0, sticky: false } });
const LONG = "1/" + "7".repeat(2100);
const T40 = "0." + "3".repeat(40);
const S40 = "0." + "6".repeat(40);
const L40 = `[0.${"3".repeat(39)},0.${"6".repeat(38)}7]`;
const dv = (digits: string, exp: number, sticky: boolean) => ({ re: { neg: false, digits, exp, sticky }, im: { neg: false, digits: "", exp: 0, sticky: false } });
const home = (o: Partial<HomeIn>): HomeIn => ({ ok: true, display: "?", approximate: false, facts: { exact: false, reliableDigits: null }, full: "?", ...o });
const cas = (o: Partial<CasIn>): CasIn => ({ ok: true, text: "?", facts: { exact: false, reliableDigits: null }, ...o });

const HOME_ROWS: [string, HomeIn, boolean][] = [
  ["exact rational", home({ display: "0.333333333333", exact: "1/3", value: re("0.333333333333", true), facts: { exact: true, reliableDigits: null }, full: "1/3" }), false],
  ["exact symbolic", home({ display: "1.41421356237", exact: "sqrt(2)", value: re("1.41421356237", true), full: "sqrt(2)" }), false],
  ["inexact input", home({ display: "0.333333333333", exact: "1/3", value: re("0.333333333333", true), facts: { exact: true, reliableDigits: null }, full: "0.333333333333333333333333333333333333333" }), true],
  ["inexact input, no full", home({ display: "0.333333333333", exact: "1/3", value: re("0.333333333333", true), full: "" }), true],
  ["float", home({ display: "1.41421356237", approximate: true, value: re("1.41421356237", true), facts: { exact: false, reliableDigits: 40 }, full: "1.414213562373095048801688724209698078570" }), false],
  ["warn", home({ display: "0.12345678", approximate: true, value: re("0.12345678"), facts: { exact: false, reliableDigits: 8, warn: "unaudited", why: { unaudited: ["foo"] } as never }, full: "0.12345678" }), false],
  ["cut exact text", home({ display: "0.142857142857", exact: LONG, value: re("0.142857142857", true), facts: { exact: true, reliableDigits: null }, full: "0.1428571428571428571428571428571428571429" }), false],
  ["sticky value, integer text", home({ display: "2", value: re("2", true), facts: { exact: true, reliableDigits: null }, full: "2" }), false],
  ["digits text", home({ display: "2.5", value: re("2.5"), full: "2.5" }), false],
  ["digits text, exact facts", home({ display: "2.5", value: re("2.5"), facts: { exact: true, reliableDigits: null }, full: "2.5" }), false],
  ["integer text", home({ display: "5", value: re("5"), full: "5" }), false],
  ["E text", home({ display: "1E30", value: re("1e30"), full: "1E30" }), false],
  ["symbolic, drawn differs (DEG)", home({ display: "sin(x)", exact: "sin(pi*x/180)", full: "sin(pi*x/180)" }), false],
  ["true from an inexact chip", home({ display: "true", full: "true", exact: "true" }), true],
  ["error", home({ ok: false, display: "bad", full: "" }), false],
  ["list", home({ display: "[1,2.5]", approximate: true, full: "[1,2.5]", items: [home({ display: "1", value: re("1"), facts: { exact: true, reliableDigits: null }, full: "1" }), home({ display: "2.5", value: re("2.5"), facts: { exact: false, reliableDigits: 12 }, full: "2.5" })], shape: [1, 2], digits: 5 }), false],
];

const CAS_ROWS: [string, CasIn, boolean][] = [
  ["exact rational", cas({ text: "3/4" }), false],
  ["decimal text", cas({ text: "2.5" }), false],
  ["symbolic", cas({ text: "x+1" }), false],
  ["symbolic, inexact input", cas({ text: "x+1" }), true],
  ["DEG drawn", cas({ text: "sin(x)", full: "sin(pi*x/180)" }), false],
  ["DEG drawn, exact rational", cas({ text: "1/2", full: "sin(pi/6)" }), false],
  ["numeric", cas({ text: "1.41421356237", numeric: home({ display: "1.41421356237", approximate: true, value: re("1.41421356237", true), facts: { exact: false, reliableDigits: 40 }, full: "1.414213562373095048801688724209698078570" }), facts: { exact: false, reliableDigits: 40 } }), false],
  ["true on a float", cas({ text: "true", approximate: true, facts: { exact: false, reliableDigits: null } }), false],
  ["true from an inexact chip", cas({ text: "true" }), true],
  ["non-number with a float (G27)", cas({ text: "x+0.5", approximate: true, facts: { exact: false, reliableDigits: null, warn: "unchecked" } }), false],
  // G794: a CAS list of floats keeps its elements' facts, as Home's list does (the engine's numeric of
  // approx([1/3,2/3]) and fsolve(cos(x)=x,x), engine/host.ts casRun, phase-1 9c1c42f2; source: derived)
  ["numeric list (G794)", cas({ text: "[0.333333333333,0.666666666667]", facts: { exact: false, reliableDigits: 39 }, numeric: home({ display: "[0.333333333333,0.666666666667]", approximate: true, facts: { exact: false, reliableDigits: 39 }, full: L40, items: [{ value: re(T40, true), facts: { exact: false, reliableDigits: 39 } }, { value: re(S40, true), facts: { exact: false, reliableDigits: 39 } }] }) }), false],
  ["numeric list with a warn (G794)", cas({ text: "[0.739085133215]", facts: { exact: false, reliableDigits: 13, warn: "unaudited", why: { unaudited: ["fsolve"] } as never }, numeric: home({ display: "[0.739085133215]", approximate: true, facts: { exact: false, reliableDigits: 13, warn: "unaudited", why: { unaudited: ["fsolve"] } as never }, full: "[0.7390851332152]", items: [{ value: re("0.73908513321516"), facts: { exact: false, reliableDigits: 13, warn: "unaudited" } }] }) }), false],
  ["too long", cas({ text: "x".repeat(2100) }), false],
  ["error", cas({ ok: false, text: "bad" }), false],
];

const F40 = "1.414213562373095048801688724209698078570";
/** Per row: the item's fields and its chip (null: none). A CAS row's value is listed; a Home row keeps the engine's. */
const EXPECT: Record<string, ItemResult & { chip: unknown }> = {
  "home exact rational": {"approximate": false, "facts": {"exact": true, "reliableDigits": null}, "rational": {"n": "1", "d": "3"}, "full": "1/3", "fullExact": true, "chip": {"value": "1/3", "exact": true}},
  "home exact symbolic": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "full": "sqrt(2)", "fullExact": true, "chip": {"value": "sqrt(2)", "exact": true}},
  "home inexact input": {"approximate": false, "facts": {"exact": true, "reliableDigits": null}, "full": "0.333333333333333333333333333333333333333", "fullExact": false, "chip": {"value": "0.333333333333333333333333333333333333333", "exact": false, "reliableDigits": null}},
  "home inexact input, no full": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "chip": null},
  "home float": {"approximate": true, "facts": {"exact": false, "reliableDigits": 40}, "full": F40, "fullExact": false, "chip": {"value": F40, "exact": false, "reliableDigits": 40}},
  "home warn": {"approximate": true, "facts": {"exact": false, "reliableDigits": 8, "warn": "unaudited", "why": {"unaudited": ["foo"]}}, "full": "0.12345678", "fullExact": false, "chip": {"value": "0.12345678", "exact": false, "reliableDigits": 8, "warn": "unaudited"}},
  "home cut exact text": {"approximate": false, "facts": {"exact": true, "reliableDigits": null}, "rational": {"n": "1", "d": "7".repeat(2100)}, "full": "0.1428571428571428571428571428571428571429", "fullExact": false, "chip": {"value": "0.1428571428571428571428571428571428571429", "exact": false, "reliableDigits": null}},
  "home sticky value, integer text": {"approximate": false, "facts": {"exact": true, "reliableDigits": null}, "full": "2", "fullExact": false, "chip": {"value": "2", "exact": false, "reliableDigits": null}},
  "home digits text": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "full": "2.5", "fullExact": false, "chip": {"value": "2.5", "exact": false, "reliableDigits": null}},
  "home digits text, exact facts": {"approximate": false, "facts": {"exact": true, "reliableDigits": null}, "full": "2.5", "fullExact": true, "chip": {"value": "2.5", "exact": true}},
  "home integer text": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "full": "5", "fullExact": true, "chip": {"value": "5", "exact": true}},
  "home E text": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "full": "1E30", "fullExact": false, "chip": {"value": "1E30", "exact": false, "reliableDigits": null}},
  "home symbolic, drawn differs (DEG)": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "full": "sin(pi*x/180)", "fullExact": true, "drawn": "sin(x)", "chip": {"value": "sin(pi*x/180)", "exact": true}},
  "home true from an inexact chip": {"approximate": true, "facts": {"exact": false, "reliableDigits": null}, "full": "true", "fullExact": false, "chip": {"value": "true", "exact": false, "reliableDigits": null}},
  "home error": {"approximate": false, "chip": null},
  "home list": {"approximate": true, "facts": {"exact": false, "reliableDigits": null, "digits": 5, "items": [{"exact": true, "reliableDigits": null, "value": {"re": {"neg": false, "digits": "1", "exp": 0, "sticky": false}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}}, {"exact": false, "reliableDigits": 12, "value": {"re": {"neg": false, "digits": "25", "exp": 0, "sticky": false}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}}], "shape": [1, 2]}, "full": "[1,2.5]", "fullExact": false, "chip": {"value": "[1,2.5]", "exact": false, "reliableDigits": null}},
  "cas exact rational": {"approximate": false, "rational": {"n": "3", "d": "4"}, "full": "3/4", "fullExact": true, "chip": {"value": "3/4", "exact": true}, "value": {"re": {"neg": false, "digits": "75", "exp": -1, "sticky": false}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}},
  "cas decimal text": {"approximate": false, "full": "2.5", "fullExact": false, "chip": {"value": "2.5", "exact": false}, "value": {"re": {"neg": false, "digits": "25", "exp": 0, "sticky": false}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}},
  "cas symbolic": {"approximate": false, "full": "x+1", "fullExact": true, "chip": {"value": "x+1", "exact": true}},
  "cas symbolic, inexact input": {"approximate": false, "facts": {"exact": false, "reliableDigits": null}, "asWritten": true, "full": "x+1", "fullExact": false, "chip": {"value": "x+1", "exact": false, "reliableDigits": null}},
  "cas DEG drawn": {"approximate": false, "full": "sin(pi*x/180)", "fullExact": true, "drawn": "sin(x)", "chip": {"value": "sin(pi*x/180)", "exact": true}},
  "cas DEG drawn, exact rational": {"approximate": false, "rational": {"n": "1", "d": "2"}, "full": "sin(pi/6)", "fullExact": true, "drawn": "1/2", "chip": {"value": "sin(pi/6)", "exact": true}, "value": {"re": {"neg": false, "digits": "5", "exp": -1, "sticky": false}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}},
  "cas numeric": {"approximate": false, "full": F40, "fullExact": false, "facts": {"exact": false, "reliableDigits": 40}, "chip": {"value": F40, "exact": false, "reliableDigits": 40}, "value": {"re": {"neg": false, "digits": "141421356237", "exp": 0, "sticky": true}, "im": {"neg": false, "digits": "", "exp": 0, "sticky": false}}},
  "cas true on a float": {"approximate": true, "full": "true", "fullExact": false, "facts": {"exact": false, "reliableDigits": null}, "chip": {"value": "true", "exact": false, "reliableDigits": null}},
  "cas true from an inexact chip": {"approximate": true, "full": "true", "fullExact": false, "facts": {"exact": false, "reliableDigits": null}, "chip": {"value": "true", "exact": false, "reliableDigits": null}},
  "cas non-number with a float (G27)": {"approximate": true, "full": "x+0.5", "fullExact": false, "facts": {"exact": false, "reliableDigits": null, "warn": "unchecked"}, "chip": {"value": "x+0.5", "exact": false, "reliableDigits": null, "warn": "unchecked"}},
  "cas numeric list (G794)": {"approximate": false, "full": L40, "fullExact": false, "facts": {"exact": false, "reliableDigits": 39, "items": [{"exact": false, "reliableDigits": 39, "value": dv("3".repeat(40), -1, true)}, {"exact": false, "reliableDigits": 39, "value": dv("6".repeat(40), -1, true)}]}, "chip": {"value": L40, "exact": false, "reliableDigits": 39}},
  "cas numeric list with a warn (G794)": {"approximate": false, "full": "[0.7390851332152]", "fullExact": false, "facts": {"exact": false, "reliableDigits": 13, "warn": "unaudited", "why": {"unaudited": ["fsolve"]}, "items": [{"exact": false, "reliableDigits": 13, "warn": "unaudited", "value": dv("73908513321516", -1, false)}]}, "chip": {"value": "[0.7390851332152]", "exact": false, "reliableDigits": 13, "warn": "unaudited"}},
  "cas too long": {"approximate": false, "chip": null},
  "cas error": {"approximate": false, "chip": null},
};

const done = (r: { ok: boolean }, it: ItemResult) => chipOf({ status: r.ok ? "done" : "error", ...it }) ?? null;

describe("homeItem", () => {
  for (const [name, r, inexact] of HOME_ROWS)
    it(name, () => {
      const got = homeItem(r, inexact);
      const { chip, ...want } = EXPECT[`home ${name}`]!;
      expect(got).toEqual({ ...want, ...(r.value ? { value: r.value } : {}) });
      expect(done(r, got)).toEqual(chip);
    });
});

describe("casItem", () => {
  for (const [name, r, inexact] of CAS_ROWS)
    it(name, () => {
      const got = casItem(r, inexact);
      const { chip, ...want } = EXPECT[`cas ${name}`]!;
      expect(got).toEqual(want);
      expect(done(r, got)).toEqual(chip);
    });
});

describe("chipOf and chipFactsOf", () => {
  it("an item that is not finished, or has no chip text, gives no chip", () => {
    expect(chipOf({ status: "pending", full: "1", fullExact: true })).toBeUndefined();
    expect(chipOf({ status: "done" })).toBeUndefined();
  });
  it("a chip that is not exact and has no facts carries none", () => {
    expect(chipOf({ status: "done", full: "2.5", fullExact: false })).toEqual({ value: "2.5", exact: false });
  });
  // G355 (night review 2026-11-14, lo-1): a Home row with σ (G26: Find › G × 5.972ᴇ24 × 70 ÷ 6371000², uncDigits 4, σ
  // 0.015448769, oracle tools/probes/review-1114/vlo-oracle.py) gives a chip that carries that σ as R61's `unc`, so the
  // chip and Ans stay inputs of σ; nothing else of the row's facts goes on the chip.
  const F = "687.39813983572803711"; // the oracle's 20 digits stand for the row's 40
  const SIGMA = "0.15448769e-1"; // the oracle's σ in decimalToString's form
  it("a row with σ gives a chip whose unc is that σ", () => {
    const facts = { exact: false, reliableDigits: 40, inexact: true, uncDigits: 4, uncSigma: SIGMA } as const;
    expect(chipOf({ status: "done", full: F, fullExact: false, facts })).toEqual({ value: F, exact: false, reliableDigits: 40, unc: SIGMA });
    // with a ⚠ the σ and the warn both go on
    expect(chipOf({ status: "done", full: F, fullExact: false, facts: { ...facts, warn: "unaudited" } })).toEqual({ value: F, exact: false, reliableDigits: 40, warn: "unaudited", unc: SIGMA });
    // and it reaches the engine as an input of σ (chipFacts.ts sigmaChip)
    expect(chipFactsOf({ "1": chipOf({ status: "done", full: F, fullExact: false, facts })! })["1"]!.unc).toBe(SIGMA);
  });
  it("controls: a row without σ, an exact row and a ⚠ row give today's chip", () => {
    expect(chipOf({ status: "done", full: F, fullExact: false, facts: { exact: false, reliableDigits: 40 } })).toEqual({ value: F, exact: false, reliableDigits: 40 });
    expect(chipOf({ status: "done", full: "1/3", fullExact: true, facts: { exact: true, reliableDigits: null } })).toEqual({ value: "1/3", exact: true });
    expect(chipOf({ status: "done", full: "0.12345678", fullExact: false, facts: { exact: false, reliableDigits: 8, warn: "unaudited" } })).toEqual({ value: "0.12345678", exact: false, reliableDigits: 8, warn: "unaudited" });
  });
  it("a row with σ never gives an exact chip (M4-4, R61)", () => {
    const c = chipOf({ status: "done", full: "1/3", fullExact: true, facts: { exact: false, reliableDigits: null, uncDigits: 4, uncSigma: SIGMA } });
    expect(c).toEqual({ value: "1/3", exact: false, reliableDigits: null, unc: SIGMA });
  });
  it("a stored chip reads back with its σ; one stored before G355 (no unc) reads as before", () => {
    const facts = { exact: false, reliableDigits: 40, uncDigits: 4, uncSigma: SIGMA } as const;
    const chip = chipOf({ status: "done", full: F, fullExact: false, facts })!;
    expect(validChips(JSON.parse(JSON.stringify({ "res:1": chip })))).toEqual({ "res:1": chip });
    const old = { value: F, exact: false, reliableDigits: 40 };
    expect(validChips({ "res:1": old })).toEqual({ "res:1": old });
    expect(chipFactsOf(validChips({ "res:1": old })!)["res:1"]).not.toHaveProperty("unc");
  });
  it("named chips go to the engine with their facts; a missing reliableDigits is null", () => {
    expect(chipFactsOf({ "1": { value: "0.33333", exact: false, reliableDigits: 5, warn: "unchecked" }, "2": { value: "1/3", exact: true } })).toEqual({
      "1": { value: "0.33333", reliableDigits: 5, exact: false, warn: "unchecked" },
      "2": { value: "1/3", reliableDigits: null, exact: true },
    });
  });
});

// G274: a Home result's σ terms (each input's share of σ², engine/constUnc.ts) ride on the item beside the facts, never
// in them (the start chunk reads the facts); the stored field is read back as it was written.
describe("uncTerms (G274)", () => {
  const terms = [{ key: "pasr_1", t: "0.09", uy: "0.3" }, { key: "a", t: "0.16", uy: "0.4" }];
  it("homeItem copies them onto the item, not into its facts", () => {
    const r = home({ display: "6", value: re("6"), facts: { exact: false, reliableDigits: null, uncDigits: 1, uncSigma: "0.5" }, full: "6", uncTerms: terms });
    const got = homeItem(r, true);
    expect(got.uncTerms).toEqual(terms);
    expect("uncTerms" in (got.facts ?? {})).toBe(false);
    expect("uncTerms" in homeItem({ ...r, uncTerms: undefined }, true)).toBe(false);
  });
  it("restoredItem keeps them through a JSON round trip", () => {
    const item = { id: 1, view: "home", latex: "x", status: "done", result: "6", uncTerms: terms } as unknown as HistoryItem;
    expect(restoredItem(JSON.parse(JSON.stringify(item)) as HistoryItem, 5).uncTerms).toEqual(terms);
  });
});

// F677: a stored row read back keeps its facts; validFacts dropped `braces`, so a Home list came back a vector
describe("stored facts round trip (F677)", () => {
  const row = (o: Partial<HistoryItem>): HistoryItem => ({ id: 1, view: "home", latex: "x", status: "done", resultLatex: "", text: "", approximate: false, ...o }) as HistoryItem;
  const read = (o: Partial<HistoryItem>): ResultFacts | undefined => restoredItem(JSON.parse(JSON.stringify(row(o))) as HistoryItem, 2).facts;
  const el = { exact: true, reliableDigits: null, value: dv("1", 0, false) };
  // every field of ResultFacts: a new one does not type-check here until it is listed, and then the trip keeps it or
  // names it in DROPPED
  const EVERY: Required<ResultFacts> = {
    exact: false, reliableDigits: 12, warn: "unaudited", why: { unaudited: ["foo"] }, inexact: true, uncDigits: 4, uncSigma: "0.5",
    items: [el, el], shape: [1, 2], braces: true, digits: 7,
  };
  const DROPPED: (keyof ResultFacts)[] = [];
  it("keeps every field", () => {
    const want = Object.fromEntries(Object.entries(EVERY).filter(([k]) => !(DROPPED as string[]).includes(k)));
    expect(read({ facts: EVERY })).toEqual(want);
  });

  const facts: ResultFacts = { exact: true, reliableDigits: null, items: [el, el] };
  it("a list row that lost its braces takes them from `full` (exact, ≈, stored before G76)", () => {
    expect(read({ facts, full: "list[1,2]", fullExact: true })).toEqual({ ...facts, braces: true });
    const approx: ResultFacts = { exact: false, reliableDigits: 40, items: facts.items! };
    expect(read({ facts: approx, full: "list[0.3333333333333,0.6666666666667]" })).toEqual({ ...approx, braces: true });
    const old = { exactRational: true, reliableDigits: null, items: [{ exactRational: true, reliableDigits: null }] };
    expect(read({ facts: old as never, full: "list[1]" })?.braces).toBe(true);
    expect(read({ facts: old as never, full: "[1]" })).not.toHaveProperty("braces");
  });
  it("controls: a vector, a matrix and a row without `full` get none", () => {
    expect(read({ facts, full: "[1,2]" })).toEqual(facts);
    expect(read({ facts: { ...facts, shape: [1, 2] }, full: "[[1,2]]" })).toEqual({ ...facts, shape: [1, 2] });
    expect(read({ facts })).toEqual(facts);
    expect(read({ facts, full: "listx[1,2]" })).toEqual(facts);
  });
});

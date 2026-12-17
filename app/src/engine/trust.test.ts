// SPDX-License-Identifier: GPL-3.0-or-later
// G502: the trust facts' constructors and combinators (engine/trust.ts), each read through markOf as the screen reads it.
import { describe, expect, it } from "vitest";
import { decimalFromString, markOf, type ComplexValue, type FormatOptions } from "./format.ts";
import { confirmed, exactFacts, failedFacts, forElements, inheritFrom, unaudited, unchecked, valueFactsOf, weaken } from "./trust.ts";
import type { ValueFacts } from "./types.ts";

const STD12: FormatOptions = { format: "STD", digits: 12 };
const real = (s: string): ComplexValue => ({ re: decimalFromString(s)!, im: decimalFromString("0")! });
const TWO = real("2");
/** 1/3 as the engine keeps it (40 digits), shown 0.333333333333 at STD 12. */
const THIRD = real(`0.${"3".repeat(40)}`);

describe("constructors through markOf (STD 12)", () => {
  it("exactFacts() on 2 is =", () => {
    expect(exactFacts()).toStrictEqual({ exact: true, reliableDigits: null });
    expect(markOf({ ...exactFacts(), value: TWO }, STD12)).toEqual({ mark: "=" });
  });
  it("confirmed(9) is ⚠ 9, confirmed(12) is ≈", () => {
    expect(confirmed(9)).toStrictEqual({ exact: false, reliableDigits: 9 });
    expect(markOf({ ...confirmed(9), value: THIRD }, STD12)).toEqual({ mark: "⚠", n: 9 });
    expect(markOf({ ...confirmed(12), value: THIRD }, STD12)).toEqual({ mark: "≈" });
  });
  it("unchecked(why) is a bare ⚠ and keeps its why", () => {
    const f = unchecked({ once: true });
    expect(f).toStrictEqual({ exact: false, reliableDigits: null, warn: "unchecked", why: { once: true } });
    expect(markOf({ ...f, value: THIRD }, STD12)).toEqual({ mark: "⚠", warn: "unchecked" });
    expect(unchecked()).toStrictEqual({ exact: false, reliableDigits: null, warn: "unchecked" });
  });
  it('unaudited(["int"]) is a bare ⚠ and keeps its why', () => {
    const f = unaudited(["int"]);
    expect(f).toStrictEqual({ exact: false, reliableDigits: null, warn: "unaudited", why: { unaudited: ["int"] } });
    expect(markOf({ ...f, value: THIRD }, STD12)).toEqual({ mark: "⚠", warn: "unaudited" });
  });
  it("failedFacts() claims nothing, and with no value markOf gives null", () => {
    expect(failedFacts()).toStrictEqual({ exact: false, reliableDigits: null });
    expect(markOf(failedFacts(), STD12)).toBeNull();
  });
  it("each call gives a fresh object (a carrier may add to it)", () => {
    expect(exactFacts()).not.toBe(exactFacts());
    expect(failedFacts()).not.toBe(failedFacts());
  });
  it("valueFactsOf is the one in types.ts, re-exported", () => {
    expect(valueFactsOf({ ...confirmed(3), value: TWO } as ValueFacts)).toStrictEqual({ exact: false, reliableDigits: 3 });
  });
});

describe("weaken(a, b): the weaker of two", () => {
  it.each<[string, ValueFacts, ValueFacts, ValueFacts]>([
    ["fewer digits", confirmed(9), confirmed(5), confirmed(5)],
    ["a count over none", failedFacts(), confirmed(7), confirmed(7)],
    ["a warn over none", confirmed(9), unchecked(), { exact: false, reliableDigits: 9, warn: "unchecked" }],
    ["unaudited over unchecked", unchecked({ once: true }), unaudited(["Gamma"]), { exact: false, reliableDigits: null, warn: "unaudited", why: { once: true, unaudited: ["Gamma"] } }],
    ["exact only when both are", exactFacts(), failedFacts(), failedFacts()],
    ["exact and exact", exactFacts(), exactFacts(), exactFacts()],
    ["inexact from either", exactFacts(), { exact: true, reliableDigits: null, inexact: true }, { exact: true, reliableDigits: null, inexact: true }],
    ["the smaller uncDigits with its own σ", { ...confirmed(12), uncDigits: 6, uncSigma: "0.3e-5" }, { ...confirmed(10), uncDigits: 4, uncSigma: "0.2e-3" }, { ...confirmed(10), uncDigits: 4, uncSigma: "0.2e-3" }],
    ["uncDigits from the one that has it", confirmed(12), { ...confirmed(12), uncDigits: 4, uncSigma: "0.2e-3" }, { ...confirmed(12), uncDigits: 4, uncSigma: "0.2e-3" }],
    [
      "why merged: name lists united, flags or'd",
      { exact: false, reliableDigits: null, warn: "unaudited", why: { unaudited: ["Gamma", "Psi"], inherited: ["A"], decided: true } },
      { exact: false, reliableDigits: 8, why: { unaudited: ["Psi", "BesselJ"], rounded: ["B"], once: true } },
      { exact: false, reliableDigits: 8, warn: "unaudited", why: { unaudited: ["Gamma", "Psi", "BesselJ"], inherited: ["A"], rounded: ["B"], decided: true, once: true } },
    ],
  ])("%s", (_, a, b, want) => {
    expect(weaken(a, b)).toStrictEqual(want);
  });

  it.each<[string, ValueFacts]>([
    ["exact", exactFacts()],
    ["failed", failedFacts()],
    ["confirmed", confirmed(9)],
    ["unchecked with why", unchecked({ once: true, pastCap: true })],
    ["unaudited", unaudited(["int"])],
    ["inexact", { exact: true, reliableDigits: null, inexact: true }],
    ["with σ", { exact: false, reliableDigits: 11, uncDigits: 5, uncSigma: "0.8958e10" }],
    ["everything", { exact: false, reliableDigits: 4, warn: "unchecked", why: { inherited: ["A"], sigmaLost: ["W"] }, inexact: true, uncDigits: 3, uncSigma: "0.1e1" }],
  ])("weaken(x, exactFacts()) is x: %s", (_, x) => {
    expect(weaken(x, exactFacts())).toStrictEqual(x);
    expect(weaken(exactFacts(), x)).toStrictEqual(x);
  });

  it("weaken never changes its arguments", () => {
    const a = unaudited(["int"]);
    const b = unchecked({ once: true });
    weaken(a, b);
    expect(a).toStrictEqual(unaudited(["int"]));
    expect(b).toStrictEqual(unchecked({ once: true }));
  });
});

describe("inheritFrom(lent)", () => {
  it("no lent facts: exactFacts()", () => expect(inheritFrom([])).toStrictEqual(exactFacts()));
  it("one lent ⚠ 7: ⚠ 7 with why.inherited", () => {
    const f = inheritFrom([{ name: "A", facts: confirmed(7) }]);
    expect(f).toStrictEqual({ exact: false, reliableDigits: 7, why: { inherited: ["A"] } });
    expect(markOf({ ...f, value: THIRD }, STD12)).toEqual({ mark: "⚠", n: 7 });
  });
  it("a lent warn is inherited; a name that changes no mark is not named", () => {
    const f = inheritFrom([
      { name: "A", facts: unchecked() },
      { name: "B", facts: { exact: false, reliableDigits: null, inexact: true } },
    ]);
    expect(f).toStrictEqual({ exact: false, reliableDigits: null, warn: "unchecked", inexact: true, why: { inherited: ["A"] } });
  });
});

describe("forElements(items): the weakest element's facts (docs/04 2.1, non-number row)", () => {
  it("no element: exactFacts()", () => expect(forElements([])).toStrictEqual(exactFacts()));
  it("the fewest digits and the strongest warn; exact only when every element is", () => {
    expect(forElements([exactFacts(), confirmed(9), confirmed(5)])).toStrictEqual(confirmed(5));
    expect(forElements([exactFacts(), exactFacts()])).toStrictEqual(exactFacts());
    expect(forElements([confirmed(12), unchecked(), confirmed(8)])).toStrictEqual({ exact: false, reliableDigits: 8, warn: "unchecked" });
  });
  it("its mark is the weakest element's, as markOf gives a list", () => {
    const items = [{ ...exactFacts(), value: TWO }, { ...confirmed(9), value: THIRD }, { ...confirmed(12), value: THIRD }];
    expect(markOf({ ...forElements(items), value: THIRD }, STD12)).toEqual(markOf({ exact: false, reliableDigits: null, items }, STD12));
  });
});

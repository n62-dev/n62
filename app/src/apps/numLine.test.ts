// SPDX-License-Identifier: GPL-3.0-or-later
// R367f2: a Num value line's Home outcome as Solve and Function keep it: only confirmed digits, Home's ⚠, and the exponent
// letter changed in a decimal only (an exact text such as `Ei(1)` keeps its capital: `ei` is no name the engine knows).
import { afterEach, describe, expect, it } from "vitest";
import type { HomeOutcome } from "../calc/port.ts";
import { decimalFromString, ZERO_VALUE } from "../engine/format.ts";
import { lineValue, realValue } from "./numLine.ts";
import type { AppHost } from "./types.ts";
import { NameTable, setNames } from "../engine/nameRegistry.ts";
import { namedEntry, storedEntry } from "../input/entry.ts";

const settings = { digits: 12, angle: "rad", format: "std" } as const;
const outcome = (full: string, value: string, reliableDigits: number | null, exact = false): HomeOutcome =>
  ({ ok: true, display: "", approximate: !exact, full, value: { re: decimalFromString(value)!, im: ZERO_VALUE }, facts: { exact, reliableDigits } }) as HomeOutcome;

describe("R367f2: realValue", () => {
  it("an exact text with a capital letter keeps it (Ei(1)); a decimal's exponent mark is lower case", () => {
    expect(realValue(outcome("Ei(1)", "1.89511781635593675546652093433", 30), settings)?.text).toBe("Ei(1)");
    expect(realValue(outcome("Si(2)*E", "1", 30), settings)?.text).toBe("Si(2)*E");
    expect(realValue(outcome("1.5E-30", "1.5e-30", 30), settings)?.text).toBe("1.5e-30");
  });
  it("8 confirmed digits: shown and decimal hold only those, and the value is ⚠ (Home draws 1.4142136 ⚠ 8)", () => {
    const v = realValue(outcome("1.41421356237309504880168872420969807857", "1.41421356237309504880168872420969807857", 8), settings);
    expect(v?.shown).toBe("1.4142136");
    expect(v?.decimal).toBe("0.14142136e1");
    expect(v?.warned).toBe(true);
    expect(v?.facts).toEqual({ exact: false, reliableDigits: 8 });
  });
  it("controls: every shown digit confirmed is no ⚠; an exact value keeps every digit", () => {
    const pi = realValue(outcome("2*pi*50", "314.1592653589793238462643383279502884197", 39), settings);
    expect([pi?.shown, pi?.warned]).toEqual(["314.159265359", false]);
    const third = realValue(outcome("1/3", `0.${"3".repeat(40)}`, null, true), settings);
    expect([third?.shown, third?.decimal, third?.warned]).toEqual(["0.333333333333", `0.${"3".repeat(40)}e0`, false]);
  });
});

describe("R1003: a Num line reads the user's names through the registry, as Home's Enter does, and allocates none", () => {
  const names = [{ name: "DeltaT", kind: "var" as const }, { name: "DeltaT_", kind: "var" as const }];
  /** A host whose Home echoes the text it was sent (a real number, so lineValue keeps it), and whose allocate counts. */
  const host = (userNames: readonly { name: string; kind: "var" }[] = names) => {
    const sent: string[] = [];
    const valueOnly: unknown[] = [];
    const allocated: string[] = [];
    const calc = {
      ready: () => Promise.resolve(),
      home: (giac: string, _s: unknown, _f: unknown, _c: unknown, only: unknown) => (sent.push(giac), valueOnly.push(only), Promise.resolve(outcome("4", "4", null, true))),
      allocate: (d: string) => (allocated.push(d), Promise.resolve({ pair: { display: d, engine: d }, fresh: true })),
    };
    return { h: { calc, settings, userNames } as unknown as AppHost, sent, valueOnly, allocated };
  };
  afterEach(() => setNames(new NameTable()));
  // the probe's four rows (tools/probes/review-1208/bu-numline-registry.mts); expected: Home's text (derived, name-rules.md
  // section 3: "a typed ASCII name is never silently ΔT's variable")
  it.each([
    ["ΔT first", "\\operatorname{DeltaT}+1", "DeltaT_+1", [{ display: "ΔT", engine: "DeltaT" }, { display: "DeltaT", engine: "DeltaT_" }]],
    ["ΔT first", "\\operatorname{\\Delta T}+1", "DeltaT+1", [{ display: "ΔT", engine: "DeltaT" }, { display: "DeltaT", engine: "DeltaT_" }]],
    ["DeltaT first", "\\operatorname{DeltaT}+1", "DeltaT+1", [{ display: "DeltaT", engine: "DeltaT" }, { display: "ΔT", engine: "DeltaT_" }]],
    ["DeltaT first", "\\operatorname{\\Delta T}+1", "DeltaT_+1", [{ display: "DeltaT", engine: "DeltaT" }, { display: "ΔT", engine: "DeltaT_" }]],
  ])("%s, %s: the Num line sends Home's text, %s", async (_order, latex, giac, pairs) => {
    setNames(new NameTable(pairs));
    const home = await namedEntry(latex, "home", { names }, { allocate: () => Promise.reject(new Error("no fresh name expected")) });
    const { h, sent, allocated } = host();
    expect((await lineValue(h, latex))?.shown).toBe("4");
    expect(sent).toEqual([home.giac]);
    expect(sent).toEqual([giac]);
    expect(allocated).toEqual([]);
  });
  it("a display with no pair (a fresh ΔX) is refused, not stored: Home is not asked and nothing is allocated", async () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    const { h, sent, allocated } = host();
    expect(await lineValue(h, "\\operatorname{\\Delta x}+1")).toBeUndefined();
    expect([sent, allocated]).toEqual([[], []]);
    expect(() => storedEntry("\\operatorname{\\Delta x}+1", "home", { names })).toThrow("Δx is not a stored name");
  });
  it("controls: a plain stored name (rate) and a single letter as before; ▶ and := refused; Home's Enter unchanged", async () => {
    setNames(new NameTable([{ display: "rate", engine: "rate" }]));
    const { h, sent, valueOnly } = host([{ name: "rate", kind: "var" }]);
    await lineValue(h, "\\operatorname{rate}\\times2");
    await lineValue(h, "x+1");
    expect(sent).toEqual(["rate*2", "x+1"]);
    expect(await lineValue(h, "f\\left(x\\right):=x")).toBeUndefined(); // a definition is no value (sent nowhere)
    // a store, by ▶ or :=: the engine refuses it before it runs (valueOnly, R367)
    await lineValue(h, "5\\blacktriangleright\\operatorname{rate}");
    await lineValue(h, "x:=5");
    expect(sent).toEqual(["rate*2", "x+1", "rate:=5", "x:=5"]);
    expect(valueOnly).toEqual([true, true, true, true]);
    const fresh = await namedEntry("\\operatorname{\\Delta x}+1", "home", {}, { allocate: (d) => Promise.resolve({ pair: { display: d, engine: "Deltax" }, fresh: true }) });
    expect([fresh.giac, fresh.pairs]).toEqual(["Deltax+1", [{ display: "Δx", engine: "Deltax" }]]);
  });
});

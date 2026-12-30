// SPDX-License-Identifier: GPL-3.0-or-later
// G932: the unit part of a Units store row (state/storeRow.ts). Expected values: derived (1 km; σ 0.01 at 2 digits is
// "0.010", U = 2σ = "0.020").
import { describe, expect, it } from "vitest";
import { ZERO_VALUE } from "../engine/format.ts";
import { unitLatex } from "../input/chipUnit.ts";
import { sessionLine } from "./sessionLine.ts";
import { storeRow } from "./storeRow.ts";
import type { HistoryItem } from "./session.svelte.ts";

const d = (digits: string, exp: number) => ({ neg: false, digits, exp, sticky: false });
const km = { text: "km", dim: "m1", slot: { tokens: [{ prefix: "k", unit: "m" }] } };
const row = (over: Partial<HistoryItem> = {}): HistoryItem => ({
  id: 2, view: "home", latex: "\\res{1}{1}\\blacktriangleright A", status: "done", resultLatex: "1", text: "1", approximate: false,
  value: { re: d("1", 0), im: ZERO_VALUE }, facts: { exact: true, reliableDigits: null }, full: "1", fullExact: true, startedAt: 0, ...over,
});

describe("storeRow", () => {
  it("gives the row its unit, its input and the chip with that unit", () => {
    expect(storeRow(row(), km)).toEqual({
      slots: {}, unit: "km", dim: "m1", dimText: null, latex: unitLatex("km"), text: " km", input: row().latex,
      chip: { value: "1", exact: true, unit: km },
    });
  });
  it("writes σ before the unit, and the chip keeps it", () => {
    const u = storeRow(row({ value: { re: d("981", 0), im: ZERO_VALUE }, text: "9.81", full: "9.81", fullExact: false, facts: { exact: false, reliableDigits: null, uncSigma: "0.01" } }), km);
    expect(u?.unc).toMatchObject({ text: "0.010", expanded: "0.020" });
    expect(u?.text).toBe(" ± 0.010 km");
    expect(u?.chip).toMatchObject({ exact: false, unc: "0.01", unit: km });
  });
  it("is none for a unit that does not read back", () => {
    expect(storeRow(row(), { text: "%", dim: "", slot: { tokens: [{ unit: "percent" }] } })).toBeUndefined();
  });
  it("its session line has the unit and no slots (Copy as Python refuses it, never a bare number)", () => {
    const line = JSON.parse(sessionLine(row({ units: storeRow(row(), km)! }), { app: "x", t: new Date(0) })!) as Record<string, unknown>;
    expect(line["unit"]).toBe("km");
    expect("slots" in line).toBe(false);
  });
});

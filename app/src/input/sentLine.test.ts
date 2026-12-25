// SPDX-License-Identifier: GPL-3.0-or-later
// R1060: a line sent from Units that reads no box (▶, :=) draws each chip's unit again, as what it stores.
import { describe, expect, it } from "vitest";
import { unitLatex } from "./chipUnit.ts";
import { resKey } from "./chips.ts";
import { parsedOnRow, unitChips } from "./sentLine.ts";
import { bareChips } from "./unitCarry.ts";

const chip = { value: "5", exact: true };
const unit = (text: string) => ({ ...chip, unit: { text, dim: "m1", slot: { tokens: [{ unit: "m" }] } } });
const table = { [resKey(1)]: unit("m/s²"), [resKey(2)]: unit("%"), [resKey(3)]: chip };

describe("unitChips", () => {
  it("is bareChips's inverse: each bare chip with a unit gets it after its number and σ", () => {
    const drawn = `\\frac{\\res{1}{9.810\\pm0.010${unitLatex("m/s²")}}}{\\res{2}{3${unitLatex("%")}}}+\\res{1}{2${unitLatex("m/s²")}}\\blacktriangleright A`;
    expect(unitChips(bareChips(drawn), table)).toBe(drawn);
    expect(unitChips(drawn, table)).toBe(drawn);
  });
  it("leaves a chip with no unit, or none in the table, as it is", () => {
    for (const line of ["", "A:=\\res{3}{2}", "\\res{4}{7}\\blacktriangleright A", "\\const{c}{c}"]) expect(unitChips(line, table)).toBe(line);
  });
});

describe("parsedOnRow", () => {
  const line = "\\res{1}{3}\\blacktriangleright A";
  const stored = { inexact: false, unitDropped: true as const, unitStored: true as const };
  const on = (p: Parameters<typeof parsedOnRow>[1], units: boolean) => {
    const row: Parameters<typeof parsedOnRow>[0] = { latex: line };
    parsedOnRow(row, p, table, units);
    return row;
  };
  it("a store from Units draws the unit and says none was dropped", () => {
    expect(on(stored, true)).toEqual({ latex: `\\res{1}{3${unitLatex("m/s²")}}\\blacktriangleright A` });
  });
  it("elsewhere, or not a store, the row is as sent and the drop is noted; inexact too", () => {
    expect(on(stored, false)).toEqual({ latex: line, unitDropped: true });
    expect(on({ inexact: true, unitDropped: true }, true)).toMatchObject({ unitDropped: true, inexactInput: true });
  });
});

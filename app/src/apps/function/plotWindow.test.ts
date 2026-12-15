// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { Cell } from "./engineApi.ts";
import { editLabelKey, fitRange, holding, sampleXs } from "./plotWindow.ts";

const cell = (v: number | undefined, over: Partial<Cell> = {}): Cell => ({ ok: true, display: String(v), value: v === undefined ? undefined : ({ v, im: { digits: "" } } as never), ...over }) as Cell;
const num = (c: Cell | undefined): number | undefined => (c?.value as unknown as { v: number } | undefined)?.v;

describe("plotWindow (R371)", () => {
  it("labels: a range asks min, then max; Go to x has its own", () => {
    expect(editLabelKey({ kind: "x" })).toBe("plot.xmin");
    expect(editLabelKey({ kind: "x", max: true, min: 0 })).toBe("plot.xmax");
    expect(editLabelKey({ kind: "y" })).toBe("plot.ymin");
    expect(editLabelKey({ kind: "y", max: true, min: 0 })).toBe("plot.ymax");
    expect(editLabelKey({ kind: "goto" })).toBe("plot.goToLabel");
  });
  it("samples are plain decimals, ends included", () => {
    const xs = sampleXs(0, 0.01, 10);
    expect(xs).toHaveLength(11);
    expect(xs[0]).toBe("0");
    expect(xs[3]).toBe("0.003");
    expect(xs[10]).toBe("0.01");
    expect(sampleXs(-1, 1, 4)).toEqual(["-1", "-0.5", "0", "0.5", "1"]);
  });
  it("fit: the finite values' range with a 5 % margin; poles and failures are left out; none gives undefined", () => {
    expect(fitRange([[cell(0)], [cell(4)], [cell(1)]], num)).toEqual({ ymin: -0.2, ymax: 4.2 });
    expect(fitRange([[cell(0), cell(9, { ok: false })], [cell(2, { kind: "undef" } as never)], [cell(4)]], num)).toEqual({ ymin: -0.2, ymax: 4.2 });
    expect(fitRange([[cell(3)], [cell(3)]], num)).toEqual({ ymin: 3 - 1, ymax: 3 + 1 }); // flat: ±max(5 % of 3, 1)
    expect(fitRange([[cell(undefined)]], num)).toBeUndefined();
  });
  it("fit: a complex value is no y (sqrt(x-20) over x < 20 has none; ln of a negative x leaves its real part out)", () => {
    const complex = (v: number): Cell => cell(v, { value: { v, im: { digits: "1", exp: 0, neg: false } } as never });
    expect(fitRange([[complex(0)], [complex(0)]], num)).toBeUndefined();
    expect(fitRange([[cell(0)], [complex(50)], [cell(4)]], num)).toEqual({ ymin: -0.2, ymax: 4.2 });
  });
  it("holding: a window that holds x stays; another moves sideways to centre on it, its width kept", () => {
    const w = { xmin: -10, xmax: 10, ymin: -5, ymax: 5 };
    expect(holding(w, 3)).toBe(w);
    expect(holding(w, 50)).toEqual({ xmin: 40, xmax: 60, ymin: -5, ymax: 5 });
  });
  it("fit: values near ±1.1e308 give a span past the doubles, so a non-finite edge (R371f1: the caller refuses it)", () => {
    const y = fitRange([[cell(-1.1e308)], [cell(1.1e308)]], num);
    expect(y).toBeDefined();
    expect(Number.isFinite(y?.ymin) && Number.isFinite(y?.ymax)).toBe(false);
  });
});

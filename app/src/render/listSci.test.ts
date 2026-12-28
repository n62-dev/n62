// SPDX-License-Identifier: GPL-3.0-or-later
// F619: a list's or vector's elements in E notation are drawn ×10ⁿ, as a single number is. Expected values are `derived`
// (1ᴇ−20 = 1×10⁻²⁰, by the meaning of E notation).
import { describe, expect, it } from "vitest";
import { type ComplexValue, type PrecisionFacts } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { renderNumeric, type DisplayContext, type NumericResult } from "../state/displayMode.ts";
import { homeResultToLatex } from "./home.ts";

const ctx: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };
const q = (p: bigint, d: bigint) => decimalFromRational(p, d);
const el = (re: [bigint, bigint], im: [bigint, bigint] = [0n, 1n]): PrecisionFacts => ({
  value: { re: q(...re), im: q(...im) } satisfies ComplexValue,
  exact: true,
  reliableDigits: null,
});
const TINY: [bigint, bigint] = [1n, 10n ** 20n];
const row = (items: PrecisionFacts[], more: { braces?: true; shape?: [number, number] } = {}): NumericResult => ({
  facts: { exact: true, reliableDigits: null, items, ...more },
});
const drawn = (r: NumericResult, c = ctx) => renderNumeric(r, undefined, c, true);

describe("a list's elements in E notation (F619)", () => {
  it("a list: ×10ⁿ drawn, the text stays", () => {
    expect(drawn(row([el(TINY), el([2n, 1n])], { braces: true }))).toEqual({ text: "{1E-20,2}", latex: "\\{1\\times10^{-20},2\\}" });
  });
  it("a vector alike, a negative and a large element", () => {
    expect(drawn(row([el([-15n, 10n ** 8n]), el([3n * 10n ** 25n, 1n])]))?.latex).toBe("[-1.5\\times10^{-7},3\\times10^{25}]");
  });
  it("a complex element's two parts", () => {
    expect(drawn(row([el(TINY, [3n, 10n ** 30n]), el([2n, 1n])], { braces: true }))?.latex).toBe(
      "\\{1\\times10^{-20}+3\\times10^{-30}\\mathrm{i},2\\}",
    );
  });
  it("the decimal comma", () => {
    expect(drawn(row([el([15n, 10n ** 8n]), el([5n, 2n])], { braces: true }), { ...ctx, decimalComma: true })?.latex).toBe(
      "\\{1{,}5\\times10^{-7};2{,}5\\}",
    );
  });
  it("a PFX element is drawn as a single PFX number is", () => {
    expect(renderNumeric(row([el([1500n, 1n])], { braces: true }), "pfx", ctx, true)?.latex).toBe("\\{1.5\\,\\class{pfx}{\\mathrm{k}}\\}");
  });
  it("control: a list's long integer stays without digit groups; a matrix stays a grid", () => {
    expect(drawn(row([el([123456n, 1n])], { braces: true }))?.latex).toBe("\\{123456\\}");
    expect(drawn(row([el(TINY), el([2n, 1n])], { shape: [2, 1] }))?.latex).toBe("\\begin{pmatrix}1\\times10^{-20}\\\\2\\end{pmatrix}");
  });
  it("control: names with E in them are drawn as typed", () => {
    expect(homeResultToLatex("{E1,ME}")).toBe("\\{E1,ME\\}");
  });
});

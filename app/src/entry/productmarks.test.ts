// SPDX-License-Identifier: GPL-3.0-or-later
// R355: which leaves of the entry line get the product dot (entry/productmarks.ts dotLeaves), on R354's case table, so the
// line and the rows answer alike. The rows are what the field drew for each line (MathLive 0.111.1, the step-1 probe of
// test/productmarks.spec.ts read them the painter's way: each parent's children, in order).
import { describe, expect, it } from "vitest";
import { PRODUCT_CASES } from "../input/productCases.ts";
import { dotLeaves, letterName, type Leaf } from "./productmarks.ts";

const L = (kind: Leaf["kind"], text: string): Leaf => ({ kind, text });

/** The field's rows, as drawn. */
const DRAWN: Record<string, Leaf[][]> = {
  "ab": [[L("other", ""), L("name", "a"), L("name", "b"), L("other", "")]],
  "F1\\left(2.5\\right)": [[L("other", ""), L("name", "F"), L("digit", "1"), L("other", ""), L("other", "(2.5)"), L("other", "")], [L("other", "("), L("other", ""), L("digit", "2"), L("other", "."), L("digit", "5"), L("other", ")")]],
  "x_{1}y": [[L("other", ""), L("name", "x"), L("sub", "1"), L("name", "y"), L("other", "")], [L("other", ""), L("digit", "1")]],
  "\\Delta T": [[L("other", ""), L("name", "Δ"), L("name", "T"), L("other", "")]],
  "\\mu\\Omega": [[L("other", ""), L("name", "μ"), L("name", "Ω"), L("other", "")]],
  "2x": [[L("other", ""), L("digit", "2"), L("name", "x"), L("other", "")]],
  "x\\left(2\\right)": [[L("other", ""), L("name", "x"), L("other", ""), L("other", "(2)"), L("other", "")], [L("other", "("), L("other", ""), L("digit", "2"), L("other", ")")]],
  "\\operatorname{\\Delta T}": [[L("other", ""), L("name", "Δ"), L("other", "T")]],
  "\\operatorname{rate}": [[L("other", ""), L("other", "r"), L("other", "a"), L("other", "t"), L("other", "e")]],
  "\\operatorname{rate}x": [[L("glue", ""), L("word", "rate"), L("glue", ""), L("name", "x"), L("other", "")], [L("glue", ""), L("other", "r"), L("other", "a"), L("other", "t"), L("other", "e")]], // R358 (the alphaword.spec.ts probe)
  "\\sin x": [[L("other", "sin")], [L("other", ""), L("other", "sin"), L("other", ""), L("name", "x"), L("other", "")]],
  "x\\cdot y": [[L("other", ""), L("name", "x"), L("other", ""), L("other", "⋅"), L("other", ""), L("name", "y"), L("other", "")]],
  "T_{1}": [[L("other", ""), L("name", "T"), L("sub", "1"), L("other", "")], [L("other", ""), L("digit", "1")]],
  "0xFF+xF": [[L("other", ""), L("digit", "0"), L("name", "x"), L("name", "F"), L("name", "F"), L("other", ""), L("other", "+"), L("other", ""), L("name", "x"), L("name", "F"), L("other", "")]],
  "\\int x\\,dx": [[L("other", ""), L("other", "∫"), L("other", ""), L("name", "x"), L("other", ""), L("name", "d"), L("name", "x"), L("other", "")]],
  "x_{a}^{b}c": [[L("other", ""), L("name", "x"), L("sub", "ab"), L("name", "c"), L("other", "")], [L("other", ""), L("name", "a")], [L("other", ""), L("name", "b")]],
  "\\frac{ab}{cd}": [[L("other", ""), L("name", "c"), L("name", "d")], [L("other", ""), L("name", "a"), L("name", "b")]],
  "x^{2}y": [[L("other", ""), L("name", "x"), L("other", "2"), L("name", "y"), L("other", "")], [L("other", ""), L("digit", "2")]],
  "\\varepsilon x\\phi y\\vartheta z": [[L("other", ""), L("name", "ε"), L("name", "x"), L("name", "ϕ"), L("name", "y"), L("name", "ϑ"), L("name", "z"), L("other", "")]],
};

/** A gap's right side as the field draws it. */
const GLYPH: Record<string, string> = { "\\Omega": "Ω", "\\Delta": "Δ" };
const dotted = (latex: string): string[] => {
  const rows = DRAWN[latex];
  if (!rows) throw new Error(`no drawing of ${latex}`);
  return dotLeaves(latex, rows).map(([r, i]) => rows[r]?.[i]?.text ?? "?");
};

describe("dotLeaves (R355): the line dots what a row dots", () => {
  it.each(PRODUCT_CASES)("$latex", ({ latex, gaps }) => {
    expect(dotted(latex)).toEqual(gaps.map(([, b]) => GLYPH[b] ?? b.charAt(0)));
  });
  it("names side by side that are no product get no dot: a base literal's letters, an integral's dx, a power before a name", () => {
    expect(dotted("\\int x\\,dx")).toEqual([]);
    expect(dotted("x^{2}y")).toEqual([]);
    expect(dotted("x_{a}^{b}c")).toEqual([]);
  });
  it("a pair drawn side by side more often than the line multiplies it gets no dot (no wrong one)", () => {
    expect(dotted("0xFF+xF")).toEqual([]); // x F twice in the drawing, once a product: which one is not told
  });
  it("R358: a word's glue keeps it beside the next name; glue after a letter does not (as before)", () => {
    expect(dotLeaves("\\operatorname{rate}x", [[L("word", "rate"), L("glue", ""), L("glue", ""), L("name", "x")]])).toEqual([[0, 3]]);
    expect(dotLeaves("ab", [[L("name", "a"), L("glue", ""), L("name", "b")]])).toEqual([]);
  });
  it("a fraction's rows: both products dotted, whichever row is drawn first", () => {
    expect(dotted("\\frac{ab}{cd}")).toEqual(["d", "b"]);
  });
  it("the var forms of the Greek letters are the parser's names", () => {
    expect(dotted("\\varepsilon x\\phi y\\vartheta z")).toEqual(["x", "ϕ", "y", "ϑ", "z"]);
    expect(["ε", "ϵ", "Δ", "ω", "π", "Ā", "7"].map(letterName)).toEqual(["epsilon_", "epsilon_", "Delta", "omega", undefined, undefined, undefined]);
  });
});

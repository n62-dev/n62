// SPDX-License-Identifier: GPL-3.0-or-later
// R580: Giac's series remainder x^n*order_size(x) is the term O(xⁿ) (latex() and text of series(sin(x)/x,x,0,6), taylor(exp(x),x=0,4)
// and taylor(exp(x),x,0,4); engine build of 2026-11-16). The rule has three dialects in tidy.ts (the drawn latex, Copy as shown's text,
// the way back onto the line); one table of inputs all three must agree on, so none drifts.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { resultToEntry } from "./insertable.ts";
import { orderText, tidyGiacLatex } from "./tidy.ts";

const ORD = String.raw`\mathrm{order\_size}\left(x\right)`;
const O = (inner: string): string => String.raw`\mathit{O}\left(${inner}\right)`;

// [Giac's latex, Giac's text, drawn, Copy as shown's text]
const series: [string, string, string, string][] = [
  [String.raw`1-\frac{1}{6} \cdot x^{2}+x^{7} ${ORD}`, "1-1/6*x^2+x^7*order_size(x)", String.raw`1-\frac{1}{6}x^{2}+${O("x^{7}")}`, "1-1/6*x^2+O(x^7)"],
  [String.raw`1+x+\frac{1}{24} \cdot x^{4}+x^{5} ${ORD}`, "1+x+1/24*x^4+x^5*order_size(x)", String.raw`1+x+\frac{1}{24}x^{4}+${O("x^{5}")}`, "1+x+1/24*x^4+O(x^5)"],
  [
    String.raw`e^{4}+\frac{e^{4}}{120} \cdot \left(x-4\right)^{5}+\left(x-4\right)^{6} \mathrm{order\_size}\left(x-4\right)`,
    "exp(4)+exp(4)/120*(x-4)^5+(x-4)^6*order_size(x-4)",
    String.raw`\mathrm{e}^{4}+\frac{\mathrm{e}^{4}}{120}\left(x-4\right)^{5}+${O(String.raw`\left(x-4\right)^{6}`)}`,
    "exp(4)+exp(4)/120*(x-4)^5+O((x-4)^6)",
  ],
  // a coefficient of any shape is absorbed: O absorbs it
  [String.raw`1+2 \cdot x^{3} ${ORD}`, "1+2*x^3*order_size(x)", String.raw`1+${O("x^{3}")}`, "1+O(x^3)"],
  [String.raw`1+\frac{1}{6} \cdot x^{3} ${ORD}`, "1+1/6*x^3*order_size(x)", String.raw`1+${O("x^{3}")}`, "1+O(x^3)"],
  [String.raw`1+\frac{e^{4}}{120} \cdot x^{3} ${ORD}`, "1+exp(4)/120*x^3*order_size(x)", String.raw`1+${O("x^{3}")}`, "1+O(x^3)"],
  [String.raw`1+\sqrt{2} \cdot x^{3} ${ORD}`, "1+sqrt(2)*x^3*order_size(x)", String.raw`1+${O("x^{3}")}`, "1+O(x^3)"],
  [String.raw`1+x ${ORD}`, "1+x*order_size(x)", String.raw`1+${O("x")}`, "1+O(x)"],
  [String.raw`1-x^{3} ${ORD}`, "1-x^3*order_size(x)", String.raw`1-${O("x^{3}")}`, "1-O(x^3)"],
  [String.raw`x^{3} ${ORD}`, "x^3*order_size(x)", O("x^{3}"), "O(x^3)"],
];
// outside the shape: left as it is
const other: [string, string, string, string][] = [
  [String.raw`y^{3} ${ORD}`, "y^3*order_size(x)", String.raw`y^{3} \mathrm{order}_{size}\left(x\right)`, "y^3*order_size(x)"],
  [String.raw`\sin\left(x\right)^{2} ${ORD}`, "sin(x)^2*order_size(x)", String.raw`\sin\left(x\right)^{2} \mathrm{order}_{size}\left(x\right)`, "sin(x)^2*order_size(x)"],
  [ORD, "order_size(x)", String.raw`\mathrm{order}_{size}\left(x\right)`, "order_size(x)"],
];

describe("the series remainder (R580), the three dialects of one rule", () => {
  for (const [latex, text, drawn, shown] of [...series, ...other]) {
    it(text, () => {
      expect(tidyGiacLatex(latex)).toBe(drawn);
      expect(orderText(text)).toBe(shown);
    });
  }
  for (const [, text, drawn, shown] of series) {
    it(`${text}: back on the line it is the remainder again, not the letter O`, () => {
      const entry = resultToEntry(drawn);
      expect(entry).not.toContain("mathit");
      expect(latexToGiac(entry)).toContain("*order_size(x"); // Giac reads the remainder back
      expect(shown).not.toContain("order");
      expect(drawn).not.toContain("order");
    });
  }
  it("the tapped series goes back as the term itself", () => {
    expect(latexToGiac(resultToEntry(series[0]?.[2] ?? ""))).toBe("(1-(1/6)*x^2+x^7*order_size(x))");
    expect(latexToGiac(resultToEntry(series[2]?.[2] ?? ""))).toContain("(x-4)^6*order_size(x-4)");
  });
  // a function O of the user's is left as it is, in all three places (tidyGiacLatex draws no mark on it); R1096: a letter
  // beside a bracket is a product on the line, so it goes back within brackets
  for (const arg of ["x", "x^{2}", String.raw`\left(x-4\right)^{6}`]) {
    it(`a user's O(${arg}) is not made a remainder`, () => {
      const drawn = tidyGiacLatex(String.raw`O\left(${arg}\right)`);
      expect(drawn).toBe(String.raw`O\left(${arg}\right)`);
      expect(resultToEntry(drawn)).toBe(String.raw`\left(O\left(${arg}\right)\right)`);
      expect(orderText(`O(${arg})`)).toBe(`O(${arg})`);
    });
  }
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R580: Giac's text of a series' remainder (series(sin(x)/x,x,0,6), taylor(exp(x),x=0,4), taylor(exp(x),x,0,4); engine build of 2026-11-16)
import { describe, expect, it } from "vitest";
import { orderText } from "./orderText.ts";

describe("orderText", () => {
  const cases: [string, string][] = [
    ["1-1/6*x^2+1/120*x^4-1/5040*x^6+x^7*order_size(x)", "1-1/6*x^2+1/120*x^4-1/5040*x^6+O(x^7)"],
    ["1+x+1/24*x^4+x^5*order_size(x)", "1+x+1/24*x^4+O(x^5)"],
    ["exp(4)/120*(x-4)^5+(x-4)^6*order_size(x-4)", "exp(4)/120*(x-4)^5+O((x-4)^6)"],
    ["1+2*x^3*order_size(x)", "1+O(x^3)"],
    ["1+1/6*x^3*order_size(x)", "1+O(x^3)"],
    ["1+x*order_size(x)", "1+O(x)"],
    // controls: outside the shape the text stays
    ["y^3*order_size(x)", "y^3*order_size(x)"],
    ["order_size(x)", "order_size(x)"],
    ["x^2+3", "x^2+3"],
  ];
  for (const [raw, want] of cases) it(raw, () => expect(orderText(raw)).toBe(want));
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R996: log takes one value and at most one base. A third value, or a subscript base beside a bracketed base, is refused,
// never dropped (derived: log₂(8,4) has two bases, log(8,2,5) a value too many). The parser and the three emitters.
import { describe, expect, it } from "vitest";
import { latexToGiac } from "./latex-to-giac.ts";
import { jsonToJs } from "./emit-js.ts";
import { jsonToJsComplex } from "./emit-js-complex.ts";
import { mathJsonToGiac, type Json } from "./emit.ts";

const MSG = "log takes a value and at most one base";
const n = (v: string): Json => ({ num: v });

describe("R996: the parser refuses a log with more than one base", () => {
  it("log(8,2,5): three values", () => expect(() => latexToGiac("\\log\\left(8,2,5\\right)")).toThrow(MSG));
  it("log₂(8,4): a subscript base and a bracketed one", () => expect(() => latexToGiac("\\log_{2}\\left(8,4\\right)")).toThrow(MSG));
  it("log₂(8,4,5) and log(8,2,5,7)", () => {
    expect(() => latexToGiac("\\log_{2}\\left(8,4,5\\right)")).toThrow(MSG);
    expect(() => latexToGiac("\\log\\left(8,2,5,7\\right)")).toThrow(MSG);
  });
  it("controls: log(8,2), log₂(8), log₂x, log_b(x), ln(8,2) and sin(1,2) as before", () => {
    expect(latexToGiac("\\log\\left(8,2\\right)")).toBe("ln(8)/ln(2)");
    expect(latexToGiac("\\log_{2}\\left(8\\right)")).toBe("ln(8)/ln(2)");
    expect(latexToGiac("\\log_{2}x")).toBe("ln(x)/ln(2)");
    expect(latexToGiac("\\log_{b}\\left(x\\right)")).toBe("ln(x)/ln(b)");
    expect(latexToGiac("\\ln\\left(8,2\\right)")).toBe("ln(8,2)");
    expect(latexToGiac("\\sin\\left(1,2\\right)")).toBe("sin(1,2)");
  });
});

describe("R996: the emitters take a Log of at most two arguments", () => {
  const three: Json = ["Log", "x", n("2"), n("5")];
  const two: Json = ["Log", "x", n("2")];
  it("emit.ts", () => {
    expect(() => mathJsonToGiac(three)).toThrow(MSG);
    expect(mathJsonToGiac(two)).toBe("ln(x)/ln(2)");
  });
  it("emit-js.ts (the Function app's drawing)", () => {
    expect(() => jsonToJs(three)).toThrow(MSG);
    expect(jsonToJs(two)).toBe("(Math.log(x)/Math.log(2))");
  });
  it("emit-js-complex.ts", () => {
    expect(() => jsonToJsComplex(three)).toThrow(MSG);
    expect(jsonToJsComplex(two)).toBe("C.div(C.ln(C.cx(x)),C.ln(C.cx(2)))");
  });
});

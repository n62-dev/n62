// SPDX-License-Identifier: GPL-3.0-or-later
// R995: `3,5` typed for 3.5 under the point setting (a continental habit, the number pad's `,`) is refused with the rule,
// not "unexpected token at ','"; a comma inside a call stays the argument separator. Expected texts are the table's (derived).
import { describe, expect, it } from "vitest";
import { latexToGiac } from "./latex-to-giac.ts";

const RULE = "a comma separates arguments; the decimal mark is the point (Settings › Numbers)";
const refusal = (latex: string): string => {
  try {
    return `ok ${latexToGiac(latex)}`;
  } catch (e) {
    return (e as Error).message;
  }
};

describe("R995: a comma at the top of the line", () => {
  it("3,5, 2+3,5 and x=3,5 are refused with the rule", () => {
    for (const latex of ["3,5", "2+3,5", "x=3,5"]) expect(refusal(latex), latex).toBe(RULE);
  });
  it("controls: a comma inside a call is two arguments (round(3,5)), the decimal comma {,} is 3.5, other leftovers keep their refusal", () => {
    expect(refusal("\\operatorname{round}\\left(3,5\\right)")).toMatch(/^ok round\(3,5\)$/);
    expect(refusal("3{,}5")).toBe("ok 3.5");
    expect(refusal("1+2)")).not.toBe(RULE);
  });
});

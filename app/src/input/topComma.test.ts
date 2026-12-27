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

// R1067 (F601): `#` (Alpha + 3) and a `;` outside brackets are refused in our words, not "unsupported command \#" or
// "unexpected token". The `;` message names no setting: Alpha + + types `;` under the point setting too.
const HASH = "# has no meaning on a line: a hexadecimal number is written 0xFF";
const SEMI = "; separates list elements and arguments: it goes inside brackets";

describe("R1067: # and a ; at the top of the line", () => {
  it("# is refused in our words wherever it stands, typed \\# or bare", () => {
    for (const latex of ["\\#", "\\#F", "2\\#", "1+\\#", "#F", "\\sin\\left(\\#\\right)"]) expect(refusal(latex), latex).toContain(HASH);
    expect(refusal("\\#F")).not.toMatch(/unsupported command|unexpected token/);
  });
  it("3;5 is refused with the rule under both decimal marks, as are a first and a last ;", () => {
    for (const latex of ["3;5", "3{,}5;2", ";5", ";", "3;", "x:=3;5"]) expect(refusal(latex), latex).toBe(SEMI);
  });
  it("controls: inside brackets ; separates as before", () => {
    expect(refusal("\\left\\{3;5\\right\\}")).toBe(refusal("\\left\\{3,5\\right\\}"));
    expect(refusal("\\left\\{3;5\\right\\}")).toMatch(/^ok /);
    expect(refusal("\\operatorname{round}\\left(3;5\\right)")).toBe("ok round(3,5)");
    expect(refusal("\\begin{pmatrix}3;5\\end{pmatrix}")).not.toBe(SEMI);
  });
});

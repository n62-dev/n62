// SPDX-License-Identifier: GPL-3.0-or-later
// R945 (owner's bug list 5 point 4; sandra's bksp-model.md, rule 2; R957 for a power, below): ⌫ right after a structure acts at
// the end of its last box in the same press: it deletes the last leaf inside, never a press that only moves, and the cursor
// goes where that leaf was. A press that leaves an extra box without a value (□ or a lone sign) on a bare node takes the node
// with it, its main content staying; an emptied main box shows □. Del is the mirror (right before a structure, at the start
// of its first box). By real keys; every expected line, cursor and selection is derived from that rule (412 × 915).
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });

const PH = "\\placeholder{}";
const FRAC34 = ["d3", "div", "d4"];
const INV = ["shift", "div"];
const DEL = ["shift", "bksp"];

const sel = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });
const pos = (page: Page): Promise<number> => page.evaluate(() => window.n62.entry.field?.position ?? -1);
/** The LaTeX of everything before the cursor: where it stands, independent of the offsets. */
const before = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return mf ? mf.getValue(0, mf.position, "latex") : "<none>";
  });
const del = async (page: Page): Promise<string> => {
  await tap(page, DEL);
  return entryValue(page);
};

/** Presses until the line is empty (at most `max`): every line, each a press that changed it. */
async function walk(page: Page, key: () => Promise<string>, max = 14): Promise<string[]> {
  const lines: string[] = [];
  for (let i = 0; i < max; i++) {
    const l = await key();
    lines.push(l);
    if (l === "") break;
  }
  return lines;
}
/** ⌫ presses to the empty line, from the line as it stands; the caller says what the lines were. */
const bkspWalk = (page: Page): Promise<string[]> => walk(page, () => bksp(page));

test.beforeEach(async ({ page }) => {
  await open(page);
});

// ---- a power: R957 (the owner, 2026-12-02, the G2 way) replaces rule 2 there: ⌫ right after a power only goes into its
// exponent's end (A1), then one character a press, the key's own 2 and −1 too (A2), and the emptied exponent goes on the next
// press (A3). The lone-sign shortcut is gone: a − left in the exponent is deleted as a character. -------------------------

test("R957: 2 x² ⌫ goes into the exponent (the cursor after the key's 2); ⌫ ⌫ then give 2^□ and 2, the cursor after the 2", async ({ page }) => {
  await tap(page, ["d2", "sq"]);
  expect(await entryValue(page)).toBe("2^2");
  expect(await bksp(page)).toBe("2^2");
  expect(await sel(page)).toBe("");
  expect(await pos(page)).toBe(3);
  expect(await bksp(page)).toBe(`2^{${PH}}`);
  expect(await sel(page)).toBe(PH);
  expect(await bksp(page)).toBe("2");
  expect(await sel(page)).toBe("");
  expect(await before(page)).toBe("2");
});

test("R957: 2 x⁻¹ ⌫ ⌫ ⌫ ⌫ → 2^{-1} (into), 2^{-}, 2^□, 2", async ({ page }) => {
  await tap(page, ["d2", ...INV]);
  expect(await entryValue(page)).toBe("2^{-1}");
  expect(await bkspWalk(page)).toEqual(["2^{-1}", "2^{-}", `2^{${PH}}`, "2", ""]);
});

test("R957: 2 xʸ (−) 1 ▶ ⌫ walks as the x⁻¹ key: typed −1 is the same structure", async ({ page }) => {
  await tap(page, ["d2", "pow", "neg", "d1", "right"]);
  expect(await entryValue(page)).toBe("2^{-1}");
  expect(await bkspWalk(page)).toEqual(["2^{-1}", "2^{-}", `2^{${PH}}`, "2", ""]);
});

test("R957: 2 xʸ (−) 5 ▶ ⌫ ⌫: into the exponent, then the 5 alone (the − stays, a character of its own)", async ({ page }) => {
  await tap(page, ["d2", "pow", "neg", "d5", "right"]);
  expect(await bksp(page)).toBe("2^{-5}");
  expect(await bksp(page)).toBe("2^{-}");
});

test("2 xʸ (−) 5, the cursor inside: ⌫ takes the 5 and keeps the −, shown in the exponent; then ⌫ takes the power", async ({ page }) => {
  await tap(page, ["d2", "pow", "neg", "d5"]);
  expect(await bksp(page)).toBe("2^{-}");
  expect(await bksp(page)).toBe("2^{\\placeholder{}}");
  expect(await sel(page)).toBe(PH);
  expect(await bksp(page)).toBe("2");
});

test("R957: 5 eˣ 2 ▶ ⌫ ⌫ ⌫ → into the exponent, e^□, 5 (the e is a mark of the power)", async ({ page }) => {
  await tap(page, ["d5", "shift", "ln", "d2", "right"]);
  expect(await bkspWalk(page)).toEqual(["5\\exponentialE^2", `5\\exponentialE^{${PH}}`, "5", ""]);
});

test("R957: x xʸ 2 3 ▶ ⌫⌫⌫⌫ → into the exponent, x^2, x^{□}, x", async ({ page }) => {
  await tap(page, ["x", "pow", "d2"]);
  const afterTwo = await pos(page);
  await tap(page, ["d3", "right"]);
  expect(await entryValue(page)).toBe("x^{23}");
  expect(await bksp(page)).toBe("x^{23}");
  expect(await pos(page)).toBe(afterTwo + 1); // after the 3, inside the exponent
  expect(await bksp(page)).toBe("x^2");
  expect(await sel(page)).toBe("");
  expect(await pos(page)).toBe(afterTwo); // the cursor stays in the exponent, where the 3 was
  expect(await bksp(page)).toBe(`x^{${PH}}`);
  expect(await sel(page)).toBe(PH);
  expect(await bksp(page)).toBe("x");
  expect(await sel(page)).toBe("");
  expect(await before(page)).toBe("x");
});

test("x xʸ 2 3, the cursor still inside after the 3: ⌫⌫⌫ gives x^2, x^{□}, x", async ({ page }) => {
  await tap(page, ["x", "pow", "d2", "d3"]);
  expect(await bksp(page)).toBe("x^2");
  expect(await sel(page)).toBe("");
  expect(await bksp(page)).toBe(`x^{${PH}}`);
  expect(await sel(page)).toBe(PH);
  expect(await bksp(page)).toBe("x");
  expect(await sel(page)).toBe("");
});

test("R957: 2 x² ⌫ then a 3 goes into the exponent, where the first ⌫ put the cursor", async ({ page }) => {
  await tap(page, ["d2", "sq"]);
  await bksp(page);
  await tap(page, ["d3"]);
  expect(await entryValue(page)).toBe("2^{23}");
});

// ---- fractions, roots, brackets, functions ----------------------------------------------------------------------------

test("3÷4 ▶ ⌫ → 3, the cursor after the 3", async ({ page }) => {
  await tap(page, [...FRAC34, "right"]);
  expect(await entryValue(page)).toBe("\\frac34");
  expect(await bksp(page)).toBe("3");
  expect(await sel(page)).toBe("");
  expect(await before(page)).toBe("3");
});

test("sin 2 3 ▶ ⌫ → sin(2), the cursor after the 2", async ({ page }) => {
  await tap(page, ["sin", "d2"]);
  const at = await pos(page);
  await tap(page, ["d3", "right"]);
  expect(await bksp(page)).toBe("\\sin\\left(2\\right)");
  expect(await pos(page)).toBe(at);
  expect(await sel(page)).toBe("");
  await tap(page, ["d7"]);
  expect(await entryValue(page)).toBe("\\sin\\left(27\\right)");
});

test("R957: 3÷4 Sel Sel x⁻¹ takes 7 presses: into the exponent, (¾)^−, (¾)^□, (¾), (3), (□), the empty line", async ({ page }) => {
  await tap(page, [...FRAC34, "select", "select", ...INV]);
  const P = "\\left(\\frac34\\right)";
  expect(await entryValue(page)).toBe(`${P}^{-1}`);
  expect(await bkspWalk(page)).toEqual([`${P}^{-1}`, `${P}^{-}`, `${P}^{${PH}}`, P, "\\left(3\\right)", `\\left(${PH}\\right)`, ""]);
});

for (const [name, keys, wrap] of [
  ["√¾", ["shift", "sq"], (b: string) => (/^\d$/.test(b) ? `\\sqrt${b}` : `\\sqrt{${b}}`)],
  ["(¾)", ["paren"], (b: string) => `\\left(${b}\\right)`],
  ["sin(¾)", ["sin"], (b: string) => `\\sin\\left(${b}\\right)`],
  ["|¾|", ["shift", "neg"], (b: string) => `\\left|${b}\\right|`],
] as [string, string[], (b: string) => string][]) {
  test(`${name} takes 3 presses (▶ ▶ first): the ¾ is cut to 3 from outside, then □, then the line`, async ({ page }) => {
    await tap(page, [...keys, ...FRAC34, "right", "right"]);
    expect(await entryValue(page)).toBe(wrap("\\frac34"));
    expect(await bkspWalk(page)).toEqual([wrap("3"), wrap(PH), ""]);
  });
}

test("R957: 2 x² x² takes 8 presses: each power is gone into, emptied and removed; ⌫ after the bracket goes into the inner exponent", async ({ page }) => {
  await tap(page, ["d2", "sq", "sq"]);
  const P = "\\left(2^2\\right)";
  expect(await entryValue(page)).toBe(`${P}^2`);
  expect(await bkspWalk(page)).toEqual([`${P}^2`, `${P}^{${PH}}`, P, P, `\\left(2^{${PH}}\\right)`, "\\left(2\\right)", `\\left(${PH}\\right)`, ""]);
});

test("R957: 2 x⁻¹ x⁻¹ takes 10 presses", async ({ page }) => {
  await tap(page, ["d2", ...INV, ...INV]);
  const P = "\\left(2^{-1}\\right)";
  expect(await entryValue(page)).toBe(`${P}^{-1}`);
  expect(await bkspWalk(page)).toEqual([
    `${P}^{-1}`, `${P}^{-}`, `${P}^{${PH}}`, P, P, "\\left(2^{-}\\right)", `\\left(2^{${PH}}\\right)`, "\\left(2\\right)", `\\left(${PH}\\right)`, "",
  ]);
});

test("R957: 3÷(1+2 ▶ x⁻¹ takes 10 presses", async ({ page }) => {
  await tap(page, ["d3", "div", "paren", "d1", "add", "d2", "right", ...INV]);
  const f = (d: string): string => `\\frac{3}{${d}}`;
  expect(await entryValue(page)).toBe(f("\\left(1+2\\right)^{-1}"));
  expect(await bkspWalk(page)).toEqual([
    f("\\left(1+2\\right)^{-1}"),
    f("\\left(1+2\\right)^{-}"),
    f(`\\left(1+2\\right)^{${PH}}`),
    f("\\left(1+2\\right)"),
    f("\\left(1+\\right)"),
    f("\\left(1\\right)"),
    f(`\\left(${PH}\\right)`),
    f(PH),
    "3",
    "",
  ]);
});

test("R957: one-line 2 x⁻¹ takes 6 presses: into the exponent, (2)^−, (2)^□, (2), (□), the empty line", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["d2", ...INV]);
  const P = "\\left(2\\right)";
  expect(await entryValue(page)).toBe(`${P}^{-1}`);
  expect(await bkspWalk(page)).toEqual([`${P}^{-1}`, `${P}^{-}`, `${P}^{${PH}}`, P, `\\left(${PH}\\right)`, ""]);
});

test("one-line sin 2 3 ▶ ⌫ → sin(2): the name goes with the pair only when the body is emptied from its start", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["sin", "d2", "d3", "right"]);
  const open = "\\sin\\left(";
  expect(await entryValue(page)).toBe(`${open}23\\right)`);
  expect(await bksp(page)).toBe(`${open}2\\right)`);
  expect(await bksp(page)).toBe(`${open}${PH}\\right)`);
  expect(await bksp(page)).toBe("");
});

// ---- Del is the mirror: right before a structure it acts at the start of its first box ---------------------------------

test("Del right before 3÷4 acts at the start of the numerator: the 3 goes, □ shows there, selected; then the fraction is selected", async ({ page }) => {
  await tap(page, FRAC34);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldStart"));
  expect(await del(page)).toBe(`\\frac{${PH}}{4}`);
  expect(await sel(page)).toBe(PH);
  expect(await del(page)).toBe(`\\frac{${PH}}{4}`);
  expect(await sel(page)).toBe(`\\frac{${PH}}{4}`);
  expect(await del(page)).toBe("");
});

test("Del before sin(23): takes the 2 inside, the cursor stays before it, then 3, then □ and the line", async ({ page }) => {
  await tap(page, ["sin", "d2", "d3"]);
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldStart"));
  const s = (b: string): string => `\\sin\\left(${b}\\right)`;
  expect(await walk(page, () => del(page))).toEqual([s("3"), s(PH), ""]);
});

/** One press's outcome: the line, the LaTeX before the cursor and the selection. */
interface Step { line: string; before: string; sel: string }
const stepOf = async (page: Page, key: () => Promise<string>): Promise<Step> => {
  const line = await key();
  return { line, before: await before(page), sel: await sel(page) };
};
const toStart = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.n62.entry.field?.executeCommand("moveToMathfieldStart"));
};

test("Del before (¾)^{-1}: the mirror of ⌫ from outside: 5 presses, never a half bracket, the cursor and selection after each", async ({ page }) => {
  await tap(page, [...FRAC34, "select", "select", ...INV]);
  await toStart(page);
  const f = (n: string): string => `\\frac{${n}}{4}`;
  const b = (body: string): string => `\\left(${body}\\right)^{-1}`;
  const steps: Step[] = [];
  for (let i = 0; i < 6; i++) {
    steps.push(await stepOf(page, () => del(page)));
    if (steps[i]!.line === "") break;
  }
  expect(steps).toEqual([
    // rule 2 mirror: at the start of the bracket's first box, then the fraction's: the 3 goes, □ shows selected
    { line: b(f(PH)), before: PH, sel: PH },
    // rule 3 in an empty box: the fraction is not bare, so it is selected
    { line: b(f(PH)), before: f(PH), sel: f(PH) },
    // rule 4: the selected fraction goes, its box (the bracket's body) shows □
    { line: b(PH), before: PH, sel: PH },
    // rule 3 again: the bracket with its power is selected whole
    { line: b(PH), before: b(PH), sel: b(PH) },
    // rule 4: the line is empty
    { line: "", before: "", sel: "" },
  ]);
});

test("Del before 5 eˣ 2, right after the 5: the bare power has no main, so eˣ goes with its 2 in one press and the 5 stays; at the line end Del does nothing", async ({ page }) => {
  await tap(page, ["d5", "shift", "ln", "d2", "right"]);
  await toStart(page);
  await tap(page, ["right"]); // after the 5, before eˣ
  expect(await before(page)).toBe("5");
  const steps = [await stepOf(page, () => del(page)), await stepOf(page, () => del(page))];
  expect(steps).toEqual([
    { line: "5", before: "5", sel: "" },
    { line: "5", before: "5", sel: "" },
  ]);
});

test("Del before 5 eˣ 2 from the line start: the 5, then eˣ with its 2; the cursor stays at the start", async ({ page }) => {
  await tap(page, ["d5", "shift", "ln", "d2", "right"]);
  await toStart(page);
  const steps = [await stepOf(page, () => del(page)), await stepOf(page, () => del(page))];
  expect(steps).toEqual([
    { line: "\\exponentialE^2", before: "", sel: "" },
    { line: "", before: "", sel: "" },
  ]);
});

// ---- Home and CAS, the same keys ----------------------------------------------------------------------------------------

for (const view of ["home", "cas"] as const) {
  test(`${view}: 2 x² ⌫ ⌫ ⌫ → 2 (R957) and 3÷4 ▶ ⌫ → 3`, async ({ page }) => {
    await tap(page, [`@${view}`]);
    await tap(page, ["d2", "sq"]);
    expect(await bksp(page)).toBe("2^2");
    expect(await bksp(page)).toBe(`2^{${PH}}`);
    expect(await bksp(page)).toBe("2");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, [...FRAC34, "right"]);
    expect(await bksp(page)).toBe("3");
  });
}

// ---- inside a box (rule 1) stays: c06 of the core list, 1/23 ⌫ → 1/2 ---------------------------------------------------

test("1÷2 3, the cursor inside the denominator: ⌫ takes the 3 only", async ({ page }) => {
  await tap(page, ["d1", "div", "d2", "d3"]);
  expect(await bksp(page)).toBe("\\frac12");
  expect(await sel(page)).toBe("");
});

test("typing after a press that only emptied a box fills it: 3÷4 ▶ ⌫ ⌫ then 7 → 7", async ({ page }) => {
  await tap(page, [...FRAC34, "right"]);
  await bksp(page); // 3
  await bksp(page); // the line is empty
  await tap(page, ["d7"]);
  expect(await entryValue(page)).toBe("7");
});

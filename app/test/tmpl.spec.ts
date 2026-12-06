// SPDX-License-Identifier: GPL-3.0-or-later
// R10: the Tmpl palette (spec/keyboard.yaml `templates:`) and the a b/c key, on the real engine. Every template is
// filled from the keys and must give exactly its `sample` (so the parser cases are what MathLive really writes),
// then its value. Expected values derived by hand (parser.yaml `tmpl-*`); 2.5 ↔ 5/2 is G2 item 29 (device).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, sheet, sheetKey, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const active = (page: Page) => sheet(page).locator('[data-active="true"]');

/** Tmpl, then a tap on the cell. */
async function insert(page: Page, id: string): Promise<void> {
  await tap(page, ["tmpl"]);
  await sheet(page).locator(`[data-id="${id}"]`).tap();
  await expect(sheet(page)).toBeHidden();
}

test("Tmpl opens the 6 × 3 grid on the fraction; arrows move in two dimensions; Enter inserts; Tmpl and Esc close", async ({ page }) => {
  await tap(page, ["tmpl"]);
  await expect(sheet(page).locator('[role="menuitem"]')).toHaveCount(18);
  await expect(active(page)).toHaveAttribute("data-id", "frac");
  await expect(page.getByTestId("sheet-hint")).toHaveText("Fraction");
  await sheetKey(page, ["down"]);
  await expect(active(page)).toHaveAttribute("data-id", "sqrt");
  await sheetKey(page, ["right"]);
  await expect(active(page)).toHaveAttribute("data-id", "nthroot");
  await sheetKey(page, ["up", "up"]); // round the column: power, then mixed
  await expect(active(page)).toHaveAttribute("data-id", "mixed");
  await sheetKey(page, ["left"]);
  await expect(active(page)).toHaveAttribute("data-id", "abs");
  await sheetKey(page, ["sin"]); // letters do nothing in the grid, nothing goes through (a digit picks since R972)
  await expect(active(page)).toHaveAttribute("data-id", "abs");
  expect(await entryValue(page)).toBe("");
  await sheetKey(page, ["enter"]);
  await tap(page, ["neg", "d3"]);
  expect(await entryValue(page)).toBe("\\left|-3\\right|");
  // the last pick is remembered: Tmpl, Enter repeats it
  await tap(page, ["esc", "tmpl"]);
  await expect(active(page)).toHaveAttribute("data-id", "abs");
  await tap(page, ["tmpl"]);
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["tmpl", "esc"]);
  await expect(sheet(page)).toBeHidden();
});

// [cell, keys after the insert, the yaml sample, the Home result]
const FILLS: [string, string[], string, string | undefined][] = [
  ["evalat", ["x", "sq", "right", "x", "right", "d3"], "\\left.x^2\\right|_{x=3}", "9"],
  ["deriv", ["x", "sq", "right", "x"], "\\frac{\\partial x^2}{\\partial x}", undefined],
  ["cases", ["x", "right", "x", "shift", "dot", "d0", "right", "d1", "right", "x", "shift", "dot", "d1"], "\\begin{cases}x & \\text{if }x=0\\\\ 1 & \\text{if }x=1\\end{cases}", undefined],
  ["matrix22", ["d1", "right", "d2", "right", "d3", "right", "d4"], "\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}", undefined],
  // (R43, F34: ▶ out of sin's bracket stops at the end of the numerator; the next ▶ goes to the denominator)
  ["limit", ["x", "right", "d0", "right", "div", "sin", "x", "right", "right", "x"], "\\lim_{x\\to0}\\left(\\frac{\\sin\\left(x\\right)}{x}\\right)", "1"],
  ["integral", ["neg", "d1", "right", "d1", "d0", "right", "x", "sq", "right", "x"], "\\int_{-1}^{10}x^2\\,\\mathrm{d}x", "333.666666667"],
  ["rowvec", ["d1", "right", "d2"], "\\begin{pmatrix}1 & 2\\end{pmatrix}", undefined],
  ["colvec", ["d1", "right", "d2"], "\\begin{pmatrix}1\\\\ 2\\end{pmatrix}", undefined],
  ["sum", ["shift", "alpha", "log", "right", "d1", "right", "d1", "d0", "right", "shift", "alpha", "log", "sq"], "\\sum_{k=1}^{10}\\left(k^2\\right)", "385"],
  ["product", ["shift", "alpha", "log", "right", "d1", "right", "d1", "d0", "right", "shift", "alpha", "log"], "\\prod_{k=1}^{10}\\left(k\\right)", "3628800"],
  ["logbase", ["d1", "d6", "right", "d2", "d5", "d6"], "\\log_{16}\\left(256\\right)", "2"],
];

for (const [id, keys, sample, result] of FILLS)
  test(`${id}: filled from the keys it is ${sample}${result ? ` = ${result}` : ""}`, async ({ page }) => {
    await insert(page, id);
    await tap(page, keys);
    expect(await entryValue(page)).toBe(sample);
    if (result === undefined) return;
    await tap(page, ["enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", result);
  });

// G770 (F470): a nested definite integral in Home is a value within the default budget (518,000 of Giac's checks), not
// "Stopped: it took too long": the keys are the owner's (Tmpl ∫, 0 ▶ 2 ▶, Tmpl ∫, 0 ▶ 3 ▶ x x² + y x² ▶ y ▶ ▶ x). ∫₀²∫₀³ (x²+y²) dy dx = ∫₀² (3x² + 9) dx = 8 + 18.
test("G770: ∫₀²∫₀³ (x²+y²) dy dx typed from the keys is 26 (it took too long: 1.7 million checks)", async ({ page }) => {
  await insert(page, "integral");
  await tap(page, ["d0", "right", "d2", "right"]);
  await insert(page, "integral");
  await tap(page, ["d0", "right", "d3", "right", "x", "sq", "add", "shift", "x", "sq", "right", "shift", "x", "right", "right", "x"]);
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "26");
});

test("mixed number: 2, then the template takes the 2 as its whole part: 2 11/13 = 37/13", async ({ page }) => {
  await tap(page, ["d2"]);
  await insert(page, "mixed");
  await tap(page, ["d1", "d1", "right", "d1", "d3"]);
  expect(await entryValue(page)).toBe("2\\tfrac{11}{13}");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.84615384615");
});

test("DMS: 30°15′36″ is 30.26 in DEG and sin(30°0′0″) = 0.5 in RAD and DEG (degrees in every angle mode)", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await insert(page, "dms");
  await tap(page, ["d3", "d0", "right", "d1", "d5", "right", "d3", "d6"]);
  expect(await entryValue(page)).toBe("30\\degree15\\prime36\\doubleprime");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "30.26");
  for (const angle of ["deg", "rad"] as const) {
    await page.evaluate((a) => window.n62.session.setAngle(a), angle);
    await tap(page, ["sin"]);
    await insert(page, "dms");
    // the key takes sin's selected □ as its degrees, bare (R43b); one ▶ leaves the degrees for the minutes
    await tap(page, ["d3", "d0", "right", "d0", "right", "d0"]);
    expect(await entryValue(page)).toBe("\\sin\\left(30\\degree0\\prime0\\doubleprime\\right)");
    await tap(page, ["enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "0.5");
  }
});

test("x² on sin's selected □ keeps the bracket (R43b)", async ({ page }) => {
  await tap(page, ["sin", "sq"]);
  expect(await entryValue(page)).toBe("\\sin\\left(\\left(\\placeholder{}\\right)^2\\right)");
});

test("a key's template from the palette: the root and the power, as their keys insert them", async ({ page }) => {
  await insert(page, "sqrt");
  await tap(page, ["d9", "right", "add"]);
  await insert(page, "power");
  await tap(page, ["d2", "right", "d3"]);
  expect(await entryValue(page)).toBe("\\sqrt9+2^3"); // MathLive writes one-digit arguments without braces
});

test("a b/c on an empty line: 2.5 ↔ 5/2 (as on the G2), a+bi ↔ polar; while typing it is the fraction", async ({ page }) => {
  await tap(page, ["d5", "div", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.5");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5/2");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.5");
  expect(await entryValue(page)).toBe("");
  await tap(page, ["d3", "add", "d4", "shift", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "3+4*i");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5∡0.927295218002"); // atan(4/3), oracle
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "3+4*i");
  await tap(page, ["d1", "frac", "d4"]);
  expect(await entryValue(page)).toBe("\\frac14");
});

test("a b/c in CAS: exact 5/2 ↔ 2.5", async ({ page }) => {
  await tap(page, ["@cas", "d5", "div", "d2", "enter"]);
  const last = page.locator('[data-testid="result"]').last().locator(".math");
  await expect(last).toHaveAttribute("data-latex", "\\frac{5}{2}");
  await tap(page, ["frac"]);
  await expect(last).toHaveAttribute("data-latex", "2.5");
  await tap(page, ["frac"]);
  await expect(last).toHaveAttribute("data-latex", "\\frac{5}{2}");
});

// R75 (F68): after a matrix, a column vector, a { } list or a bracket group, x², xʸ, x⁻¹ and ÷ take the whole group as
// their base or numerator (#@), as after a number. Values derived by hand: [[1,2],[3,4]]² = [[7,10],[15,22]], its
// inverse (1/det = −1/2) [[-2,1],[1.5,-0.5]], halved [[0.5,1],[1.5,2]]; a list elementwise ({1,2}⁻¹ = {1,0.5}). The list
// and the bracket group took the whole group before R75 too (regression cases); {1,2}² is left without a value: Giac
// gives 5, the scalar square, not the elementwise {1,4} (a finding of R75's report).
const M = "\\begin{pmatrix}1 & 2\\\\ 3 & 4\\end{pmatrix}";
const V = "\\begin{pmatrix}1\\\\ 2\\end{pmatrix}";
const L = "\\left\\{1,2\\right\\}";
const P = "\\left(1+2\\right)";
const GROUPS: [string, (page: Page) => Promise<void>, string, Record<string, string | undefined>][] = [
  ["a 2×2 matrix", async (page) => { await insert(page, "matrix22"); await tap(page, ["d1", "right", "d2", "right", "d3", "right", "d4", "right"]); }, M,
    { sq: "[[7,10],[15,22]]", pow: "[[7,10],[15,22]]", inv: "[[-2,1],[1.5,-0.5]]", div: "[[0.5,1],[1.5,2]]" }],
  ["a column vector", async (page) => { await insert(page, "colvec"); await tap(page, ["d1", "right", "d2", "right"]); }, V,
    { div: "[[0.5],[1]]" }],
  ["a { } list", (page) => tap(page, ["shift", "d8", "d1", "comma", "d2", "right"]), L,
    { sq: "{1,4}", pow: "{1,4}", inv: "{1,0.5}", div: "{0.5,1}" }], // R80: Giac's list type, shown in braces; elementwise
  ["a bracket group", (page) => tap(page, ["paren", "d1", "add", "d2", "right"]), P, { sq: "9", pow: "9", inv: "0.333333333333", div: "1.5" }],
];
const OPS: [string, string[], (g: string) => string][] = [
  ["sq", ["sq"], (g) => `${g}^2`],
  ["pow", ["pow", "d2", "right"], (g) => `${g}^2`],
  ["inv", ["shift", "div"], (g) => `${g}^{-1}`],
  ["div", ["div", "d2", "right"], (g) => `\\frac{${g}}{2}`],
];
for (const [name, enter, group, values] of GROUPS)
  for (const [op, keys, form] of OPS)
    test(`R75: ${op} after ${name} takes the whole group${values[op] ? ` = ${values[op]}` : ""}`, async ({ page }) => {
      await enter(page);
      expect(await entryValue(page)).toBe(group);
      await tap(page, keys);
      expect(await entryValue(page)).toBe(form(group));
      if (values[op] === undefined) return;
      await tap(page, ["enter"]);
      await expect(lastResult(page)).toHaveAttribute("data-text", values[op] as string);
    });

test("R75: in the one-line mode x⁻¹ after a matrix brackets all of it: (M)^-1 = [[-2,1],[1.5,-0.5]]", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await insert(page, "matrix22");
  await tap(page, ["d1", "right", "d2", "right", "d3", "right", "d4", "right", "shift", "div"]);
  expect(await entryValue(page)).toBe(`\\left(${M}\\right)^{-1}`);
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "[[-2,1],[1.5,-0.5]]");
});

// R972: Tmpl (6 columns) and Shift + 9 (8 columns) draw each cell's digit in its corner, as Chars does; a digit picks that cell of the
// row with the focus (the first row on opening), a digit past the row's last cell is a dead press. Shift + 6 keeps its keys at their places.
test.describe("R972: a cell is picked by the digit in its corner", () => {
  test("Tmpl: each cell shows 1 to 6 in its corner; 2 puts the power in, as a tap does, and the sheet closes", async ({ page }) => {
    await tap(page, ["tmpl"]);
    await expect(sheet(page).locator('[role="menuitem"]')).toHaveCount(18);
    await expect(sheet(page).getByTestId("cell-digit")).toHaveText([..."123456", ..."123456", ..."123456"]);
    await expect(sheet(page).getByTestId("cell-key")).toHaveCount(0);
    await tap(page, ["d2"]);
    await expect(sheet(page)).toBeHidden();
    const byDigit = await entryValue(page);
    expect(byDigit).not.toBe("");
    await tap(page, ["esc"]);
    await insert(page, "power");
    expect(await entryValue(page)).toBe(byDigit);
  });

  test("Tmpl, ▼, 1 picks the first cell of row 2 (the square root)", async ({ page }) => {
    await tap(page, ["tmpl"]);
    await sheetKey(page, ["down"]);
    await expect(active(page)).toHaveAttribute("data-id", "sqrt");
    await tap(page, ["d1"]);
    await expect(sheet(page)).toBeHidden();
    const byDigit = await entryValue(page);
    expect(byDigit).toContain("sqrt");
    await tap(page, ["esc"]);
    await insert(page, "sqrt");
    expect(await entryValue(page)).toBe(byDigit);
  });

  test("Shift + 9: each cell shows its digit, 1 to 8; 3 puts \\infty in", async ({ page }) => {
    await tap(page, ["shift", "d9"]);
    await expect(sheet(page).locator('[role="menuitem"]')).toHaveCount(25);
    const digits = await sheet(page).getByTestId("cell-digit").allTextContents();
    expect(digits).toEqual([..."12345678", ..."12345678", ..."12345678", "1"]);
    await expect(sheet(page).getByTestId("cell-key")).toHaveCount(0);
    await tap(page, ["d3"]);
    await expect(sheet(page)).toBeHidden();
    expect(await entryValue(page)).toBe("\\infty");
  });

  test("a digit past the row's last cell is a dead press: Tmpl 7 0, Shift + 9 9 0 and a short last row", async ({ page }) => {
    await tap(page, ["tmpl"]);
    await sheetKey(page, ["d7", "d8", "d9", "d0"]);
    await expect(sheet(page)).toBeVisible();
    expect(await entryValue(page)).toBe("");
    await tap(page, ["esc", "shift", "d9"]);
    await sheetKey(page, ["d9", "d0"]);
    await expect(sheet(page)).toBeVisible();
    expect(await entryValue(page)).toBe("");
    await sheetKey(page, ["down", "down", "down"]); // the last row holds one cell (25 = 3 × 8 + 1)
    await expect(active(page)).toHaveAttribute("data-id", await sheet(page).locator('[role="menuitem"]').last().getAttribute("data-id") ?? "");
    await sheetKey(page, ["d2"]);
    await expect(sheet(page)).toBeVisible();
    expect(await entryValue(page)).toBe("");
  });

  test("Shift + 6 still shows its keys, and 7 picks <", async ({ page }) => {
    await tap(page, ["shift", "d6"]);
    await expect(sheet(page).getByTestId("cell-key")).toHaveCount(11);
    await expect(sheet(page).getByTestId("cell-digit")).toHaveCount(0);
    await tap(page, ["d7"]);
    await expect(sheet(page)).toBeHidden();
    expect(await entryValue(page)).toBe("<");
  });
});

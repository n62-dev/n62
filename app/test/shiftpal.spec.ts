// SPDX-License-Identifier: GPL-3.0-or-later
// R18: the Shift palettes, on the real engine. Shift + 6 is the G2's relations and logic grid (4 × 3, each cell picked
// by the key at its place, shown on the cell); Shift + 9 its symbols and Greek grid (8 × 3, no key labels, G2 item 37).
// Both open on the last pick, Esc closes them, and the digits pick inside them, so Shift + 6 cannot toggle.
// Every cell is picked here by key or by tap and evaluated; the entry strings are what MathLive writes (the parser
// cases of tests/golden/parser.yaml group "palettes" use them). Expected values derived by hand.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, lastResult, open, sheet, sheetKey, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const lastRow = (page: Page) => page.locator('[data-testid="result"]').last();

/** Shift + the key, then a tap on the cell. */
async function tapCell(page: Page, opener: "d6" | "d9", id: string): Promise<void> {
  await tap(page, ["shift", opener]);
  await sheet(page).locator(`[data-id="${id}"]`).tap();
  await expect(sheet(page)).toBeHidden();
}
/** R357: after Store ▶, Shift + 9 opens the palette over the store sheet; a Greek cell types its letter into the name (Enter stores it). */
async function storeCell(page: Page, id: string): Promise<void> {
  await tap(page, ["shift", "d9"]);
  await page.getByTestId("store").locator(`[data-grid] [data-id="${id}"]`).tap();
  await expect(page.getByTestId("store").locator("[data-grid]")).toHaveCount(0); // back on the name, the letter typed
}

test("Shift + 6: the 4 × 3 grid shows 7 8 9 ÷ / 4 5 6 × / 1 2 3; that key picks its cell; Esc closes; 6 picks AND", async ({ page }) => {
  await tap(page, ["shift", "d6"]);
  await expect(sheet(page).locator('[role="menuitem"]')).toHaveCount(11);
  await expect(page.getByTestId("sheet-title")).toHaveText("Relations and logic");
  await expect(sheet(page).getByTestId("cell-key")).toHaveText(["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3"]);
  await expect(active(page)).toHaveAttribute("data-id", "lt");
  await sheetKey(page, ["down", "right"]);
  await expect(active(page)).toHaveAttribute("data-id", "ne");
  await expect(page.getByTestId("sheet-hint")).toHaveText("Not equal");
  await tap(page, ["d8"]); // the key at ≤'s place picks it, wherever the highlight is
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("\\le");
  // it opens on the last pick, so Shift + 6, Enter repeats it
  await tap(page, ["shift", "d6"]);
  await expect(active(page)).toHaveAttribute("data-id", "le");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["shift", "d6", "esc"]);
  await expect(sheet(page)).toBeHidden();
  // Shift + 6 inside the palette is the key 6: it picks AND, it does not close
  await tap(page, ["shift", "d6", "shift", "d6"]);
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("\\le\\operatorname{\\mathrm{AND}}");
});

// [keys, the entry MathLive writes, the Home result]; "S6" = Shift + 6 (the next key picks by its place)
const S6 = ["shift", "d6"];
const BY_KEY: [string, string[], string, string][] = [
  ["2 ≤ 3", ["d2", ...S6, "d8", "d3"], "2\\le3", "true"],
  ["3 ≥ 4", ["d3", ...S6, "div", "d4"], "3\\ge4", "false"],
  ["2 < 1", ["d2", ...S6, "d7", "d1"], "2<1", "false"],
  ["2 > 1", ["d2", ...S6, "d9", "d1"], "2>1", "true"],
  ["2 == 2", ["d2", ...S6, "d4", "d2"], "2==2", "true"],
  ["1 ≠ 2", ["d1", ...S6, "d5", "d2"], "1\\ne2", "true"],
  ["2>1 AND 1<2", ["d2", ...S6, "d9", "d1", ...S6, "d6", "d1", ...S6, "d7", "d2"], "2>1\\operatorname{\\mathrm{AND}}1<2", "true"],
  ["2<1 OR 1<2", ["d2", ...S6, "d7", "d1", ...S6, "mul", "d1", ...S6, "d7", "d2"], "2<1\\operatorname{\\mathrm{OR}}1<2", "true"],
  ["2>1 XOR 1<2", ["d2", ...S6, "d9", "d1", ...S6, "d2", "d1", ...S6, "d7", "d2"], "2>1\\operatorname{\\mathrm{XOR}}1<2", "false"],
  ["2<1 XOR 1<2", ["d2", ...S6, "d7", "d1", ...S6, "d2", "d1", ...S6, "d7", "d2"], "2<1\\operatorname{\\mathrm{XOR}}1<2", "true"],
  ["NOT(2<1)", [...S6, "d1", "d2", ...S6, "d7", "d1"], "\\operatorname{\\mathrm{NOT}}\\left(2<1\\right)", "true"],
  ["EQ(2,2)", [...S6, "d3", "d2", "right", "d2"], "\\operatorname{\\mathrm{EQ}}\\left(2,2\\right)", "true"],
  ["EQ(2,3)", [...S6, "d3", "d2", "right", "d3"], "\\operatorname{\\mathrm{EQ}}\\left(2,3\\right)", "false"],
];

for (const [name, keys, entry, result] of BY_KEY)
  test(`Shift + 6 by key: ${name} = ${result}`, async ({ page }) => {
    await tap(page, keys);
    await expect.poll(() => entryValue(page)).toBe(entry); // (R991: before the sheet's view is in, the keys wait for it)
    await tap(page, ["enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", result);
  });

// R18f1: == tests values, never Giac's structural == (decisions "2026-10-14 R18 defaults" point 6)
test("x == 2 with x free stays x==2, never false; sin(1)²+cos(1)² == 1 is true; a float side is marked ≈", async ({ page }) => {
  await tap(page, ["x", ...S6, "d4", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "(x==2)");
  await expect(lastRow(page).getByTestId("mark")).toHaveCount(0);
  await page.evaluate(() => window.n62.session.submit("\\sin\\left(1\\right)^2+\\cos\\left(1\\right)^2==1"));
  await expect(lastResult(page)).toHaveAttribute("data-text", "true");
  await expect(lastRow(page).getByTestId("mark")).toHaveCount(0);
  await page.evaluate(() => window.n62.session.submit("\\operatorname{evalf}\\left(\\pi\\right)==\\pi"));
  await expect(lastResult(page)).toHaveAttribute("data-text", "true");
  await expect(lastRow(page).getByTestId("mark")).toHaveText("≈");
});

// R18f3 (F35): an open test with no free name, or with a product, stays as typed, never Giac's 0; Home draws it from
// Giac's latex() (π, not "pi"); Ans carries it as the test again
test("a closed == the rule leaves open stays as typed and is drawn as maths; Ans keeps it", async ({ page }) => {
  await page.evaluate(() =>
    window.n62.session.submit("\\cos\\left(\\frac{\\pi}{7}\\right)-\\cos\\left(\\frac{2\\pi}{7}\\right)+\\cos\\left(\\frac{3\\pi}{7}\\right)==\\frac{1}{2}"));
  await expect(lastResult(page)).toHaveAttribute("data-text", "((cos(pi/7)-cos(2*pi/7)+cos(3*pi/7))==(1/2))");
  await expect(lastResult(page)).toContainText("π");
  await expect(lastResult(page)).not.toContainText("pi");
  await expect(lastRow(page).getByTestId("mark")).toHaveCount(0);
  await page.evaluate(() => window.n62.session.submit("xy==2"));
  await expect(lastResult(page)).toHaveAttribute("data-text", "((x*y)==2)");
  await page.evaluate(() => window.n62.session.submit("\\ans"));
  await expect(lastResult(page)).toHaveAttribute("data-text", "((x*y)==2)");
});

// MathLive writes \operatorname{AND} on an empty line and \operatorname{\mathrm{AND}} after a term; the parser reads both
test("Shift + 6 by tap: every cell, between 2 and 3", async ({ page }) => {
  const cells: [string, string][] = [
    ["lt", "2<3"], ["le", "2\\le3"], ["gt", "2>3"], ["ge", "2\\ge3"], ["eqeq", "2==3"], ["ne", "2\\ne3"],
    ["and", "2\\operatorname{\\mathrm{AND}}3"], ["or", "2\\operatorname{\\mathrm{OR}}3"], ["xor", "2\\operatorname{\\mathrm{XOR}}3"],
    ["not", "2\\operatorname{\\mathrm{NOT}}\\left(3\\right)"], ["eq", "2\\operatorname{\\mathrm{EQ}}\\left(3,\\placeholder{}\\right)"],
  ];
  for (const [id, latex] of cells) {
    await tap(page, ["esc", "d2"]);
    await tapCell(page, "d6", id);
    await tap(page, ["d3"]);
    expect(await entryValue(page), id).toBe(latex);
  }
});

test("Shift + 9: the 8 × 3 grid (and the % of R110) has no key labels (digits in the corners, R972); a digit past 8 and letters do nothing; arrows, Enter; the last pick; Esc closes", async ({ page }) => {
  await tap(page, ["shift", "d9"]);
  await expect(sheet(page).locator('[role="menuitem"]')).toHaveCount(25);
  await expect(page.getByTestId("sheet-title")).toHaveText("Symbols and Greek");
  await expect(sheet(page).getByTestId("cell-key")).toHaveCount(0);
  await expect(active(page)).toHaveAttribute("data-id", "fact");
  await sheetKey(page, ["d9", "d0", "sin"]); // past the row's 8 cells and a letter: nothing goes through, nothing is picked
  await expect(active(page)).toHaveAttribute("data-id", "fact");
  expect(await entryValue(page)).toBe("");
  await sheetKey(page, ["down", "right"]);
  await expect(active(page)).toHaveAttribute("data-id", "beta");
  await expect(page.getByTestId("sheet-hint")).toHaveText("Beta");
  await sheetKey(page, ["enter"]);
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("\\beta");
  await tap(page, ["shift", "d9"]);
  await expect(active(page)).toHaveAttribute("data-id", "beta");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["shift", "d9", "esc"]);
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("\\beta");
});

test("Shift + 9 by tap: every cell inserts its symbol, in math mode (a digit typed after it stays maths)", async ({ page }) => {
  const cells: [string, string][] = [
    ["fact", "!"], ["arrow", "\\rightarrow"], ["inf", "\\infty"], ["deg", "\\degree"], ["minute", "\\prime"],
    ["second", "\\doubleprime"], ["amp", "\\&"], ["aring", "\\AA"], ["alpha", "\\alpha"], ["beta", "\\beta"],
    ["gamma", "\\gamma"], ["Delta", "\\Delta"], ["delta", "\\delta"], ["epsilon", "\\varepsilon"], ["theta", "\\theta"],
    ["lambda", "\\lambda"], ["mu", "\\mu"], ["rho", "\\rho"], ["Sigma", "\\Sigma"], ["sigma", "\\sigma"], ["tau", "\\tau"],
    ["phi", "\\varphi"], ["chi", "\\chi"], ["Omega", "\\Omega"], ["percent", "\\%"],
  ];
  for (const [id, latex] of cells) {
    await tap(page, ["esc"]);
    await tapCell(page, "d9", id);
    await tap(page, ["d3"]);
    expect(await entryValue(page), id).toBe(`${latex}3`);
  }
});

// R110: % is a fourth row of ours, under the first column; the grid's usual rule reaches it (▼ off the end of a column wraps
// to its top, ▲ off the top goes to its last cell, ◀ ▶ go in reading order)
test("Shift + 9: ▼ down the first column reaches %, ▲ comes back; the column wraps; ◀ ▶ reach it in reading order", async ({ page }) => {
  await tap(page, ["shift", "d9"]);
  await sheetKey(page, ["down", "down"]);
  await expect(active(page)).toHaveAttribute("data-id", "mu");
  await sheetKey(page, ["down"]);
  await expect(active(page)).toHaveAttribute("data-id", "percent");
  await expect(page.getByTestId("sheet-hint")).toHaveText("Percent %");
  await sheetKey(page, ["up"]);
  await expect(active(page)).toHaveAttribute("data-id", "mu");
  await sheetKey(page, ["up", "up"]);
  await expect(active(page)).toHaveAttribute("data-id", "fact");
  await sheetKey(page, ["up"]);
  await expect(active(page)).toHaveAttribute("data-id", "percent"); // the top of the column wraps to its last cell
  await sheetKey(page, ["down"]);
  await expect(active(page)).toHaveAttribute("data-id", "fact");
  await sheetKey(page, ["left"]);
  await expect(active(page)).toHaveAttribute("data-id", "percent"); // ◀ from the first cell wraps to the last
  await sheetKey(page, ["left"]);
  await expect(active(page)).toHaveAttribute("data-id", "Omega");
  await sheetKey(page, ["right"]);
  await expect(active(page)).toHaveAttribute("data-id", "percent");
});

// R110: Shift + 6 (11 cells in 4 columns) keeps the rule it has had since R18
test("Shift + 6: ▼ from `or` wraps to `ge` at the top of its column", async ({ page }) => {
  await tap(page, ["shift", "d6"]);
  await sheetKey(page, ["down", "right", "right", "right"]);
  await expect(active(page)).toHaveAttribute("data-id", "or");
  await sheetKey(page, ["down"]);
  await expect(active(page)).toHaveAttribute("data-id", "ge");
  await sheetKey(page, ["up"]);
  await expect(active(page)).toHaveAttribute("data-id", "or");
});

test("Shift + 9 %: 5% is 0.05; 250 ± 0.4 % in the unit view with a kPa slot is σ = 1 kPa (R104)", async ({ page }) => {
  await tap(page, ["d5"]);
  await tapCell(page, "d9", "percent");
  expect(await entryValue(page)).toBe("5\\%");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.05"); // Home shows the decimal (the parser reads 1/20)
  await tap(page, ["d2", "d5", "d0", "shift", "comma", "d0", "dot", "d4", "shift", "d9"]);
  await sheetKey(page, ["enter"]); // Shift + 9 opens on the last pick, %
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("250\\pm0.4\\%");
  await flick(page, "tmpl", "up");
  await page.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
  await tap(page, ["d4", "add"]); // k, Pa
  await flick(page, "enter", "up");
  const result = page.getByTestId("unit-result");
  await expect(result).toHaveAttribute("data-unit", "kPa"); // the k tap taken: 250 kPa, not 250000 Pa
  await expect(result).toHaveText(/^≈?250(\.0)?\s*±\s*1(\.0)?(?![\d.])/); // the view shows "≈250.0 ± 1.0": σ is 1, not 10 or 1.05
});

test("Shift + 9 values: 5! = 120; ∞; 30° is 30 in DEG; sin(30°) = 0.5 in RAD; 30°15′36″ = 30.26 in DEG", async ({ page }) => {
  await tap(page, ["d5"]);
  await tapCell(page, "d9", "fact");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "120");
  await tapCell(page, "d9", "inf");
  await tap(page, ["enter"]);
  await expect(lastRow(page)).toContainText("+∞");
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await tap(page, ["d3", "d0"]);
  await tapCell(page, "d9", "deg");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "30");
  await tap(page, ["d3", "d0"]);
  await tapCell(page, "d9", "deg");
  await tap(page, ["d1", "d5"]);
  await tapCell(page, "d9", "minute");
  await tap(page, ["d3", "d6"]);
  await tapCell(page, "d9", "second");
  expect(await entryValue(page)).toBe("30\\degree15\\prime36\\doubleprime");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "30.26");
  await page.evaluate(() => window.n62.session.setAngle("rad"));
  await tap(page, ["sin", "d3", "d0"]);
  await tapCell(page, "d9", "deg");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.5");
});

test("Greek letters are variables, β too (Giac's Beta name is kept free): 3 ▶ β, β × 2 = 6; μ and Ω are names, not units", async ({ page }) => {
  await tap(page, ["d3", "shift", "emark"]);
  await storeCell(page, "beta");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "3");
  await tapCell(page, "d9", "beta");
  await tap(page, ["mul", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "6");
  await tap(page, ["d4", "shift", "emark"]);
  await storeCell(page, "mu");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(3); // Enter is ignored while a row runs
  await tap(page, ["d5", "shift", "emark"]);
  await storeCell(page, "Omega");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(4);
  await tapCell(page, "d9", "mu");
  await tap(page, ["mul"]);
  await tapCell(page, "d9", "Omega");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "20");
});

test("CAS draws the stand-in names as their letters: 2γ² is 2\\gamma^{2}, not gamma_", async ({ page }) => {
  await tap(page, ["@cas"]); // Home → CAS
  await tap(page, ["d2"]);
  await tapCell(page, "d9", "gamma");
  await tap(page, ["sq", "enter"]);
  await expect(lastResult(page).locator("[data-latex]")).toHaveAttribute("data-latex", "2\\gamma^{2}");
});

test("& and Å are refused with a message, never read as something else", async ({ page }) => {
  await tap(page, ["d1"]);
  await tapCell(page, "d9", "amp");
  await tap(page, ["d2", "enter"]);
  await expect(lastRow(page).getByRole("alert")).toContainText("& has no meaning here yet");
  await tap(page, ["esc", "d5"]); // (R899: the refused line stays; Esc clears it)
  await tapCell(page, "d9", "aring");
  // R791: the line draws Å, never the raw \AA in MathLive's red error style; its value stays \AA for the parser
  await expect(page.locator("math-field").first().locator(".ML__error")).toHaveCount(0);
  await expect(page.locator("math-field").first().locator(".ML__content")).toContainText("5\u00C5");
  expect(await entryValue(page)).toBe("5\\AA");
  await tap(page, ["enter"]);
  await expect(lastRow(page).getByRole("alert")).toContainText("Å is a unit");
});

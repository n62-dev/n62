// SPDX-License-Identifier: GPL-3.0-or-later
// R369: a Plot readout taken To Home leaves one Home history row (fh-8), R368's `readout` case (apps/appRow.ts): the function,
// the readout, its x and the mark; To Home again from the Plot reopened replaces it; CSV and the work report carry it; the counts
// hold screen:plot-tohome and screen:plot-row (the removal test). Expected values: the root of x²−2 near 1 is √2 = 1.41421356237
// (derived; 12 digits of 1.41421356237309504880), its mark ≈ (irrational, never exact); the slope at 1 of x²−2 is 2·1 = 2, exact from the derivative (=).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, savePicker, savedText, tap, tapCounts } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await savePicker(page, "fake");
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const menuRow = (page: Page, id: string) => page.getByTestId("menu").locator(`[role^="menuitem"][data-id="${id}"]`);
const lineChips = (page: Page): Promise<number> => page.evaluate(() => Object.keys(window.n62.entry.chips).length);
const rows = (page: Page) => page.locator('[data-count="plot-row"]');
const counts = async (page: Page): Promise<Record<string, number>> => {
  await tapCounts(page); // the counter's chunk is in (R990)
  return page.evaluate(async () => {
    const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
    return (JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> }).keys;
  });
};
/** F1 = x²−2 in Plot with the trace at x = 1. */
async function plotted(page: Page): Promise<void> {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["x", "pow", "d2", "right", "sub", "d2", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, Array<string>(10).fill("right")); // x = 1
  await expect(page.getByTestId("trace-x")).toHaveText("1");
}
async function toHome(page: Page): Promise<void> {
  await tap(page, ["@menu"]);
  await expect(menuRow(page, "tohome")).toHaveAttribute("data-count", "plot-tohome");
  await menuRow(page, "tohome").click();
  await expect(page.locator('[data-app="function"]')).toHaveCount(0);
}
const backToPlot = async (page: Page): Promise<void> => {
  await tap(page, ["@plot"]);
  await expect(page.locator('[data-app="function"]')).toBeVisible();
};

test("Plot ☰ Root, To Home: one Home row x ≈ 1.41421356237; again replaces it; a tap puts the chip; CSV and the report carry it (R369)", async ({ page }) => {
  await plotted(page);
  await tap(page, ["@menu", "d1"]); // Root
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await toHome(page);
  await expect.poll(() => lineChips(page)).toBe(1);
  expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{1\.41421356237\}$/); // the line as before
  const row = rows(page);
  await expect(row).toHaveCount(1);
  await expect(row.locator(".in .math")).toContainText("Root"); // drawn
  await expect(row.locator(".in .math .impprod")).toHaveCount(0); // R1065: the slot's name, not F·1
  await expect(row.locator(".in .math")).toHaveAttribute("data-latex", "\\operatorname{F1}(x)=x^2-2\\quad\\text{Root}");
  await expect(row.locator(".result")).toHaveAttribute("data-text", "x ≈ 1.41421356237");
  await expect(row.locator(".result .math")).toHaveAttribute("data-latex", "x\\approx 1.41421356237");
  await expect.poll(async () => (await counts(page))["screen:plot-tohome"]).toBe(1);

  // a second To Home from the same Plot visit (Plot reopened; the readout is still there) replaces the row
  await backToPlot(page);
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await toHome(page);
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(async () => (await counts(page))["screen:plot-tohome"]).toBe(2);
  expect((await counts(page))["event:plot-row"]).toBe(2);

  // a tap puts the answer's chip on the line as To Home does
  await tap(page, ["esc"]); // empty the line
  await expect.poll(() => lineChips(page)).toBe(0);
  expect((await counts(page))["screen:plot-row"] ?? 0).toBe(0);
  await rows(page).locator(".result").tap();
  await expect.poll(() => lineChips(page)).toBe(1);
  expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{1\.41421356237\}$/);
  expect((await counts(page))["screen:plot-row"]).toBe(1);

  await tap(page, ["esc", "@menu", "d4", "d2"]); // Export › CSV
  await expect(page.getByTestId("notice")).toContainText("saved");
  expect((await savedText(page))?.text).toContain('"F1(x) = x^2-2 | Root, x = 1.41421356237 ⇒ x",1.41421356237,≈,,');
  await tap(page, ["@menu", "d4", "d1"]); // Export › Work report
  await expect(page.getByTestId("notice")).toHaveText("Work report saved");
  const report = (await savedText(page))?.text ?? "";
  expect(report).toContain("- Input: `F1(x) = x^2-2 | Root, x = 1.41421356237`");
  expect(report).toContain("- Value: `x ≈ 1.41421356237`");
});

test("Plot ☰ Slope and Signed area, To Home: the row names the readout, its x and its value (R369)", async ({ page }) => {
  await plotted(page);
  await tap(page, ["@menu", "d4"]); // Slope at x = 1
  await expect(page.getByTestId("readout-Slope")).toHaveText("2");
  await toHome(page);
  await expect(rows(page).locator(".in .math")).toHaveAttribute("data-latex", "\\operatorname{F1}(x)=x^2-2\\quad\\text{Slope}");
  await expect(rows(page).locator(".result")).toHaveAttribute("data-text", "F1′(1) = 2");
  await expect(rows(page).locator(".result .math")).toHaveAttribute("data-latex", "\\operatorname{F1}^{\\prime}(1)=2");
  await expect(rows(page).locator(".impprod")).toHaveCount(0);

  // Signed area from 0 to 1 of x²−2 = 1/3 − 2 = −5/3 (derived)
  await backToPlot(page);
  await tap(page, Array<string>(10).fill("left")); // x = 0
  await expect(page.getByTestId("trace-x")).toHaveText("0");
  await tap(page, ["@menu", "d5"]); // Signed area
  await tap(page, Array<string>(10).fill("right"));
  await tap(page, ["enter"]);
  await expect(page.getByTestId("readout-Signed area")).toHaveText("\u22121.66666666667");
  await toHome(page);
  await expect(rows(page)).toHaveCount(1); // the same Plot visit
  await expect(rows(page).locator(".in .math")).toHaveAttribute("data-latex", "\\operatorname{F1}(x)=x^2-2\\quad\\text{Signed area 0 … 1}");
  await expect(rows(page).locator(".result")).toHaveAttribute("data-text", "Signed area ≈ -1.66666666667");
});

test("a Plot visit ends when the app is left by a key: the next To Home adds a row (R369)", async ({ page }) => {
  await plotted(page);
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await toHome(page);
  await expect(rows(page)).toHaveCount(1);
  await backToPlot(page);
  await tap(page, ["@home"]);
  await backToPlot(page);
  await toHome(page);
  await expect(rows(page)).toHaveCount(2);
});

// R369f1: the visit goes on only while the row is Home's last: after Home rows were entered, a new readout adds a row
test("a readout row is replaced only while it is Home's last row; after Home rows, a new row (R369f1)", async ({ page }) => {
  await plotted(page);
  await tap(page, ["@menu", "d4"]); // Slope at x = 1: 2
  await expect(page.getByTestId("readout-Slope")).toHaveText("2");
  await toHome(page);
  await tap(page, ["enter"]); // Home: 2
  await tap(page, ["mul", "d3", "enter"]); // 2 × 3
  await backToPlot(page);
  await tap(page, Array<string>(10).fill("left")); // x = 0
  await expect(page.getByTestId("trace-x")).toHaveText("0");
  await tap(page, ["@menu", "d5"]); // Signed area 0 … 1 = −5/3
  await tap(page, Array<string>(10).fill("right"));
  await tap(page, ["enter"]);
  await expect(page.getByTestId("readout-Signed area")).toHaveText("\u22121.66666666667");
  await toHome(page);
  await expect(rows(page)).toHaveCount(2); // the Slope row stays, the area has its own
  await expect(rows(page).first().locator(".result")).toHaveAttribute("data-text", "F1′(1) = 2");
  await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", "Signed area ≈ -1.66666666667");
});

// the row's check takes a name of 64 characters: the range in it keeps at most 12 digits of each end
test("Signed area between two irrational roots at 30 digits still leaves its row (R369)", async ({ page }) => {
  await page.evaluate(() => (window.n62.session.settings.digits = 30));
  await plotted(page);
  await tap(page, ["@menu", "d1"]); // Root near 1: √2
  await expect(page.getByTestId("readout-x")).toContainText("1.414213562373095");
  await tap(page, ["@menu", "d5"]); // Signed area from √2
  await tap(page, Array<string>(25).fill("left"));
  await tap(page, ["@menu", "d1"]); // Root: −√2
  await expect(page.getByTestId("readout-x")).toContainText("\u22121.414213562373095");
  await tap(page, ["enter"]);
  await expect(page.getByTestId("readout-Signed area")).toBeVisible();
  await toHome(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator(".in .math")).toHaveAttribute("data-latex", "\\operatorname{F1}(x)=x^2-2\\quad\\text{Signed area 1.41421356237 … -1.41421356237}");
});

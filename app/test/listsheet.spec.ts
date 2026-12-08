// SPDX-License-Identifier: GPL-3.0-or-later
// R330 (docs/04 5.1): Shift + 7 opens the list sheet: Find's list functions as rows 1 to 7 (Summary statistics, Linear
// regression, Mean, Median, the sample and population deviations, the standard error), then the stored lists, the one
// stored last first; a function goes in by Find's route (the cursor inside), a list as its name. The real engine (a stored
// list's kind is the engine's answer); the full generated index (`npm run index`). Controls: 7's tap, Alpha + 7, Shift + 4.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, sheet, sheetKey, tap } from "./helpers.ts";

const TITLES = ["Summary statistics", "Linear regression", "Mean", "Median", "Standard deviation \\(sample, s\\)", "Standard deviation \\(population, σ\\)", "Standard error of the mean"];
const done = (page: Page) => page.locator('[data-status="done"]');

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Shift + 7, then wait until the sheet has drawn `rowId` (a key sent before its rows are drawn is not the sheet's). */
async function listKey(page: Page, rowId: string, key: string): Promise<void> {
  await tap(page, ["shift", "d7"]);
  await expect(sheet(page).locator(`[data-id="${rowId}"]`)).toBeVisible();
  await sheetKey(page, [key]);
}

test("{1,2,3} stored as L: Shift + 7 lists the seven functions as rows 1 to 7, then L as row 8", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.set("\\left\\{1,2,3\\right\\}\\blacktriangleright L"));
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1, { timeout: 30_000 });
  await tap(page, ["shift", "d7"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("List");
  const rows = sheet(page).getByRole("menuitem");
  await expect(rows).toHaveCount(8);
  for (const [i, title] of TITLES.entries()) await expect(rows.nth(i)).toHaveAttribute("aria-label", new RegExp(`^${i + 1} ${title}`));
  await expect(rows.nth(7)).toHaveAttribute("data-id", "list:L");
  await expect(rows.nth(7)).toHaveAttribute("aria-label", /^8 L/);
  // picking L inserts L
  await rows.nth(7).tap();
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("L");
});

test("2 picks Linear regression: linreg( with the cursor inside; then 8 puts the stored list in it", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.set("\\left\\{1,2,3\\right\\}\\blacktriangleright L"));
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1, { timeout: 30_000 });
  await listKey(page, "fn:linreg", "d2");
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toMatch(/^\\operatorname\{(\\mathrm\{)?linreg\}?\}\\left\(\\placeholder\{\}\\right\)$|^\\operatorname\{(\\mathrm\{)?linreg\}?\}\\left\(\\right\)$/);
  await listKey(page, "list:L", "d8");
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toMatch(/^\\operatorname\{(\\mathrm\{)?linreg\}?\}\\left\(L\\right\)$/);
});

test("3 then the stored list then Enter: the mean of L", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.set("\\left\\{1,2,3\\right\\}\\blacktriangleright L"));
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1, { timeout: 30_000 });
  await listKey(page, "fn:mean", "d3");
  await listKey(page, "list:L", "d8");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(2, { timeout: 30_000 });
  await expect(lastResult(page)).toHaveAttribute("data-text", "2");
});

test("the legend List, live in the Shift layer; controls: 7's tap types 7, Alpha + 7 types Q, Shift + 4 is still the matrix sheet", async ({ page }) => {
  const seven = page.locator('[data-key="d7"]');
  expect(await seven.evaluate((k) => k.querySelector(".shiftlegend")?.textContent?.trim() ?? "")).toBe("List");
  await tap(page, ["shift"]);
  await expect(seven).not.toHaveAttribute("data-dead", "true");
  await tap(page, ["shift"]); // (Shift's second tap locks it, R726; the third ends it)
  await tap(page, ["shift"]);
  await tap(page, ["d7"]);
  expect(await entryValue(page)).toBe("7");
  await tap(page, ["alpha", "d7"]);
  expect(await entryValue(page)).toBe("7Q");
  await tap(page, ["shift", "d4"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Matrix");
});

test("the desktop key Alt + Shift + 7 opens the list sheet (R131's chord for Shift + 7)", async ({ page }) => {
  await page.keyboard.press("Alt+Shift+Digit7");
  await expect(page.getByTestId("sheet-title")).toHaveText("List");
  await expect(sheet(page).locator('[data-id="fn:stats1"]')).toBeVisible();
});

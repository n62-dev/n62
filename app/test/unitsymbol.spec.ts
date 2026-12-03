// SPDX-License-Identifier: GPL-3.0-or-later
// R583 (F363, found by T4 2026-11-16): a unit is drawn as its symbol, never as qalc's id. 1, the units key, the ton key (U3),
// Enter: the slot, the result and the history row read "ton", not s_ton; Shift + U3 is "l ton"; the pad's gallon legend is
// gal with US lowered. Values stay right (907.18474 kg): the display changed, not the number.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const unitsKey = async (page: Page): Promise<void> => {
  await flick(page, "tmpl", "up");
  await up(page);
};
const prompt = (page: Page, id: string): Promise<string | undefined> => page.evaluate((id) => window.n62.unitView?.field.getPromptValue(id), id);
const lastRow = (page: Page) => page.locator("article.item").last();

test("a ton is drawn as ton in the slot, the result and the history row, never as s_ton", async ({ page }) => {
  await open(page, "");
  await tap(page, ["d1"]);
  await unitsKey(page);
  await tap(page, ["u3"]);
  expect(await prompt(page, "u1")).not.toMatch(/s\\?_ton/);
  expect(await prompt(page, "u1")).toContain("\\mathrm{ton}");
  await tap(page, ["enter"]); // the last slot (no end slot): evaluates
  await expect(page.getByTestId("unit-unit")).toHaveText("ton");
  await expect(page.getByTestId("unit-result")).not.toContainText("s_ton");
  const row = lastRow(page);
  await expect(row.locator(".out .math")).toHaveAttribute("data-latex", /\\text\{ton\}/);
  for (const l of await row.locator(".math").evaluateAll((els) => els.map((e) => e.getAttribute("data-latex") ?? ""))) expect(l).not.toMatch(/s\\?_ton/);
});

test("the end slot's check: 1 ton → kg reads ton in the slot and in the row's input, and is 907.18474 kg", async ({ page }) => {
  await open(page, "");
  await tap(page, ["d1"]);
  await unitsKey(page);
  await tap(page, ["u3"]);
  await page.getByTestId("unit-check").tap();
  await tap(page, ["d4", "d6"]); // k, g
  await tap(page, ["enter"]);
  await expect(page.getByTestId("unit-result")).toHaveAttribute("data-text", /^907\.18474/);
  expect(await prompt(page, "u1")).toContain("\\mathrm{ton}");
  expect(await entryValue(page)).not.toMatch(/s\\?_ton/);
  for (const l of await lastRow(page).locator(".math").evaluateAll((els) => els.map((e) => e.getAttribute("data-latex") ?? ""))) expect(l).not.toMatch(/s\\?_ton/);
  await expect(lastRow(page)).toContainText("ton");
});

test("Shift + U3 is l ton, and the pad's gallon legend is gal with US as a subscript", async ({ page }) => {
  await open(page, "");
  await tap(page, ["d1"]);
  await unitsKey(page);
  await flick(page, "u3", "up");
  expect(await prompt(page, "u1")).not.toMatch(/l\\?_ton/);
  expect(await prompt(page, "u1")).toContain("l\\ ton");
  const gal = page.locator('.pad .shiftlegend:has(sub)').filter({ hasText: "galUS" });
  await expect(gal).toHaveCount(1);
  await expect(gal.locator("sub")).toHaveText("US");
  await expect(page.locator(".pad .shiftlegend", { hasText: "gal_US" })).toHaveCount(0);
});

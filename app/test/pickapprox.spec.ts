// SPDX-License-Identifier: GPL-3.0-or-later
// R1074 (F608; owner, 2026-12-24): with a history row picked, Shift + Enter (≈) approximates that row, not Ans: the row goes on the
// line as Enter puts it (a lit input too), then ≈. Shift + Esc (Clear) drops the pick first; a second one clears the history.
// 1/3 to the 12 digits the engine shows. Key sequences on the real engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

const rows = (page: Page) => page.locator("article.item[data-status]");
const picked = (page: Page) => page.locator('article.item[data-selected="true"]');

/** 1/3, then 2: two done rows, the line empty. */
async function twoRows(page: Page): Promise<void> {
  await tap(page, ["d1", "div", "d3", "right", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["d2", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
}

const approxed = async (page: Page): Promise<void> => {
  await expect(page.locator('[data-status="done"]')).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.333333333333");
  await expect(picked(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
};

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await twoRows(page);
});

test("▲ ▲, Shift + Enter approximates the picked 1/3, not Ans", async ({ page }) => {
  await tap(page, ["up", "up", "shift", "enter"]);
  await approxed(page);
});

for (const part of [".in", ".result"]) {
  test(`a tap on the first row's ${part} lights it, Shift + Enter approximates it`, async ({ page }) => {
    await rows(page).first().locator(part).tap();
    await expect(picked(page)).toHaveCount(1);
    await tap(page, ["shift", "enter"]);
    await approxed(page);
  });
}

test("text on the line: the picked row goes in as Enter puts it, then ≈", async ({ page }) => {
  await tap(page, ["d5", "add"]);
  await rows(page).first().locator(".result").tap();
  await tap(page, ["shift", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5.33333333333");
});

test("Shift + Esc drops the pick and keeps the history; a second one clears it", async ({ page }) => {
  await tap(page, ["up", "up"]);
  await expect(picked(page)).toHaveCount(1);
  await tap(page, ["shift", "esc"]);
  await expect(picked(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await tap(page, ["shift", "esc"]);
  await expect(rows(page)).toHaveCount(0);
});

// controls: they pass before and after the change
test("control: with no pick Shift + Enter is approx(Ans)", async ({ page }) => {
  await tap(page, ["shift", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2");
});

test("control: Esc drops the pick, the rows stay", async ({ page }) => {
  await tap(page, ["up", "up", "esc"]);
  await expect(picked(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
});

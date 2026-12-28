// SPDX-License-Identifier: GPL-3.0-or-later
// F619: a list's and a vector's elements in E notation are drawn ×10ⁿ, as a single number and a matrix element are; the
// row's text stays as it was. Expected values are `derived`: 1ᴇ−20 = 1×10⁻²⁰; stats1 of {1ᴇ−20, 2} has n = 2 and min
// 1ᴇ−20. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

async function enter(page: Page, latex: string, rows: number): Promise<void> {
  await page.evaluate((l) => window.n62.entry.set(l), latex);
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(rows, { timeout: 30_000 });
}

const drawn = (page: Page) => lastResult(page).locator(".math");

test("{1ᴇ−20,2} draws 1×10⁻²⁰ in the list; its text stays", async ({ page }) => {
  await enter(page, "\\left\\{1\\emark-20,2\\right\\}", 1);
  await expect(drawn(page)).toHaveAttribute("data-latex", "\\{1\\times10^{-20},2\\}");
  await expect(lastResult(page)).toHaveAttribute("data-text", "{1E-20,2}");
});

test("a vector alike", async ({ page }) => {
  await page.evaluate(() => window.n62.session.submit("[1/10^20,2]", "[1/10^20,2]"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(drawn(page)).toHaveAttribute("data-latex", "[1\\times10^{-20},2]");
});

test("stats1 of {1ᴇ−20,2}: its min is drawn 1×10⁻²⁰", async ({ page }) => {
  await enter(page, "\\operatorname{stats1}\\left(\\left\\{1\\emark-20,2\\right\\}\\right)", 1);
  await expect(drawn(page)).toHaveAttribute("data-latex", "\\{2,1,1.41421356237,1,1\\times10^{-20},2\\}");
});

test("the decimal comma: {1,5ᴇ−7;2} draws 1,5×10⁻⁷", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  await enter(page, "\\left\\{1{,}5\\emark-7;2\\right\\}", 1);
  await expect(drawn(page)).toHaveAttribute("data-latex", "\\{1{,}5\\times10^{-7};2\\}");
});

test("controls: a single number and a matrix as before", async ({ page }) => {
  await enter(page, "1\\emark-20", 1);
  await expect(drawn(page)).toHaveAttribute("data-latex", "1\\times10^{-20}");
  await page.evaluate(() => window.n62.session.submit("[[1/10^20],[2]]", "[[1/10^20],[2]]"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(2, { timeout: 30_000 });
  await expect(drawn(page)).toHaveAttribute("data-latex", "\\begin{pmatrix}1\\times10^{-20}\\\\2\\end{pmatrix}");
});

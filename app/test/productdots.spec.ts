// SPDX-License-Identifier: GPL-3.0-or-later
// R354 (K7): with F = 10 stored, F1(2.5) is F·1·2.5 = 25 to the parser; its history row drew "F1(2.5)", a call of F1 to the
// eye. The row draws the product's dot (input/products.ts, render/Math.svelte `products`); the stored LaTeX is as typed.
// Real engine.
import { expect, test } from "@playwright/test";
import { open } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

test("F = 10, then F1(2.5): the row shows F·1(2.5), its LaTeX unchanged", async ({ page }) => {
  const typed = "F1\\left(2.5\\right)";
  await page.evaluate(() => window.n62.session.submit("10\\blacktriangleright F"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.evaluate((l) => window.n62.session.submit(l), typed);
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  const row = page.locator(".history .item").last();
  const math = row.locator(".in .math");
  await expect(math.locator(".impprod")).toHaveCount(1);
  expect((await math.locator(".ML__latex").textContent())?.replace(/[\s​]/g, "")).toBe("F⋅1(2.5)");
  await expect(math).toHaveAttribute("data-latex", typed);
  expect(await page.evaluate(() => window.n62.session.items.at(-1)?.latex)).toBe(typed);
});

test("not dotted, by the rule: F(2.5) with F stored, a name before a bracket, and 2F", async ({ page }) => {
  await page.evaluate(() => window.n62.session.submit("10\\blacktriangleright F"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.evaluate(() => window.n62.session.submit("F\\left(2.5\\right)+2F"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  await expect(page.locator(".history .item").last().locator(".in .math .ML__latex")).toBeVisible();
  await expect(page.locator(".history .item .in .impprod")).toHaveCount(0);
});

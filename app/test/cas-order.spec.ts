// SPDX-License-Identifier: GPL-3.0-or-later
// R580 (F359): a Taylor series in the CAS view ends in the term O(x⁷), not Giac's name order_size. Expected: Giac's
// series remainder x^n·order_size(x) is O(xⁿ) (derived); the row on the line keeps Giac's text, which Giac reads back.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, openCopyAs, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const rows = (page: Page) => page.locator('[data-status="done"]');
const SERIES = "\\operatorname{series}\\left(\\frac{\\sin\\left(x\\right)}{x},x,0,6\\right)";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.session.setView("cas"));
  await page.evaluate((l) => window.n62.session.submit(l), SERIES);
  await expect(rows(page)).toHaveCount(1);
});

test("CAS series(sin(x)/x,x,0,6) is drawn with O(x⁷), no order_size", async ({ page }) => {
  const math = rows(page).first().locator(".result");
  await expect(math).toContainText("O");
  await expect(math).not.toContainText(/order/i);
});

test("Copy as shown gives … + O(x^7)", async ({ page }) => {
  await rows(page).first().locator(".result").tap(); // a first tap picks the row
  await openCopyAs(page);
  await page.getByRole("menuitem", { name: /^\d As shown$/ }).click();
  const text = await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).not.toBe("").then(() => page.evaluate(() => navigator.clipboard.readText()));
  expect(text).toMatch(/-1\/5040\*x\^6 ?\+ ?O\(x\^7\)$/);
  expect(text).not.toMatch(/order/);
});

test("a second tap puts the row on the line as a chip (it still evaluates)", async ({ page }) => {
  const r = rows(page).first().locator(".result");
  await r.tap();
  await r.tap();
  await expect.poll(() => entryValue(page)).toContain("\\res{"); // the tapped result is a chip: it carries the row's own (Giac) value, not the drawn O
  await tap(page, ["enter"]);
  await expect(rows(page)).toHaveCount(2);
  // the second row is the same series (its text is Giac's, as the first row's)
  await expect(rows(page).nth(1).locator(".result")).toHaveAttribute("data-text", /x\^7\*order_size\(x\)$/);
});

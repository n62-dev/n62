// SPDX-License-Identifier: GPL-3.0-or-later
// R981 (F525, sandra's S96 hunt): Home 2³ with m in the unit view's slot and 2 with the slot's own m³ both drew 2 m³ in
// history (= 8 m³ and = 2 m³). The power on a number now draws on the number and its slot, (2 m)³; the values stay
// (R28: (2 m)³ = 8 m³). On the engine: the two routes, two different drawn rows.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const result = (page: Page) => page.getByTestId("unit-result");

/** Home keys `line`, the units key, m in the first slot, `pad` keys in the view, Enter, then Esc back to Home. */
async function route(page: Page, line: string[], pad: string[]): Promise<void> {
  await page.evaluate(() => window.n62.entry.clear()); // (Esc puts the view's line back on Home)
  await tap(page, line);
  expect(await entryValue(page)).toBe(line.length > 1 ? "2^3" : "2");
  await flick(page, "tmpl", "up"); // the units key
  await up(page);
  await tap(page, ["d9", ...pad, "enter"]); // m, then the pad's x³ when given
  await expect(result(page)).toBeVisible();
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
}

test("2³ with m in the slot draws (2 m)³ = 8 m³; 2 with the slot's own m³ draws 2 m³ = 2 m³ (R981)", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await route(page, ["d2", "pow", "d3"], []);
  await route(page, ["d2"], ["pow"]);
  const rows = page.locator("article.item");
  await expect(rows).toHaveCount(2);
  const drawn = async (i: number): Promise<string | null> => rows.nth(i).locator(".in .math").getAttribute("data-latex");
  const [a, b] = [await drawn(0), await drawn(1)];
  expect(a).toMatch(/^\\left\(2\\,\\mathrm\{m\}\\right\)\^3$/);
  expect(b).toMatch(/^2\\,\\mathrm\{m\}\^\{?3\}?$/);
  expect(a).not.toBe(b);
  await expect(rows.nth(0).locator(".result")).toHaveAttribute("data-text", "8 m³");
  await expect(rows.nth(1).locator(".result")).toHaveAttribute("data-text", "2 m³");
});

// R981f1 (F525, family 1): a result chip's power drew on its slot as well, 42 m² for the value (42 m)² = 1764 m², the same
// row as the chip with the slot's own m² (= 42 m²). The chip and its slot now go in brackets before a power. Derived: 42² = 1764.
/** 42 Enter in Home, ▲ Enter (its result chip on the line), `line` keys, the units key, m in the chip's slot, `pad` keys, Enter, Esc. */
async function chipRoute(page: Page, line: string[], pad: string[]): Promise<void> {
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["d4", "d2", "enter"]);
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["up", "enter"]); // the last row: 42's
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{\d+\}\{42\}$/);
  await tap(page, line);
  await flick(page, "tmpl", "up"); // the units key
  await up(page);
  await tap(page, ["d9", ...pad, "enter"]); // m, then the pad's x² when given
  await expect(result(page)).toBeVisible();
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
}

test("a result chip squared with m in its slot draws (42 m)² = 1764 m²; with the slot's own m² it draws 42 m² = 42 m² (R981f1)", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await chipRoute(page, ["sq"], []);
  await chipRoute(page, [], ["sq"]);
  const rows = page.locator("article.item");
  await expect(rows).toHaveCount(4); // 42, the chip's power, 42, the slot's power
  const drawn = async (i: number): Promise<string | null> => rows.nth(i).locator(".in .math").getAttribute("data-latex");
  const [a, b] = [await drawn(1), await drawn(3)];
  expect(a).toMatch(/^\\left\(\\res\{\d+\}\{42\}\\,\\mathrm\{m\}\\right\)\^\{?2\}?$/);
  expect(b).toMatch(/^\\res\{\d+\}\{42\}\\,\\mathrm\{m\}\^\{?2\}?$/);
  expect(a).not.toBe(b);
  await expect(rows.nth(1).locator(".result")).toHaveAttribute("data-text", "1764 m²");
  await expect(rows.nth(3).locator(".result")).toHaveAttribute("data-text", "42 m²");
});

// R981f2 (family 1): R346 multiplies every appearance of x by its slot, so x³ with m in x's slot is (x m)³, and the power
// draws on x and its slot, not as the slot's own m³.
test("x³ with m in x's slot draws (x m)³ (R981f2)", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["x", "pow", "d3"]);
  await flick(page, "tmpl", "up"); // the units key
  await up(page);
  await tap(page, ["d9", "enter"]); // m
  await expect(result(page)).toBeVisible();
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  const rows = page.locator("article.item");
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0).locator(".in .math")).toHaveAttribute("data-latex", /^\\left\(x\\,\\mathrm\{m\}\\right\)\^\{?3\}?$/);
});

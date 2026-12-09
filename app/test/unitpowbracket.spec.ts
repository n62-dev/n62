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

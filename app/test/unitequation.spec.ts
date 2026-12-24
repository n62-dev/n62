// SPDX-License-Identifier: GPL-3.0-or-later
// R348: an equation in the unit view (docs/04 4.3). No → Check: an end slot has nothing to check there. G388's verdict on
// its units and values is drawn as a result and makes a row with no value, as R347's formula row: a pick puts the request
// back, and Ans after it is refused. The real engine. Expected values: derived (5 kg · 2 m/s² = 10 N; 5 kg · 3 m/s² = 15 N).
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap, unitsKey } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const ids = (page: Page): Promise<readonly string[] | undefined> => page.evaluate(() => window.n62.unitView?.view.ids);
const filled = (page: Page) => page.evaluate(() => JSON.stringify(window.n62.unitView?.view.filled() ?? null));

/** `line` on the entry line, the units key, then `keys` in the slots and Eval (a flick up on Enter). */
async function verdict(page: Page, line: string, keys: string[]): Promise<void> {
  await page.evaluate((l) => window.n62.entry.set(l), line);
  await unitsKey(page);
  await tap(page, keys);
  await flick(page, "enter", "up");
}
const N_KG_MS2 = ["sub", "enter", "d4", "d6", "enter", "d9", "div", "d3", "sq"]; // N, kg, m/s²

test.describe("an equation in the unit view (R348)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("F = m·a: a slot after F, m and a, no → Check; N, kg, m/s²: the units match, the letters leave the values out", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.set("F=m\\cdot a"));
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u1", "u2", "u3"]);
    await expect(page.getByTestId("unit-check")).toBeHidden();
    await tap(page, N_KG_MS2);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "check");
    await expect(result(page)).toHaveText("Units match: N (values not compared: letters)");
  });

  test("F = m·a with a in m/s: the mismatch", async ({ page }) => {
    await verdict(page, "F=m\\cdot a", ["sub", "enter", "d4", "d6", "enter", "d9", "div", "d3"]);
    await expect(page.getByTestId("unit-message")).toHaveText("Units don't match: M·L·T⁻² vs M·L·T⁻¹");
  });

  test("10 = 5·2 in N, kg, m/s²: both sides 10 N; with 3 they differ", async ({ page }) => {
    await verdict(page, "10=5\\cdot2", N_KG_MS2);
    await expect(result(page)).toHaveText("Units match: N. Both sides 10 N");
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await page.evaluate(() => window.n62.entry.clear());
    await verdict(page, "10=5\\cdot3", N_KG_MS2);
    await expect(result(page)).toHaveText("Units match: N. The values differ: 10 N and 15 N");
  });

  test("the verdict's row: its words; a pick puts the request and its slots back; Ans after it is refused", async ({ page }) => {
    await verdict(page, "10=5\\cdot2", N_KG_MS2);
    await expect(result(page)).toBeVisible();
    const slots = await filled(page);
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await page.evaluate(() => window.n62.entry.clear());
    const row = page.locator('.history [data-status="done"]');
    await expect(row.locator(".result")).toHaveAttribute("data-text", "Units match: N. Both sides 10 N");
    await tap(page, ["up"]); // the row
    await tap(page, ["enter"]);
    expect(await page.evaluate(() => window.n62.entry.value)).toBe("10=5\\cdot2");
    await unitsKey(page);
    expect(await filled(page)).toBe(slots);
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await page.evaluate(() => window.n62.entry.clear());
    await page.evaluate(() => window.n62.session.submit("\\ans+1"));
    await expect(page.locator('.history [data-status="error"]')).toContainText("The last result is a formula: no value");
  });
});

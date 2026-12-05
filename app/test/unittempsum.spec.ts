// SPDX-License-Identifier: GPL-3.0-or-later
// G577 (F354): temperatures in a sum in the unit view, from the keys on the engine. An absolute temperature in a sum that
// is no T + ΔT says what to write instead of "Use K or Δ°C" (which asked for what was typed).
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const message = (page: Page) => page.getByTestId("unit-message");

/** `digits` + `more`, each number a unit slot: the first °C (the temperature cell's flick up), the second `second`. */
async function sum(page: Page, keys: string[], second: "oC" | "K"): Promise<void> {
  await tap(page, keys);
  await flick(page, "tmpl", "up");
  await up(page);
  await flick(page, "space", "up"); // °C
  await tap(page, ["enter"]); // the next slot
  if (second === "oC") await flick(page, "space", "up");
  else await tap(page, ["space"]); // K
}

test.describe("temperatures in a sum (G577)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("20 °C + 30 °C is refused with words that say what to write, not Use K", async ({ page }) => {
    await sum(page, ["d2", "d0", "add", "d3", "d0"], "oC");
    await flick(page, "enter", "up"); // evaluate at once
    await expect(message(page)).toHaveText("°C here is a temperature, not a difference: write a difference in K or as (T1 − T2)");
    await expect(page.getByTestId("unit-result")).toHaveCount(0);
  });
});

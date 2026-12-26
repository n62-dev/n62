// SPDX-License-Identifier: GPL-3.0-or-later
// R1075 (F609): Copy of an exact rational writes the fraction and Paste takes it, so the pasted value is the value copied
// (docs/04 section 2.6, P5). By key sequences on the real engine; expected values derived: (2/3)·3 = 2.
import { expect, test, type Page } from "@playwright/test";
import { COPY, lastResult, open, PASTE, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);

for (const view of ["cas", "home"] as const)
  test(`Home 2÷3, Copy, ${view}: Paste ×3 Enter is exactly 2`, async ({ page }) => {
    await tap(page, ["d2", "div", "d3", "enter"]);
    await done(page, 1);
    await tap(page, COPY);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("2/3");
    if (view === "cas") await tap(page, ["@cas"]);
    await tap(page, [...PASTE, "mul", "d3", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "2");
  });

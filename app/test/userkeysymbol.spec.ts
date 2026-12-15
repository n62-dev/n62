// SPDX-License-Identifier: GPL-3.0-or-later
// R1037 (owner, 2026-12-15; docs/05 3.4 "Your keys"): a free key set from Find draws the symbol of a constant or unit (σ, μ₀) on the
// keypad and in the Your keys cell, a function its name. The stored label, the slot's row and the spoken names (aria-label, the cell's
// "U1, sigma") stay the word; a key stored before the change draws the symbol too, with no migration. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

const menu = (page: Page) => page.getByTestId("menu");
const find = (page: Page) => page.getByTestId("find");
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const frow = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const cell = (page: Page, id: string) => menu(page).locator(`[data-testid="sheet-cells"] [data-id="key:${id}"]`);
const face = (page: Page, id: string) => page.locator(`[data-key="${id}"] .main`);

/** Set a free key's tap slot through Settings › Your keys › its Tap row › Find (category, then the item); Your keys stays open. */
async function setTap(page: Page, n: number, category: string, item: string): Promise<void> {
  if (n > 1) await cell(page, `u${n}`).tap();
  await mrow(page, `u${n}:primary`).tap();
  await frow(page, category).tap();
  await frow(page, item).tap();
  await expect(find(page)).toHaveCount(0);
}

for (const [w, h] of [[412, 915], [360, 740]] as const)
  test.describe(`at ${w} × ${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      await tap(page, ["help", "d5"]); // Settings, Your keys
      await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Your keys");
    });

    test("U1 = σ draws σ on the key and in the cell; the aria-label, the Tap row and the cell's spoken name stay sigma", async ({ page }) => {
      await setTap(page, 1, "cat:const", "const:sigma");
      await expect(face(page, "u1")).toHaveText("σ");
      await expect(page.locator('[data-key="u1"]')).toHaveAttribute("aria-label", "sigma"); // (the guard: keyNames.ts keeps the word)
      await expect(cell(page, "u1").getByTestId("cell-face")).toHaveText("σ");
      await expect(cell(page, "u1")).toHaveAttribute("aria-label", "U1, sigma");
      await expect(mrow(page, "u1:primary")).toContainText("sigma");
      expect(await page.evaluate(() => window.n62.userKeys.labelOf("u1", "primary"))).toBe("sigma");
    });

    test("U2 = mu_0 draws μ with a lowered 0, U3 = stddev draws its name", async ({ page }) => {
      await setTap(page, 2, "cat:const", "const:mu_0");
      await expect(face(page, "u2")).toHaveText("μ0");
      await expect(face(page, "u2").locator("sub")).toHaveText("0");
      await expect(cell(page, "u2").getByTestId("cell-face")).toHaveText("μ₀");
      await expect(cell(page, "u2")).toHaveAttribute("aria-label", "U2, mu_0");
      await setTap(page, 3, "cat:stats", "fn:stddev");
      await expect(face(page, "u3")).toHaveText("stddev");
      await expect(cell(page, "u3").getByTestId("cell-face")).toHaveText("stddev");
    });

    test("a slot stored before the change (label sigma, its insert) draws σ after a reload", async ({ page }) => {
      await page.evaluate(() => window.n62.userKeys.set("u4", "primary", { label: "sigma", action: { insert: "\\const{sigma}{\\sigma}" } }));
      await page.waitForTimeout(800); // the store write is asynchronous
      await page.reload();
      await page.waitForFunction(() => window.n62 !== undefined);
      await expect(face(page, "u4")).toHaveText("σ");
      expect(await page.evaluate(() => window.n62.userKeys.labelOf("u4", "primary"))).toBe("sigma");
    });
  });

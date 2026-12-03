// SPDX-License-Identifier: GPL-3.0-or-later
// R847 (docs/05 3.4 "Your keys"; the owner's Y1, part 1): Settings › Your keys › a slot opens Find for it, titled with the slot
// ("U1 ⇧"), with a Places category (Home, CAS, Apps, Menu, Mode, Settings); ‹, ◀, Esc return to Your keys on that slot's row; a pick
// sets the slot and comes back to the window (R849; a free key's own sheet, R848, closes); the slot row's Empty button clears a set slot.
// The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "./helpers.ts";

const menu = (page: Page) => page.getByTestId("menu");
const find = (page: Page) => page.getByTestId("find");
const title = (page: Page) => page.getByTestId("sheet-title");
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const frow = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const mactive = (page: Page) => menu(page).locator('[role^="menuitem"][data-active="true"]');
const labelOf = (page: Page, id: string, layer: "primary" | "shift" | "alpha") => page.evaluate(([i, l]) => window.n62.userKeys.labelOf(i as string, l as "primary"), [id, layer]);

for (const [w, h] of [[412, 915], [360, 740]] as const)
  test.describe(`at ${w} × ${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      await tap(page, ["help", "d5"]); // Settings, Your keys
      await expect(title(page)).toHaveText("Settings › Your keys");
    });
  test("a slot row opens Find titled with the slot; ‹ is drawn; Esc returns to Your keys on that row; a pick comes back to the window", async ({ page }) => {
    await mrow(page, "u1:shift").tap();
    await expect(find(page)).toBeVisible();
    await expect(title(page)).toHaveText("U1 ⇧");
    await expect(find(page).getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await tap(page, ["esc"]);
    await expect(find(page)).toHaveCount(0);
    await expect(title(page)).toHaveText("Settings › Your keys");
    await expect(mactive(page)).toHaveAttribute("data-id", "u1:shift");
    await mrow(page, "u1:shift").tap(); // again, by ‹ this time, then a pick
    await find(page).getByRole("button", { name: "Back", exact: true }).tap();
    await expect(mactive(page)).toHaveAttribute("data-id", "u1:shift");
    await mrow(page, "u1:shift").tap();
    await frow(page, "cat:trig").tap();
    await frow(page, "fn:sin").tap();
    await expect(find(page)).toHaveCount(0);
    await expect(title(page)).toHaveText("Settings › Your keys"); // R849: the window, U1 still picked
    await expect(mrow(page, "u1:shift")).toContainText("sin");
    expect(await labelOf(page, "u1", "shift")).toBe("sin");
  });

  test("a tap slot is titled U3 and a category's ‹ goes to the categories first, ◀ at the top to Your keys", async ({ page }) => {
    await mrow(page, "key:u3").tap();
    await mrow(page, "u3:primary").tap();
    await expect(title(page)).toHaveText("U3");
    await frow(page, "cat:trig").tap();
    await find(page).getByRole("button", { name: "Back", exact: true }).tap();
    await expect(find(page)).toBeVisible(); // the categories, not Your keys
    await tap(page, ["left"]);
    await expect(title(page)).toHaveText("Settings › Your keys");
    await expect(mactive(page)).toHaveAttribute("data-id", "u3:primary");
  });

  test("Places ends the categories: Mode on U3's tap opens Mode; letters typed match the place names", async ({ page }) => {
    await mrow(page, "key:u3").tap();
    await mrow(page, "u3:primary").tap();
    await frow(page, "cat:places").tap();
    await expect(find(page).locator('[role^="menuitem"]')).toHaveText([/Home/, /CAS/, /Apps/, /Menu/, /Mode/, /Settings/]);
    await tap(page, ["esc"]);
    await tap(page, ["neg", "comma"]); // m, o
    await flick(page, "x", "down"); // d (the x key itself types x)
    await expect(frow(page, "place:mode")).toBeVisible();
    await frow(page, "place:mode").tap();
    await expect(title(page)).toHaveText("Settings › Your keys"); // R849: the pick came back to the window
    expect(await page.evaluate(() => window.n62.userKeys.placeOf("u3", "primary"))).toBe("mode");
    await tap(page, ["esc", "esc"]); // Settings closed
    await page.locator('[data-key="u3"]').tap();
    await expect(title(page)).toHaveText("Settings › Mode"); // (R927: Mode is a level of Settings)
  });

  test("a set slot has an Empty button on its row (an empty one has none); it clears the slot and the sheet stays", async ({ page }) => {
    await mrow(page, "key:u2").tap();
    await expect(mrow(page, "u2:primary").locator('[data-option="empty"]')).toHaveCount(0);
    await page.evaluate(() => window.n62.userKeys.set("u2", "primary", { label: "Home", action: { special: "home" } }));
    await expect(mrow(page, "u2:primary").locator('[data-option="empty"]')).toHaveCount(1);
    await mrow(page, "u2:primary").locator('[data-option="empty"]').tap();
    await expect(mrow(page, "u2:primary")).toContainText("Empty");
    await expect(mrow(page, "u2:primary").locator('[data-option="empty"]')).toHaveCount(0);
    await expect(title(page)).toHaveText("Settings › Your keys");
    expect(await labelOf(page, "u2", "primary")).toBeUndefined();
  });

  test("Find from the Math key has no Places, no ‹ and a plain title", async ({ page }) => {
    await tap(page, ["esc", "esc"]);
    await tap(page, ["math"]);
    await expect(find(page)).toBeVisible();
    await expect(title(page)).toHaveText("Find");
    await expect(frow(page, "cat:places")).toHaveCount(0);
    await expect(find(page).getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  });
  });

// SPDX-License-Identifier: GPL-3.0-or-later
// R878 (owner, 2026-11-22, S6 point 7, hunt A): a row that opens another page or sheet ends in › whether it has a `submenu` or opens by
// `run` (`opens`), and its text has no "…": Mode in every app view's ☰, the pointer row of a Symb ☰ ("Root, extremum in Plot ›"), Find in a
// key slot's level. A row that acts at once has no mark. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, tap } from "./helpers.ts";

const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const more = (page: Page, id: string) => row(page, id).locator(".more");

/** Every row of the open sheet draws › exactly when its item has a submenu or opens. */
async function sweep(page: Page): Promise<number> {
  const bad = await page.evaluate(() => {
    const items = window.n62.shell.sheet?.level.items ?? [];
    const out: string[] = [];
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="menu"] [role^="menuitem"][data-id]')) {
      const it = items.find((x) => x.id === el.dataset["id"]);
      if (!it) continue;
      n++;
      const drawn = el.querySelector(".more") !== null;
      const should = it.submenu !== undefined || it.opens === true;
      if (drawn !== should) out.push(`${it.id}: drawn ${drawn}, should ${should}`);
      if (it.opens && /…/.test(it.label)) out.push(`${it.id}: label has …`);
    }
    return [n, ...out];
  });
  expect(bad.slice(1)).toEqual([]);
  return bad[0] as number;
}

async function openApp(page: Page, app: "function" | "solve", view: "symb" | "plot" | "num"): Promise<void> {
  if (app === "solve") await tap(page, ["@place", "d4"]);
  else await tap(page, ["@place", "d3"]);
  await expect(page.locator(`[data-app="${app}"]`)).toBeVisible();
  await tap(page, [`@${view}`]);
  await page.getByTestId("menu-button").tap();
  await row(page, "mode").waitFor();
}

for (const size of [{ width: 412, height: 915 }, { width: 360, height: 740 }])
  test.describe(`at ${size.width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
      await open(page);
    });

    for (const [app, view] of [["function", "symb"], ["function", "plot"], ["function", "num"], ["solve", "symb"], ["solve", "num"]] as const)
      test(`${app} ${view}: ☰ ends in Mode ›, a tap opens Mode; every row's › matches its item`, async ({ page }) => {
        await openApp(page, app, view);
        await expect(more(page, "mode")).toHaveCount(1);
        await expect(more(page, "mode")).toHaveAttribute("aria-hidden", "true");
        expect(await sweep(page)).toBeGreaterThan(0);
        await row(page, "mode").tap();
        await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
      });

    test("Function Symb: the pointer row reads \"Root, extremum in Plot\" with ›; a tap goes to Plot with its ☰ open", async ({ page }) => {
      await openApp(page, "function", "symb");
      await expect(row(page, "in-plot").locator(".label")).toHaveText("Root, extremum in Plot");
      await expect(more(page, "in-plot")).toHaveCount(1);
      await row(page, "in-plot").tap();
      await expect(page.getByTestId("sheet-title")).toContainText("Plot");
      expect(await page.evaluate(() => window.n62.shell.view)).toBe("plot"); // (its first row is highlighted: shellMenu.test.ts)
    });

    test("Solve Symb: the pointer row reads \"… in Num\" with ›, no …", async ({ page }) => {
      await openApp(page, "solve", "symb");
      await expect(row(page, "in-num").locator(".label")).toHaveText("Solve, polynomial roots in Num");
      await expect(more(page, "in-num")).toHaveCount(1);
    });

    test("Home's ☰: Export › and Copy as › keep it, Delete and Share session have none", async ({ page }) => {
      await tap(page, ["@home", "d1", "enter"]);
      await expect(page.locator('[data-status="done"]')).toHaveCount(1);
      await tap(page, ["@menu"]);
      await expect(sheet(page).getByRole("menuitem")).toHaveCount(5);
      await expect(sheet(page).locator('[role^="menuitem"] .more')).toHaveCount(2);
    });

    test("Settings › Your keys › a slot: the Find row reads \"Find\" with ›", async ({ page }) => {
      await tap(page, ["help", "d5", "d1"]); // Settings, Your keys, U1
      await expect(row(page, "find").locator(".label")).toHaveText("Find");
      await expect(more(page, "find")).toHaveCount(1);
      expect(await sweep(page)).toBeGreaterThan(1);
      await tap(page, ["esc"]);
      expect(await sweep(page)).toBeGreaterThan(1); // Your keys' own level
      await tap(page, ["esc"]);
      expect(await sweep(page)).toBeGreaterThan(1); // Settings
    });
  });

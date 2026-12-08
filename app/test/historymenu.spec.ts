// SPDX-License-Identifier: GPL-3.0-or-later
// R879 (owner, 2026-11-22, S6 point 20, hunt B): ☰ in Home and CAS is the History menu. Its title says so (with or without a picked
// row), row 1 names its target ("Delete the last row", "Delete the picked row"), and an empty history says why the five rows are dead.
// The row numbers and their order stay (R830); an app's ☰ keeps its own title. The fake engine echoes its input.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, sheet, tap } from "./helpers.ts";

const items = (page: Page) => sheet(page).getByRole("menuitem");
const title = (page: Page) => page.getByTestId("sheet-title");
const texts = (page: Page): Promise<(string | null)[]> =>
  page.locator('[data-testid="result"] .result').evaluateAll((els) => els.map((e) => e.getAttribute("data-text")));
const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);
const EMPTY = "Nothing in the history yet: these act on it once there is one.";

async function two(page: Page): Promise<void> {
  for (const [k, d] of ["d1", "d2"].entries()) {
    await tap(page, [d, "enter"]);
    await done(page, k + 1);
  }
}

for (const size of [{ width: 412, height: 915 }, { width: 360, height: 740 }]) {
  for (const view of ["@home", "@cas"]) {
    test.describe(`${view} at ${size.width} px`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize(size);
        await open(page);
        await tap(page, [view]);
      });

      test("☰ is titled History, row 1 is Delete the last row, and Enter on it removes the last row", async ({ page }) => {
        await two(page);
        await tap(page, ["@menu"]);
        await expect(title(page)).toHaveText("History");
        await expect(items(page)).toHaveText(["1Delete the last row", "2Share session", "3Clear history", "4Export›", "5Copy as›"]);
        await expect(page.getByTestId("find-preview")).toHaveCount(0); // a history with rows has no empty note
        await tap(page, ["enter"]);
        await done(page, 1);
        expect(await texts(page)).toEqual(["1"]);
      });

      test("with a row picked the title stays History and row 1 is Delete the picked row; it removes that row", async ({ page }) => {
        await two(page);
        await tap(page, ["up", "up", "@menu"]);
        await expect(title(page)).toHaveText("History");
        await expect(items(page).first()).toHaveText("1Delete the picked row");
        await tap(page, ["d1"]);
        await done(page, 1);
        expect(await texts(page)).toEqual(["2"]);
      });

      test("an empty history: five dead rows and the line that says why; the Settings › button still works", async ({ page }) => {
        await tap(page, ["@menu"]);
        await expect(title(page)).toHaveText("History");
        await expect(items(page)).toHaveCount(5);
        for (const r of await items(page).all()) await expect(r).toHaveAttribute("aria-disabled", "true");
        await expect(page.getByTestId("find-preview")).toHaveText(EMPTY);
        await page.getByTestId("sheet-gear").tap();
        await expect(title(page)).toHaveText("History › Settings");
      });

      test("the numbers 1 to 5 keep their rows; 6 to 9 and 0 pick nothing", async ({ page }) => {
        await two(page);
        await tap(page, ["@menu", "d6", "d7", "d8", "d9", "d0"]);
        await expect(sheet(page)).toBeVisible();
        await expect(items(page)).toHaveCount(5);
        expect(await entryValue(page)).toBe("");
        await done(page, 2);
        await tap(page, ["d4"]); // Export ›
        await expect(items(page).first()).toContainText("Work report");
      });
    });
  }
}

test("an app's ☰ keeps its own title", async ({ page }) => {
  await open(page);
  await tap(page, ["@plot"]);
  await tap(page, ["@menu"]);
  await expect(title(page)).toHaveText("Plot menu");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1042 (docs/05 3.4 "Your keys"; the owner 2026-12-15): Settings › Your keys has a "Keys | Unit pad" switch above its grid and opens on the
// unit pad's six cells while the pad is up. Each cell is drawn as a free key, the picked cell's three legs are rows under the grid, a Find
// pick comes back to the window with the cell still picked, and the real key at a cell's place picks it. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, unitsKey } from "./helpers.ts";

const menu = (page: Page) => page.getByTestId("menu");
const find = (page: Page) => page.getByTestId("find");
const title = (page: Page) => page.getByTestId("sheet-title");
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const option = (page: Page, name: string) => mrow(page, "view").getByRole("button", { name, exact: true });
const cells = (page: Page) => menu(page).locator('[data-testid="sheet-cells"] > [data-id^="pad:"]');
const free = (page: Page) => menu(page).locator('[data-testid="sheet-cells"] > [data-id^="key:"]');
const picked = (page: Page) => menu(page).locator('[data-testid="sheet-cells"] [data-picked="true"]');
const face = (page: Page, n: number) => cells(page).nth(n).getByTestId("cell-face");
const openKeys = async (page: Page): Promise<void> => {
  await tap(page, ["help", "d5"]);
  await expect(title(page)).toHaveText("Settings › Your keys");
};

for (const [w, h] of [[412, 915], [360, 740]] as const)
  test.describe(`at ${w} × ${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
    });

    test("from Home: the switch stands above the grid, Keys chosen, U1 picked", async ({ page }) => {
      await openKeys(page);
      await expect(option(page, "Keys")).toHaveAttribute("aria-pressed", "true");
      await expect(option(page, "Unit pad")).toHaveAttribute("aria-pressed", "false");
      const [row, grid] = await Promise.all([mrow(page, "view").boundingBox(), menu(page).getByTestId("sheet-cells").boundingBox()]);
      expect((row?.y ?? 0) + (row?.height ?? 0)).toBeLessThanOrEqual((grid?.y ?? 0) + 1);
      await expect(free(page)).toHaveCount(6);
      await expect(cells(page)).toHaveCount(0);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u1");
    });

    test("with the pad up it opens on Unit pad: six cells with their legs as faces and legends, named for a screen reader", async ({ page }) => {
      await unitsKey(page);
      await openKeys(page);
      await expect(option(page, "Unit pad")).toHaveAttribute("aria-pressed", "true");
      await expect(cells(page)).toHaveCount(6);
      await expect(free(page)).toHaveCount(0);
      await expect(cells(page).getByTestId("cell-face")).toHaveText(["dB", "H", "ton", "cal", "d", "P"]);
      await expect(cells(page).nth(2).getByTestId("cell-shift")).toHaveText("l ton");
      await expect(cells(page).nth(5).getByTestId("cell-shift")).toHaveText("St");
      await expect(cells(page).nth(3)).toHaveAttribute("aria-label", "U4, cal, Shift eV");
      const boxes = await cells(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.top)]));
      expect(boxes[0]?.[0]).toBe(boxes[2]?.[0]);
      expect(boxes[0]?.[1]).toBe(boxes[1]?.[1]);
      expect(boxes[2]?.[1]).toBeGreaterThan(boxes[0]?.[1] ?? 0);
    });

    test("a tap on U4 picks it and shows its three legs; an emptied tap leg is a +", async ({ page }) => {
      await unitsKey(page);
      await openKeys(page);
      await cells(page).nth(3).tap();
      await expect(picked(page)).toHaveAttribute("data-id", "pad:u4");
      await expect(mrow(page, "u4:primary")).toContainText("Tap");
      await expect(mrow(page, "u4:primary")).toContainText("cal");
      await expect(mrow(page, "u4:shift")).toContainText("Flick up");
      await expect(mrow(page, "u4:shift")).toContainText("eV");
      await expect(mrow(page, "u4:alpha")).toContainText("Flick down");
      await expect(mrow(page, "u4:alpha")).toContainText("Empty");
      await mrow(page, "u4:primary").tap();
      await mrow(page, "empty").tap();
      await page.locator('[data-testid="menu"] button[aria-label="Back"]').tap();
      await expect(face(page, 3)).toHaveText("+");
      await expect(mrow(page, "u4:primary")).toContainText("Empty");
    });

    test("a Find pick sets the leg and comes back to the window with U4 still picked; Back from Find returns to the leg", async ({ page }) => {
      await unitsKey(page);
      await openKeys(page);
      await cells(page).nth(3).tap();
      await mrow(page, "u4:alpha").tap();
      await mrow(page, "find").tap();
      await expect(find(page)).toBeVisible();
      await find(page).getByRole("button", { name: "Back", exact: true }).tap();
      await expect(find(page)).toHaveCount(0);
      await expect(mrow(page, "find")).toBeVisible();
      await mrow(page, "find").tap();
      await find(page).locator('[role^="menuitem"][data-id="ucat:Length"]').tap();
      await find(page).locator('[role^="menuitem"][data-id="unit:km"]').tap();
      await expect(find(page)).toHaveCount(0);
      await expect(title(page)).toHaveText("Settings › Your keys");
      await expect(picked(page)).toHaveAttribute("data-id", "pad:u4");
      await expect(mrow(page, "u4:alpha")).toContainText("km");
      await expect(cells(page).nth(3).getByTestId("cell-alpha")).toHaveText("km");
      await page.evaluate(() => window.n62.shell.closeSheet());
      await expect(page.locator('[data-key="u4"] .alphalegend')).toHaveText("km"); // the pad draws the new leg
    });

    test("the real key at U3's place picks cell U3 on Unit pad and the free key U3 on Keys", async ({ page }) => {
      await unitsKey(page);
      await openKeys(page);
      await tap(page, ["u3"]);
      await expect(picked(page)).toHaveAttribute("data-id", "pad:u3");
      await expect(mrow(page, "u3:primary")).toContainText("ton");
      await option(page, "Keys").tap();
      await tap(page, ["u5"]);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u5");
      await tap(page, ["u3"]);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u3");
      await expect(mrow(page, "u3:shift")).toContainText("Shift ⇧");
    });

    test("the switch is a tap both ways and the rows follow; each opening starts on the view of its place", async ({ page }) => {
      await openKeys(page);
      await expect(mrow(page, "resetcells")).toHaveCount(0);
      await option(page, "Unit pad").tap();
      await expect(title(page)).toHaveText("Settings › Your keys");
      await expect(cells(page)).toHaveCount(6);
      await expect(mrow(page, "u1:alpha")).toContainText("Flick down");
      await expect(mrow(page, "resetcells")).toBeVisible();
      await expect(mrow(page, "reset")).toHaveCount(0);
      await option(page, "Keys").tap();
      await expect(free(page)).toHaveCount(6);
      await expect(mrow(page, "u1:shift")).toContainText("Shift ⇧");
      await expect(mrow(page, "resetcells")).toHaveCount(0);
      await option(page, "Unit pad").tap();
      await page.evaluate(() => window.n62.shell.closeSheet());
      await openKeys(page);
      await expect(option(page, "Keys")).toHaveAttribute("aria-pressed", "true"); // from Home, again
      await page.evaluate(() => window.n62.shell.closeSheet());
      await unitsKey(page);
      await openKeys(page);
      await expect(option(page, "Unit pad")).toHaveAttribute("aria-pressed", "true");
      await option(page, "Keys").tap();
      await page.evaluate(() => window.n62.shell.closeSheet());
      await openKeys(page);
      await expect(option(page, "Unit pad")).toHaveAttribute("aria-pressed", "true"); // the pad is still up
    });

    test("Reset unit pad cells is under the Unit pad grid and asks once; no Unit pad cells row is left", async ({ page }) => {
      await openKeys(page);
      await expect(mrow(page, "unitcells")).toHaveCount(0);
      await option(page, "Unit pad").tap();
      await mrow(page, "u1:primary").tap();
      await mrow(page, "empty").tap();
      await page.locator('[data-testid="menu"] button[aria-label="Back"]').tap();
      await expect(face(page, 0)).toHaveText("+");
      await mrow(page, "resetcells").tap();
      await expect(mrow(page, "resetcells")).toHaveAttribute("data-armed", "true");
      await expect(face(page, 0)).toHaveText("+");
      await mrow(page, "resetcells").tap();
      await expect(face(page, 0)).toHaveText("dB");
    });
  });

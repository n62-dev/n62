// SPDX-License-Identifier: GPL-3.0-or-later
// R704 (docs/05 3.4): a sheet opened at a level (the format and digits chip, Shift + Fmt) closes from that level on Back and Esc;
// its ‹ and ◀ still go up, so the title's path stays true. Settings opened at its root (the ⚙ key) and every ☰ menu walk down
// and up as before. Back is `history.back()`. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const back = (page: Page) => page.evaluate(() => history.back());
const up = (page: Page) => sheet(page).getByRole("button", { name: "Back", exact: true }).tap();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

test("(a) the format and digits chip, then Back: the sheet is closed; Esc too", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toHaveCount(0);
});

test("(b) Shift + Fmt (Settings › Numbers › Fmt key cycle), then Back: closed, the place as before", async ({ page }) => {
  await tap(page, ["shift", "fmt"]);
  await expect(title(page)).toHaveText("Settings › Numbers › Fmt key cycle");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
  await tap(page, ["d4", "d2"]);
  expect(await page.evaluate(() => window.n62.entry.value)).toBe("42");
});

test("(c) ☰ then its Settings ›, then Back: back on the ☰ menu (the user did open it)", async ({ page }) => {
  await tap(page, ["@menu"]);
  await expect(title(page)).toHaveText("History");
  await page.getByTestId("sheet-gear").tap();
  await expect(title(page)).toHaveText("History › Settings");
  await back(page);
  await expect(title(page)).toHaveText("History");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
});

test("(d) the chip, then ‹ in the title: on Settings (the path stays reachable); from there Back closes", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await up(page);
  await expect(title(page)).toHaveText("Settings");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
});

test("(e) a deeper level: the chip › Significant digits, Back: Mode; Back again: closed", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await tap(page, ["d4"]); // (R927: Preset is row 1)
  await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
  await back(page);
  await expect(title(page)).toHaveText("Settings › Mode");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
});

test("(e2) the ⚙ key opens Settings at its root: › Numbers, Back: Settings; Back again: closed", async ({ page }) => {
  await tap(page, ["help", "d3"]);
  await expect(title(page)).toHaveText("Settings › Numbers");
  await back(page);
  await expect(title(page)).toHaveText("Settings");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
});

test("(e3) the same by Esc: Significant digits, Esc: Mode; Esc again: closed", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await tap(page, ["d4"]);
  await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
  await tap(page, ["esc"]);
  await expect(title(page)).toHaveText("Settings › Mode");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toHaveCount(0);
});

test("(f) the chip, ‹ up to Settings, then Numbers: Back lands on Settings (a level the user opened); Back again: closed", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await up(page);
  await expect(title(page)).toHaveText("Settings");
  await tap(page, ["d3"]);
  await expect(title(page)).toHaveText("Settings › Numbers");
  await back(page);
  await expect(title(page)).toHaveText("Settings");
  await back(page);
  await expect(sheet(page)).toHaveCount(0);
});

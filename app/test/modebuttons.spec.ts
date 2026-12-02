// SPDX-License-Identifier: GPL-3.0-or-later
// R86 (docs/05 3.4, docs/archive/mockups/settings.html section 1): Mode shows Angle, Format and Entry as buttons, one per value, where
// that saves a press: a tap on a button sets the value and closes the sheet. The digits chip opens the digits list
// itself. By keys nothing changes: ◀ ▶ move the mark with the sheet open, a digit steps the row, Enter closes. Fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, sheetKey, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const opt = (page: Page, row: string, id: string) => sheet(page).locator(`[data-id="${row}"] [data-option="${id}"]`);
const setting = <K extends "angle" | "format" | "entry" | "digits">(page: Page, k: K) => page.evaluate((k) => window.n62.session.settings[k], k);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

test.describe("by touch", () => {
  test("STD → SCI in 2 taps (the pill, SCI): the value is set and the sheet is closed", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await expect(opt(page, "format", "std")).toHaveAttribute("aria-pressed", "true");
    await opt(page, "format", "sci").tap();
    await expect(sheet(page)).toHaveCount(0);
    expect(await setting(page, "format")).toBe("sci");
    await expect(page.getByTestId("chip-format")).toHaveText("SCI 12 ▾");
  });

  test("STD → PFX in 2 taps", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await opt(page, "format", "pfx").tap();
    await expect(sheet(page)).toHaveCount(0);
    expect(await setting(page, "format")).toBe("pfx");
  });

  test("one-line entry in 2 taps, and back to textbook in 2", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await opt(page, "entry", "line").tap();
    await expect(sheet(page)).toHaveCount(0);
    expect(await setting(page, "entry")).toBe("line");
    await page.getByTestId("chip-format").tap();
    await expect(opt(page, "entry", "line")).toHaveAttribute("aria-pressed", "true");
    await opt(page, "entry", "textbook").tap();
    expect(await setting(page, "entry")).toBe("textbook");
  });

  test("the angle row has its buttons too: DEG sets and closes", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await opt(page, "angle", "deg").tap();
    await expect(sheet(page)).toHaveCount(0);
    expect(await setting(page, "angle")).toBe("deg");
  });

  test("the Angle and Format buttons have spoken names, not the short forms (R102)", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    const row = (id: string) => sheet(page).locator(`[data-id="${id}"] [data-testid="row-options"]`);
    await expect(row("angle").getByRole("button")).toHaveText(["RAD", "DEG"]);
    await expect(row("angle").getByRole("button", { name: "Radians", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(row("angle").getByRole("button", { name: "Degrees", exact: true })).toHaveAttribute("aria-pressed", "false");
    for (const name of ["Standard", "Scientific", "Engineering", "Prefixes (k, M, µ …)"]) await expect(row("format").getByRole("button", { name, exact: true })).toHaveCount(1);
    await expect(row("format").getByRole("button", { name: "Standard", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("the chip, then Significant digits opens its list; 20 is one more tap; ◀ from that list goes up to Mode", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await tap(page, ["d4"]); // (R927: Preset is row 1)
    await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
    await expect(sheet(page).locator('[data-id="12"]')).toHaveAttribute("data-selected", "true");
    await sheetKey(page, ["left"]);
    await expect(title(page)).toHaveText("Settings › Mode");
    await tap(page, ["esc", "esc"]);
    await expect(sheet(page)).toHaveCount(0);
    await page.getByTestId("chip-format").tap();
    await tap(page, ["d4"]);
    await sheet(page).locator('[data-id="20"]').tap();
    await expect(sheet(page)).toHaveCount(0);
    expect(await setting(page, "digits")).toBe(20);
  });

  test("a tap on a row's name steps its value forward and the sheet stays; Digits is a go-to row (R876: value ›, no ◀ ▶)", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await sheet(page).locator('[data-id="format"] .label').tap();
    expect(await setting(page, "format")).toBe("sci");
    await expect(sheet(page)).toBeVisible();
    await expect(opt(page, "format", "sci")).toHaveAttribute("aria-pressed", "true");
    await expect(sheet(page).locator('[data-id="digits"]').getByTestId("step-up")).toHaveCount(0);
    await expect(sheet(page).locator('[data-id="format"]').getByTestId("step-up")).toHaveCount(0);
  });
});

test.describe("by keys", () => {
  test("◀ ▶ move the mark with the sheet open, a digit steps the row forward, Enter closes", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await sheetKey(page, ["right"]);
    await expect(opt(page, "format", "sci")).toHaveAttribute("aria-pressed", "true");
    await expect(sheet(page)).toBeVisible();
    await sheetKey(page, ["left", "left"]);
    await expect(opt(page, "format", "pfx")).toHaveAttribute("aria-pressed", "true"); // round the end
    await sheetKey(page, ["up", "d2"]); // Angle row: the digit steps it
    expect(await setting(page, "angle")).toBe("deg");
    await expect(sheet(page)).toBeVisible();
    await tap(page, ["enter"]);
    await expect(sheet(page)).toHaveCount(0);
  });

  test("@mode, then a hardware ▶ and Enter: the angle unit switches (an on-screen ▶ closes the sheet, R144)", async ({ page }) => {
    await tap(page, ["@mode"]);
    await sheetKey(page, ["right", "enter"]);
    expect(await setting(page, "angle")).toBe("deg");
    await expect(sheet(page)).toHaveCount(0);
  });
});

for (const [w, h] of [
  [360, 767],
  [372, 767],
] as const)
  test(`at ${w} × ${h}: every button is at least 44 × 44 px and Mode scrolls to its last row`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.getByTestId("chip-format").tap();
    const buttons = sheet(page).locator("[data-option]");
    await expect(buttons).toHaveCount(8); // 2 + 4 + 2
    for (const b of await buttons.evaluateAll((els) => els.map((e) => e.getBoundingClientRect())))
      expect(b.width >= 44 && b.height >= 44).toBe(true);
    // R770: the sheet is in the viewport (about 250 px at 360 × 767): the list scrolls inside its box and its last row scrolls into view
    const last = sheet(page).locator('[role^="menuitem"]').last();
    await last.scrollIntoViewIfNeeded();
    const [list, row] = await Promise.all([sheet(page).locator(".list").boundingBox(), last.boundingBox()]);
    expect(row && list && row.y + row.height <= list.y + list.height + 0.5 && row.y >= list.y - 0.5).toBe(true);
    const overflow = await sheet(page).locator(".row").evaluateAll((rows) => rows.map((r) => r.scrollWidth - r.clientWidth));
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
  });

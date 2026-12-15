// SPDX-License-Identifier: GPL-3.0-or-later
// R977 (u05, owner 2026-12-07): the bar's `STD 12 ▾` is two targets. A tap on the number (`12 ▾`, chip-digits) opens Settings ›
// Mode › Significant digits itself, its current value marked, so 20 digits is 2 taps; a tap on the word (chip-format) opens Mode on
// Format, as before. Each half is a button of its own with its own spoken name. Fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const settings = (page: Page) => page.evaluate(() => ({ ...window.n62.session.settings }));

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

// (FIX is Fmt's per-result form, never the chip's: the chip shows the four Mode formats, docs/05 3.2)
for (const [format, digits] of [["std", 12], ["sci", 6], ["eng", 8], ["pfx", 10]] as const)
  test(`${format.toUpperCase()} ${digits}: a tap on the number opens the digits list on ${digits}, and 20 is one more tap`, async ({ page }) => {
    await page.evaluate(([f, d]) => {
      window.n62.session.setFormat(f);
      window.n62.session.setDigits(d);
    }, [format, digits] as const);
    await expect(page.getByTestId("chip-digits")).toHaveText(`${digits} ▾`);
    await page.getByTestId("chip-digits").tap();
    await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
    await expect(active(page)).toHaveAttribute("data-id", String(digits));
    await expect(sheet(page).locator(`[data-id="${digits}"]`)).toHaveAttribute("data-selected", "true");
    await sheet(page).locator('[data-id="20"]').tap();
    await expect(sheet(page)).toHaveCount(0);
    const s = await settings(page);
    expect([s.format, s.digits]).toEqual([format, 20]);
    await expect(page.getByTestId("chip-format")).toHaveText(format.toUpperCase());
    await expect(page.getByTestId("chip-digits")).toHaveText("20 ▾");
  });

test("a tap on the word opens Mode on Format, as before; the number is not part of it", async ({ page }) => {
  await expect(page.getByTestId("chip-format")).toHaveText("STD");
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await expect(active(page)).toHaveAttribute("data-id", "format");
});

test("the digits list opened by the number closes on Esc (opened at that level, R704); ‹ goes up to Mode on its digits row", async ({ page }) => {
  await page.getByTestId("chip-digits").tap();
  await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toHaveCount(0);
  await page.getByTestId("chip-digits").tap();
  await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await expect(active(page)).toHaveAttribute("data-id", "digits");
  expect((await settings(page)).digits).toBe(12);
});

test("with a sheet open, a tap on either half opens its own level in its place", async ({ page }) => {
  await page.getByTestId("menu-button").tap();
  await expect(page.getByTestId("menu")).toBeVisible();
  await page.getByTestId("chip-format").tap();
  await expect(title(page)).toHaveText("Settings › Mode");
  await expect(active(page)).toHaveAttribute("data-id", "format");
  await page.getByTestId("chip-digits").tap();
  await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
  await expect(active(page)).toHaveAttribute("data-id", "12");
});

test("the two halves are two buttons in the modes group, each with its own spoken name; ▾ is the number's, drawn last", async ({ page }) => {
  const group = page.getByTestId("bar-modes");
  await expect(group.getByRole("button")).toHaveCount(3); // the word, the number, the angle word
  await expect(group).toHaveText(/^STD\s*12 ▾\s*RAD$/);
  await expect(page.getByTestId("chip-format")).toHaveAccessibleName("Number format: Standard. Tap to choose.");
  await expect(page.getByTestId("chip-digits")).toHaveAccessibleName("Significant digits: 12. Tap to choose.");
  await page.evaluate(() => {
    window.n62.session.setFormat("eng");
    window.n62.session.setDigits(5);
  });
  await expect(page.getByTestId("chip-format")).toHaveAccessibleName("Number format: Engineering. Tap to choose.");
  await expect(page.getByTestId("chip-digits")).toHaveAccessibleName("Significant digits: 5. Tap to choose.");
  // each half is at least the bar's touch size (28 × 28) and they touch, the word before the number
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const w = await box("chip-format"), d = await box("chip-digits");
  for (const b of [w, d]) expect([b.width >= 28, b.height >= 28]).toEqual([true, true]);
  expect(Math.abs(w.x + w.width - d.x)).toBeLessThanOrEqual(0.5);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1039 (owner, 2026-12-15): the bar's `STD 12 ▾` is ONE button that opens Mode on Format, as before R977. A Mode switch, off by
// default (Settings › Mode, last row: "Digits as their own button"), brings back R977's split (u05, owner 2026-12-07): a tap on the
// number (`12 ▾`, chip-digits) opens Settings › Mode › Significant digits itself, its current value marked, so 20 digits is 2 taps;
// a tap on the word (chip-format) opens Mode on Format. The split holds folded too. Fake engine.
import { expect, test, type Page } from "@playwright/test";
import { expectChip, open, sheet, sheetKey, splitOn, tap, touch } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const settings = (page: Page) => page.evaluate(() => ({ ...window.n62.session.settings }));
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const FBAR = '[data-testid="folded-bar"]';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

test.describe("by default: one button", () => {
  test("`STD 12 ▾` is one chip-format, no chip-digits; a tap anywhere on it opens Mode on Format", async ({ page }) => {
    const chip = page.getByTestId("chip-format");
    await expect(chip).toHaveCount(1);
    await expect(page.getByTestId("chip-digits")).toHaveCount(0);
    await expect(chip).toHaveText("STD 12 ▾");
    await expectChip(page, "STD 12 ▾");
    expect((await settings(page)).chipSplit).toBe(false);
    const b = (await chip.boundingBox())!;
    for (const x of [4, b.width / 2, b.width - 8]) { // (the angle word's box takes 4 px of the chip's blank end margin)
      await chip.tap({ position: { x, y: b.height / 2 } });
      await expect(title(page)).toHaveText("Settings › Mode");
      await expect(active(page)).toHaveAttribute("data-id", "format");
      await tap(page, ["esc", "esc"]); // (R927: up to Settings, then closed)
      await expect(sheet(page)).toHaveCount(0);
    }
  });

  test("the one button is named in words, whole; it is at least the bar's touch size, and the angle word follows it", async ({ page }) => {
    const chip = page.getByTestId("chip-format");
    const group = page.getByTestId("bar-modes");
    await expect(group.getByRole("button")).toHaveCount(2); // the chip, the angle word
    await expect(group).toHaveText(/^STD\s*12 ▾\s*RAD$/);
    await expect(chip).toHaveAccessibleName("Number format: Standard. Significant digits: 12. Tap to choose.");
    await page.evaluate(() => {
      window.n62.session.setFormat("eng");
      window.n62.session.setDigits(5);
    });
    await expect(chip).toHaveAccessibleName("Number format: Engineering. Significant digits: 5. Tap to choose.");
    const c = (await chip.boundingBox())!, a = (await page.getByTestId("chip-angle").boundingBox())!;
    expect([c.width >= 28, c.height >= 28]).toEqual([true, true]);
    expect(c.x + c.width).toBeLessThanOrEqual(a.x + 0.5);
  });

  test("folded, the one chip opens Mode on Format too", async ({ page }) => {
    await tap(page, ["d1", "enter"]);
    const f = await touch(page, '[data-testid="entry"]');
    await f.move(0, 40, 4);
    await f.end();
    await expect(page.getByTestId("keys")).toHaveAttribute("data-folded", "true");
    await expect(page.locator(`${FBAR} [data-testid="chip-digits"]`)).toHaveCount(0);
    await page.locator(`${FBAR} [data-testid="chip-format"]`).tap();
    await expect(title(page)).toHaveText("Settings › Mode");
    await expect(active(page)).toHaveAttribute("data-id", "format");
  });
});

test.describe("the switch in Settings › Mode", () => {
  test("its row is the last of Mode, off; a tap turns the split on and the sheet stays; a reload keeps it", async ({ page }) => {
    await page.getByTestId("chip-format").tap();
    await expect(title(page)).toHaveText("Settings › Mode");
    const r = row(page, "chipSplit");
    await expect(r).toHaveCount(1);
    await expect(r.locator(".label")).toHaveText("Digits as their own button");
    expect(await sheet(page).locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-id")))).toEqual(["preset", "angle", "format", "digits", "entry", "chipSplit"]);
    await expect(r).toHaveAttribute("data-selected", "false");
    await r.tap();
    await expect(r).toHaveAttribute("data-selected", "true");
    await expect(title(page)).toHaveText("Settings › Mode"); // the sheet stays
    expect((await settings(page)).chipSplit).toBe(true);
    await tap(page, ["esc", "esc"]);
    await expect(page.getByTestId("chip-digits")).toHaveCount(1);
    await expect(page.getByTestId("chip-format")).toHaveText("STD");
    await page.waitForTimeout(300); // the store writes behind the change
    await page.reload();
    await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
    await page.evaluate(() => window.n62.entry.ready);
    expect((await settings(page)).chipSplit).toBe(true);
    await expect(page.getByTestId("chip-digits")).toHaveCount(1);
    await expect(page.getByTestId("chip-digits")).toHaveText("12 ▾");
  });
});

test.describe("the switch on: two buttons (R977)", () => {
  test.beforeEach(async ({ page }) => {
    await splitOn(page);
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

  test("folded, a tap on the number opens the digits list (not Mode on its row), the word Mode on Format", async ({ page }) => {
    await tap(page, ["d1", "enter"]);
    const f = await touch(page, '[data-testid="entry"]');
    await f.move(0, 40, 4);
    await f.end();
    await expect(page.getByTestId("keys")).toHaveAttribute("data-folded", "true");
    await page.locator(`${FBAR} [data-testid="chip-digits"]`).tap();
    await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
    await expect(active(page)).toHaveAttribute("data-id", "12");
    await sheetKey(page, ["esc"]); // (the keypad is folded: Esc from a hardware keyboard)
    await expect(sheet(page)).toHaveCount(0);
    await page.locator(`${FBAR} [data-testid="chip-format"]`).tap();
    await expect(title(page)).toHaveText("Settings › Mode");
    await expect(active(page)).toHaveAttribute("data-id", "format");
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
});

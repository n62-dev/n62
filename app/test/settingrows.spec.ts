// SPDX-License-Identifier: GPL-3.0-or-later
// R876 (docs/05 3.4, docs/mockups/settings-rows.html sections 1 to 3; the owner's yes of 2026-11-22): one kind per settings row. A
// go-to row (Theme, Significant digits, Preset) shows its value and › with no ◀ ▶ buttons, and the whole row opens its list; the ◀ ▶
// keys still step it in place. A choice row (Brightness, Decimal mark, Uncertainty) is a button per value; in Settings a tap sets
// it and the sheet stays, in Mode a tap still closes it. By touch and by keys, 412 × 915 and 360 × 740, N62 Dark and Light.
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, sheetKey, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const root = (page: Page) => page.locator("html");
const option = (page: Page, id: string, o: string) => row(page, id).locator(`[data-option="${o}"]`);

const SIZES = [
  { width: 412, height: 915 },
  { width: 360, height: 740 },
];
const SCHEMES = ["dark", "light"] as const;

/** The row's content is all inside the row's own box: nothing is cut at the right or pushed out of the sheet. */
async function nothingCut(page: Page, id: string): Promise<void> {
  const fits = await row(page, id).evaluate((el) => {
    const box = el.getBoundingClientRect();
    return [...el.querySelectorAll<HTMLElement>(".label, .value, .more, .dots, .seg, .opt")].every((c) => {
      const r = c.getBoundingClientRect();
      return r.left >= box.left - 1 && r.right <= box.right + 1 && (c.classList.contains("label") ? c.scrollWidth <= c.clientWidth + 1 : true);
    });
  });
  expect(fits, `${id} is cut`).toBe(true);
}

for (const size of SIZES) {
  for (const scheme of SCHEMES) {
    test.describe(`${size.width} × ${size.height}, N62 ${scheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
        await open(page);
      });

      test("Theme: value and › only, dots under the label, nothing cut; a tap on the value opens the three with dots, the current one ticked", async ({ page }) => {
        await tap(page, ["help", "d2"]);
        await expect(title(page)).toHaveText("Settings › Appearance");
        await expect(row(page, "theme").getByTestId("step-down")).toHaveCount(0);
        await expect(row(page, "theme").getByTestId("step-up")).toHaveCount(0);
        await expect(row(page, "theme").getByTestId("sheet-value")).toHaveText("N62");
        await expect(row(page, "theme").locator(".more")).toHaveText("›");
        await expect(row(page, "theme").locator(".text .dots.under i")).toHaveCount(5);
        await nothingCut(page, "theme");
        await row(page, "theme").getByTestId("sheet-value").tap();
        await expect(title(page)).toHaveText("Settings › Appearance › Theme");
        await expect(sheet(page).locator('[role^="menuitem"]')).toHaveCount(3);
        await expect(sheet(page).locator("[data-testid=row-dots]")).toHaveCount(3);
        await expect(row(page, "n62")).toHaveAttribute("data-selected", "true");
        await expect(row(page, "bw")).toHaveAttribute("data-selected", "false");
      });

      test("Brightness: three buttons; a tap on Dark sets it and the sheet stays on Appearance", async ({ page }) => {
        await tap(page, ["help", "d2"]);
        await expect(row(page, "brightness").getByTestId("row-options")).toBeVisible();
        await expect(row(page, "brightness").locator("[data-option]")).toHaveText(["System", "Light", "Dark"]);
        await expect(row(page, "brightness").getByTestId("step-up")).toHaveCount(0);
        await expect(option(page, "brightness", "system")).toHaveAttribute("aria-pressed", "true");
        await nothingCut(page, "brightness");
        await option(page, "brightness", "dark").tap();
        await expect(root(page)).toHaveAttribute("data-brightness", "dark");
        await expect(option(page, "brightness", "dark")).toHaveAttribute("aria-pressed", "true");
        await expect(title(page)).toHaveText("Settings › Appearance");
        await option(page, "brightness", "light").tap();
        await expect(root(page)).toHaveAttribute("data-brightness", "light");
        await expect(title(page)).toHaveText("Settings › Appearance");
        await expect(sheet(page)).toBeVisible();
      });

      test("Numbers: Decimal mark is Point | Comma and Uncertainty is three buttons; each tap sets the value and the sheet stays", async ({ page }) => {
        await tap(page, ["help", "d3"]);
        await expect(title(page)).toHaveText("Settings › Numbers");
        await expect(row(page, "mark").locator("[data-option]")).toHaveText(["Point", "Comma"]);
        await expect(row(page, "uncertainty").locator("[data-option]")).toHaveText(["σ on tap", "Muted", "Rounded"]);
        for (const id of ["mark", "uncertainty"]) {
          await expect(row(page, id).getByTestId("step-up")).toHaveCount(0);
          await nothingCut(page, id);
        }
        await option(page, "mark", "comma").tap();
        expect(await page.evaluate(() => window.n62.session.settings.decimalMark)).toBe("comma");
        await expect(option(page, "mark", "comma")).toHaveAttribute("aria-pressed", "true");
        await expect(title(page)).toHaveText("Settings › Numbers");
        await option(page, "mark", "point").tap();
        await option(page, "uncertainty", "muted").tap();
        expect(await page.evaluate(() => window.n62.session.settings.uncertainty)).toBe("muted");
        await expect(title(page)).toHaveText("Settings › Numbers");
        await option(page, "uncertainty", "sigma").tap();
        expect(await page.evaluate(() => window.n62.session.settings.uncertainty)).toBe("sigma");
        await expect(option(page, "uncertainty", "sigma")).toHaveAttribute("aria-pressed", "true");
        await expect(title(page)).toHaveText("Settings › Numbers");
      });

      test("Numbers › Marks: a tap on '⚠ coloured' sets it and the sheet stays", async ({ page }) => {
        await tap(page, ["help", "d3"]);
        await option(page, "marks", "colour").tap();
        expect(await page.evaluate(() => window.n62.session.settings.marks)).toBe("colour");
        await expect(option(page, "marks", "colour")).toHaveAttribute("aria-pressed", "true");
        await expect(title(page)).toHaveText("Settings › Numbers");
        await expect(sheet(page)).toBeVisible();
        // Marks keeps the normal buttons (only Uncertainty's are tighter): the same font and padding as Decimal mark's
        const look = (id: string, o: string) => option(page, id, o).evaluate((el) => { const c = getComputedStyle(el); return [c.fontSize, c.paddingLeft]; });
        expect(await look("marks", "colour")).toEqual(await look("mark", "point"));
        expect(await look("uncertainty", "sigma")).not.toEqual(await look("mark", "point"));
      });

      test("Mode: Significant digits and Preset are go-to rows (value ›, no ◀ ▶); a tap on SCI still sets it and closes the sheet", async ({ page }) => {
        await tap(page, ["help", "enter"]);
        await expect(title(page)).toHaveText("Settings › Mode");
        for (const id of ["digits", "preset"]) {
          await expect(row(page, id).getByTestId("step-down")).toHaveCount(0);
          await expect(row(page, id).getByTestId("step-up")).toHaveCount(0);
          await expect(row(page, id).getByTestId("sheet-value")).toBeVisible();
          await expect(row(page, id).locator(".more")).toHaveText("›");
          await nothingCut(page, id);
        }
        await row(page, "digits").getByTestId("sheet-value").tap();
        await expect(title(page)).toHaveText("Settings › Mode › Significant digits");
        await tap(page, ["esc"]);
        await expect(title(page)).toHaveText("Settings › Mode");
        await option(page, "format", "sci").tap(); // control: Mode's choice row still closes the sheet
        await expect(sheet(page)).toHaveCount(0);
        expect(await page.evaluate(() => window.n62.session.settings.format)).toBe("sci");
      });
    });
  }
}

test.describe("the keys", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await open(page);
  });

  test("Theme: ▶ steps the theme in place, Enter opens the list", async ({ page }) => {
    await tap(page, ["help", "d2"]);
    await sheetKey(page, ["right"]);
    await expect(root(page)).toHaveAttribute("data-family", "bw");
    await expect(row(page, "theme").getByTestId("sheet-value")).toHaveText("Black & White");
    await expect(title(page)).toHaveText("Settings › Appearance");
    await tap(page, ["enter"]);
    await expect(title(page)).toHaveText("Settings › Appearance › Theme");
    await expect(row(page, "bw")).toHaveAttribute("data-selected", "true");
  });

  test("Significant digits: ◀ ▶ step by one", async ({ page }) => {
    await tap(page, ["help", "enter"]);
    await sheetKey(page, ["down", "down"]); // Angle, Format, Significant digits
    await expect(sheet(page).locator('[data-active="true"]')).toHaveAttribute("data-id", "digits");
    const was = Number(await row(page, "digits").getByTestId("sheet-value").textContent());
    await sheetKey(page, ["right"]);
    await expect(row(page, "digits").getByTestId("sheet-value")).toHaveText(String(was + 1));
    await sheetKey(page, ["left", "left"]);
    await expect(row(page, "digits").getByTestId("sheet-value")).toHaveText(String(was - 1));
    await expect(title(page)).toHaveText("Settings › Mode");
  });
});

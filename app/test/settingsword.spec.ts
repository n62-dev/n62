// SPDX-License-Identifier: GPL-3.0-or-later
// R880 (owner, 2026-11-22, S6 point 21): the ⚙ in a ☰ menu's title row is the word "Settings ›" (a pill, no icon); the test id
// `sheet-gear` stays. It shows at the root level only, 48 px tall, and the title gives way to it, never the other way round.
// 412 × 915 and 360 × 740, N62 Dark and Light, and at font scale 1.5; the fake engine.
import { expect, test, type Page } from "@playwright/test";
import { open, setFontScale, sheet, tap } from "./helpers.ts";

const gear = (page: Page) => page.getByTestId("sheet-gear");
const title = (page: Page) => page.getByTestId("sheet-title");

type Box = { x: number; y: number; width: number; height: number };
async function boxOf(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} is not visible`);
  return b;
}

const OPENERS: Record<string, { open: (page: Page) => Promise<void>; title: string }> = {
  Home: { open: (page) => tap(page, ["@menu"]), title: "History" },
  CAS: {
    open: async (page) => {
      await tap(page, ["@cas", "@menu"]);
    },
    title: "History",
  },
  "Function Plot": {
    open: async (page) => {
      await tap(page, ["@symb"]);
      await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
      await tap(page, ["@plot", "@menu"]);
    },
    title: "Plot menu",
  },
  "a picked row": {
    open: async (page) => {
      await tap(page, ["d1", "add", "d2", "enter"]);
      await expect(page.locator('[data-testid="result"]')).toHaveCount(1);
      await tap(page, ["up", "@menu"]);
    },
    title: "",
  },
};

for (const [w, h] of [[412, 915], [360, 740]] as const)
  for (const scheme of ["dark", "light"] as const)
    for (const scale of [1, 1.5])
      test.describe(`${w} × ${h}, ${scheme}, font scale ${scale}`, () => {
        test.beforeEach(async ({ page }) => {
          await page.setViewportSize({ width: w, height: h });
          await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
          await open(page);
          if (scale !== 1) await setFontScale(page, scale);
        });

        for (const [name, o] of Object.entries(OPENERS))
          test(`${name}: ☰ has the word Settings › (no icon), 48 px tall, clear of the title and ×; a tap opens Settings as the next level`, async ({ page }) => {
            await o.open(page);
            await expect(sheet(page)).toBeVisible();
            const g = gear(page);
            await expect(g).toBeVisible();
            await expect(g).toContainText("Settings");
            await expect(g).toHaveAccessibleName("Settings");
            await expect(g.locator("svg")).toHaveCount(0);
            const [gb, tb, cb] = await Promise.all([
              boxOf(page, '[data-testid="sheet-gear"]'),
              boxOf(page, '[data-testid="sheet-title"]'),
              boxOf(page, '[role="menu"] [aria-label="Close"]'),
            ]);
            expect(gb.height).toBeGreaterThanOrEqual(48);
            expect(gb.width).toBeGreaterThanOrEqual(44);
            expect(gb.x).toBeGreaterThanOrEqual(0);
            expect(gb.y).toBeGreaterThanOrEqual(0);
            expect(gb.x + gb.width).toBeLessThanOrEqual(w);
            expect(gb.y + gb.height).toBeLessThanOrEqual(h);
            expect(tb.x + tb.width).toBeLessThanOrEqual(gb.x + 0.5); // not under the title
            expect(gb.x + gb.width).toBeLessThanOrEqual(cb.x + 0.5); // not under ×
            // the word is whole: the button gives way to nothing
            expect(await g.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
            // the title: whole at scale 1 (it is a short name at the root level), it ends in … before the button shrinks at 1.5
            const t = await title(page).evaluate((el) => {
              const last = el.querySelector<HTMLElement>(".last");
              return { cut: !!last && last.scrollWidth > last.clientWidth + 1, text: el.textContent?.trim() ?? "" };
            });
            if (o.title) expect(t.text).toBe(o.title);
            expect(t.text).not.toBe("");
            if (scale === 1) expect(t.cut).toBe(false);
            await g.tap();
            const opened = await title(page).textContent();
            expect(opened?.trim().endsWith("Settings")).toBe(true);
            if (name === "Home") await expect(title(page)).toHaveText("History › Settings");
            await expect(gear(page)).toHaveCount(0); // below the root level there is none
          });
      });

test("Settings and deeper have no sheet-gear", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page);
  await tap(page, ["help", "d2"]);
  await expect(title(page)).toHaveText("Settings › Appearance");
  await expect(gear(page)).toHaveCount(0);
});

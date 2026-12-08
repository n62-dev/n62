// SPDX-License-Identifier: GPL-3.0-or-later
// R707: the bar names the unit view while it is open (docs/05 3.2, rule 3 "the current place is always on screen"): Home's tab,
// then one filled segment `Units` where an app's views stand; a tap on it is Esc; the word is dropped under 400 px (the glyph
// alone), the name stays for the screen reader. The bar's fit rule is statusfit.spec.ts's.
import { expect, test, type Page } from "@playwright/test";
import { hwOn, open, tap } from "./helpers.ts";

const SIZES = [[360, 740], [412, 839]] as const;
const seg = (page: Page) => page.getByTestId("unit-place");
const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const openView = async (page: Page): Promise<void> => {
  await tap(page, ["shift", "tmpl"]);
  await up(page);
};
const closed = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.n62.unitView === undefined);
  await expect(seg(page)).toHaveCount(0);
};

/** What is wrong with the segment's box in the bar ("" = nothing), and its fill. */
const fit = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-testid="bar"]') as HTMLElement;
    const hr = bar.getBoundingClientRect();
    const s = document.querySelector('[data-testid="unit-place"]') as HTMLElement;
    const r = s.getBoundingClientRect();
    const face = s.querySelector(".pface") as HTMLElement;
    const home = document.querySelector('[data-testid="tab-home"]')?.getBoundingClientRect();
    const slot = document.querySelector('[data-testid="tab-slot"]')?.getBoundingClientRect();
    const modes = document.querySelector('[data-testid="bar-modes"]')?.getBoundingClientRect();
    const nm = s.querySelector(".nm") as HTMLElement;
    return {
      over: bar.scrollWidth - bar.clientWidth,
      w: r.width, h: r.height, inside: r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5 && r.top >= hr.top - 0.5 && r.bottom <= hr.bottom + 0.5,
      after: r.left >= (slot?.right ?? 0) - 0.5,
      clearOfModes: r.right <= (modes?.left ?? 0) + 0.5,
      homeBox: home ? `${home.left.toFixed(1)},${home.width.toFixed(1)}` : "",
      fill: getComputedStyle(face).backgroundColor,
      word: nm.getBoundingClientRect().width > 0 ? nm.textContent : "",
      bar: hr.height,
    };
  });

for (const [width, height] of SIZES)
  test.describe(`at ${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => open(page, "engine=fake"));

    test(`(a) Shift + Tmpl names the view: Home's tile, then a filled "Units" segment inside the 28 px bar`, async ({ page }) => {
      await expect(seg(page)).toHaveCount(0);
      const before = await page.evaluate(() => ["tab-home", "tab-slot", "chip-angle", "menu-button"].map((id) => { const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); return `${r?.left.toFixed(1)},${r?.width.toFixed(1)}`; }));
      await openView(page);
      await expect(page.getByTestId("tab-home")).toHaveAttribute("aria-selected", "true");
      await expect(seg(page)).toBeVisible();
      const m = await fit(page);
      expect(m.bar).toBe(28);
      expect(m.over, "the bar does not overflow").toBeLessThanOrEqual(0);
      expect(m.inside).toBe(true);
      expect(m.after, "after the tabs").toBe(true);
      expect(m.clearOfModes, "clear of the modes").toBe(true);
      expect(m.w).toBeGreaterThanOrEqual(28);
      expect(m.h).toBeGreaterThanOrEqual(28);
      expect(m.fill, "a filled segment").not.toBe("rgba(0, 0, 0, 0)");
      expect(m.word, width < 400 ? "the glyph alone under 400 px" : "the word").toBe(width < 400 ? "" : "Units");
      const after = await page.evaluate(() => ["tab-home", "tab-slot", "chip-angle", "menu-button"].map((id) => { const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); return `${r?.left.toFixed(1)},${r?.width.toFixed(1)}`; }));
      expect(after, "the chips and tabs keep their places").toEqual(before);
    });

    test("(b) a tap on it closes the view as Esc does, and the bar is as before", async ({ page }) => {
      await tap(page, ["d7", "d2"]);
      await openView(page);
      await seg(page).tap();
      await closed(page);
      await expect(page.getByTestId("unit-view")).toBeHidden();
      expect(await page.evaluate(() => window.n62.entry.value)).toBe("72");
      await expect(page.locator('[data-key="d9"][data-pad]')).toHaveCount(0);
    });

    test("(c) its accessible name is `Units view. Tap to close.`", async ({ page }) => {
      await openView(page);
      await expect(seg(page)).toHaveAccessibleName("Units view. Tap to close.");
    });

    test("(d) it is gone when the view closes by Enter on the last slot, or by Esc", async ({ page }) => {
      await tap(page, ["d7", "d2"]);
      await openView(page);
      await tap(page, ["d9", "enter"]); // R349: the last slot, so Enter evaluates and the view stays
      await expect(seg(page)).toBeVisible();
      await tap(page, ["esc"]);
      await closed(page);
      await openView(page);
      await expect(seg(page)).toBeVisible();
      await tap(page, ["@home"]); // a key that changes place leaves first
      await closed(page);
    });

    test("(e) from CAS the view stands in Home: Home's tile, then Units; a tap closes it", async ({ page }) => {
      await tap(page, ["@cas"]);
      await expect(page.getByTestId("tab-slot")).toHaveAttribute("aria-selected", "true");
      await openView(page);
      await expect(page.getByTestId("tab-home")).toHaveAttribute("aria-selected", "true");
      await expect(seg(page)).toHaveAccessibleName("Units view. Tap to close.");
      const m = await fit(page);
      expect(m.inside && m.after && m.clearOfModes).toBe(true);
      await seg(page).tap();
      await closed(page);
    });

    test("with a hardware keyboard in use (the ⇧ α slot drawn) the segment still fits and nothing moves", async ({ page }) => {
      await hwOn(page);
      await openView(page);
      await hwOn(page);
      const m = await fit(page);
      expect(m.over).toBeLessThanOrEqual(0);
      expect(m.inside && m.after && m.clearOfModes).toBe(true);
    });

    test("the segment follows a ☰ or Settings sheet over the view and goes with the view", async ({ page }) => {
      await openView(page);
      await tap(page, ["@menu"]);
      await expect(seg(page)).toBeVisible();
      await tap(page, ["esc"]);
      await expect(seg(page)).toBeVisible();
      await tap(page, ["esc"]);
      await closed(page);
    });
  });

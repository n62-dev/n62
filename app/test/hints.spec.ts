// SPDX-License-Identifier: GPL-3.0-or-later
// R882 (the owner's list of 2026-11-22, point 15): one-time hints, and the fold hint first. The first tap on ⌄ dims the screen,
// rings the entry line and shows a hand that swipes down on it (views/hintHost.ts, docs/mockups/fold-hint.html); then the keypad
// folds, as the tap asked. Any touch or key ends it at once (the fold comes, the press does nothing else), Back too; under reduced
// motion nothing moves and the fold comes after 2.5 s. Shown once per device (`hintsSeen`); a first fold by the swipe marks it
// seen; Settings › Help and about › "Show tips and hints again" brings it back. `?tips=off` (every other spec) turns hints off,
// `&hints=on` turns them back on here.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, setFontScale, tap, touch } from "./helpers.ts";

const ON = "engine=fake&tips=off&hints=on";
const CHEV = '[data-testid="fold-chevron"]';
const LINE = '[data-testid="entry"]';
const HINT = '[data-testid="hint"][data-hint="fold.swipe"]';
const keys = (p: Page) => p.getByTestId("keys");
const isFolded = (p: Page, on: boolean) => expect(keys(p)).toHaveAttribute("data-folded", String(on));
const hint = (p: Page) => p.locator(HINT);

/** The Fold chunk is in and has read the seen list: the fold hint is due (state/hints.ts, the app's own module in the dev server). */
async function ready(p: Page, due = true): Promise<void> {
  await expect(keys(p)).toHaveAttribute("data-fold-ready", "true");
  await expect
    .poll(() =>
      p.evaluate(async () => {
        const url = "/src/state/hints.ts";
        return ((await import(/* @vite-ignore */ url)) as typeof import("../src/state/hints.ts")).hintDue("fold.swipe", true);
      }),
    )
    .toBe(due);
}

async function start(p: Page, query = ON): Promise<void> {
  await open(p, query);
  await ready(p);
}

for (const width of [412, 360]) {
  test.describe(`at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: width === 412 ? 915 : 740 });
    });

    test("(a) the first ⌄ tap shows the hint with its card; the keys stay up during it and fold when it ends, within 2 s", async ({ page }) => {
      await start(page);
      await page.locator(CHEV).tap();
      const t0 = Date.now();
      await expect(hint(page)).toBeVisible();
      await expect(hint(page).getByRole("status")).toContainText("Swipe down on the line to fold the keypad.");
      await expect(hint(page).getByRole("status")).toContainText("Swipe up, or tap ⌃, to bring the keys back.");
      await isFolded(page, false);
      await expect(hint(page)).toHaveCount(0, { timeout: 4000 });
      expect(Date.now() - t0).toBeLessThanOrEqual(2000 + 500); // (the hint's 1.7 s, and the test's own round trips)
      await isFolded(page, true);
      expect(await entryValue(page)).toBe("");
    });

    test("(b) a tap anywhere during the hint folds at once and does nothing else", async ({ page }) => {
      await start(page);
      await tap(page, ["d1", "enter"]);
      await expect(page.locator('[data-status="done"]')).toHaveCount(1);
      const k5 = (await page.locator('[data-key="d5"]').boundingBox())!;
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      await page.touchscreen.tap(k5.x + k5.width / 2, k5.y + k5.height / 2); // a key under the dim
      await expect(hint(page)).toHaveCount(0);
      await isFolded(page, true);
      await page.waitForTimeout(400);
      expect(await entryValue(page)).toBe("");
      await expect(page.locator('article.item[data-selected="true"]')).toHaveCount(0); // the history under the finger was not picked
      await page.getByTestId("fold-slice").tap(); // the keys come back as ever
      await isFolded(page, false);
    });

    test("(c) the second ⌄ tap folds at once, with no hint, and a reload shows none (stored)", async ({ page }) => {
      await start(page);
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      await expect(hint(page)).toHaveCount(0, { timeout: 4000 });
      await isFolded(page, true);
      await page.getByTestId("fold-slice").tap();
      await isFolded(page, false);
      await page.locator(CHEV).tap();
      await isFolded(page, true);
      await expect(hint(page)).toHaveCount(0);
      await open(page, ON);
      await ready(page, false);
      await page.locator(CHEV).tap();
      await isFolded(page, true);
      await expect(hint(page)).toHaveCount(0);
    });

    test("(d) a first fold by the swipe marks the hint seen: a later ⌄ tap shows nothing", async ({ page }) => {
      await start(page);
      const f = await touch(page, LINE);
      await f.move(0, 40, 4);
      await f.end();
      await isFolded(page, true);
      await expect(hint(page)).toHaveCount(0);
      await page.getByTestId("fold-slice").tap();
      await isFolded(page, false);
      await page.waitForTimeout(400); // past the swipe's double-tap time
      await page.locator(CHEV).tap();
      await isFolded(page, true);
      await expect(hint(page)).toHaveCount(0);
      await open(page, ON);
      await ready(page, false);
    });

    test("(e) under reduced motion nothing moves; the fold comes after 2.5 s, or at a tap", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await start(page);
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      expect(await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? "?"))).toEqual([]);
      await page.waitForTimeout(1900);
      await expect(hint(page)).toBeVisible(); // not the 1.7 s of the motion
      await isFolded(page, false);
      await expect(hint(page)).toHaveCount(0, { timeout: 2000 });
      await isFolded(page, true);
      // a tap ends the still pose too
      await page.getByTestId("fold-slice").tap();
      await isFolded(page, false);
      await page.evaluate(async () => {
        const url = "/src/state/hints.ts";
        ((await import(/* @vite-ignore */ url)) as typeof import("../src/state/hints.ts")).clearHints();
      });
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      await page.touchscreen.tap(20, 20);
      await expect(hint(page)).toHaveCount(0);
      await isFolded(page, true);
    });

    test("(f) Settings › Help and about › Show tips and hints again brings the hint back on the next ⌄ tap", async ({ page }) => {
      await start(page);
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      await page.touchscreen.tap(20, 20);
      await isFolded(page, true);
      await page.getByTestId("fold-slice").tap();
      await isFolded(page, false);
      await tap(page, ["help", "d8"]);
      const row = page.getByTestId("menu").locator('[data-id="tips"]');
      await expect(row).toContainText("Show tips and hints again");
      await row.tap();
      await expect(page.getByTestId("tips")).toBeVisible(); // the cards, as before
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("tips")).toHaveCount(0);
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
    });

    test("(g) with ?tips=off alone no hint ever shows", async ({ page }) => {
      await open(page);
      await ready(page, false); // the Fold chunk is in, and with tips=off it says no hint is due
      await page.waitForTimeout(500);
      await page.locator(CHEV).tap();
      await isFolded(page, true);
      await expect(hint(page)).toHaveCount(0);
      await page.getByTestId("fold-slice").tap();
      await page.locator(CHEV).tap();
      await isFolded(page, true);
      await expect(page.getByTestId("hint")).toHaveCount(0);
    });

    test("(h) Back during the hint ends it, and the fold happens", async ({ page }) => {
      await start(page);
      await page.locator(CHEV).tap();
      await expect(hint(page)).toBeVisible();
      await page.waitForTimeout(200); // its history entry is in
      await page.evaluate(() => history.back());
      await expect(hint(page)).toHaveCount(0);
      await isFolded(page, true);
      await page.waitForTimeout(300);
      await page.evaluate(() => history.back()); // the next Back is the fold's: the keys come back
      await isFolded(page, false);
    });
  });
}

test("(i) at font scale 2.0 and 360 × 740 the card fits on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page);
  await setFontScale(page, 2);
  await page.locator(CHEV).tap();
  const card = hint(page).getByRole("status");
  await expect(card).toBeVisible();
  const r = (await card.boundingBox())!;
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(360);
  expect(r.y + r.height).toBeLessThanOrEqual(740);
  expect(await card.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true); // nothing cut inside it either
});

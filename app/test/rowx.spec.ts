// SPDX-License-Identifier: GPL-3.0-or-later
// R834 (owner, 2026-11-20, his H1b): a small ✕ in the top right corner of each finished, error or cancelled history row deletes it
// (the sighted delete; the blind use ☰ Delete, R830; a swipe left still works). Its tap target is 28 × 28 px (docs/05 3.2's
// floor) inside the row, over the row's padding: it never covers the result's glyphs and never picks, copies or lights a part.
// A running row has none. TalkBack: the ✕ is aria-hidden and out of the focus order. Counted as `row.x` (R70). Values are
// derived (1+2 = 3, 2^200 = 1606938044258990275541962092341162602522202993782792835301376).
import { expect, test, type Page } from "@playwright/test";
import { finger } from "./core-lib.ts";
import { open, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const rows = (page: Page) => page.locator("article.item[data-status]");
const rowx = (page: Page) => rows(page).last().locator(".rowx");
const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);

async function ready(page: Page, width: number, query = "engine=fake"): Promise<void> {
  await page.setViewportSize({ width, height: width === 412 ? 815 : 740 });
  await open(page, query);
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
type Box = { x: number; y: number; width: number; height: number };
async function box(l: ReturnType<typeof rowx>): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error("no box");
  return b;
}
const overlap = (a: Box, b: Box, eps = 0.5): boolean =>
  a.x < b.x + b.width - eps && b.x < a.x + a.width - eps && a.y < b.y + b.height - eps && b.y < a.y + a.height - eps;

for (const width of [412, 360]) {
  test.describe(`${width} px`, () => {
    test("1+2: the row has a ✕ of at least 28 × 28 px inside the row, and the result's centre is not under it", async ({ page }) => {
      await ready(page, width);
      await tap(page, ["d1", "add", "d2", "enter"]);
      await done(page, 1);
      const x = await box(rowx(page));
      const row = await box(rows(page).last());
      expect(x.width).toBeGreaterThanOrEqual(28 - 0.5);
      expect(x.height).toBeGreaterThanOrEqual(28 - 0.5);
      expect(x.x).toBeGreaterThanOrEqual(row.x - 0.5);
      expect(x.y).toBeGreaterThanOrEqual(row.y - 0.5);
      expect(x.x + x.width).toBeLessThanOrEqual(row.x + row.width + 0.5);
      expect(x.y + x.height).toBeLessThanOrEqual(row.y + row.height + 0.5);
      const res = await box(rows(page).last().locator(".result"));
      const hit = await page.evaluate(({ px, py }) => document.elementFromPoint(px, py)?.closest(".rowx") !== null, { px: res.x + res.width / 2, py: res.y + res.height / 2 });
      expect(hit, "the result's glyph centre is the result, not the ✕").toBe(false);
      expect(overlap(x, res)).toBe(false);
    });

    test("a 1-character result: the ✕ and the result do not overlap", async ({ page }) => {
      await ready(page, width);
      await tap(page, ["d7", "enter"]);
      await done(page, 1);
      expect(overlap(await box(rowx(page)), await box(rows(page).last().locator(".result")))).toBe(false);
    });

    test("a long result (2^200, real engine): the ✕ and the result's text do not overlap, the result keeps its right edge", async ({ page }) => {
      await ready(page, width, "");
      await tap(page, ["d2", "pow", "d2", "d0", "d0", "enter"]);
      await done(page, 1);
      const res = rows(page).last().locator(".result");
      const r = await box(res);
      const row = await box(rows(page).last());
      expect(overlap(await box(rowx(page)), r)).toBe(false);
      // the result stays at the row's right padding (--sp-3 = 12 px), as before the ✕
      expect(row.x + row.width - (r.x + r.width)).toBeLessThanOrEqual(12.5);
    });

    test("a tap on ✕ deletes the row, the Undo notice shows, Undo restores it; nothing is copied, nothing is picked", async ({ page }) => {
      await ready(page, width);
      await page.evaluate(() => navigator.clipboard.writeText("before"));
      await tap(page, ["d1", "add", "d2", "enter"]);
      await done(page, 1);
      const x = await box(rowx(page));
      await page.touchscreen.tap(x.x + x.width / 2, x.y + x.height / 2);
      await expect(rows(page)).toHaveCount(0);
      await expect(page.getByTestId("undo-note")).toHaveText(/Row deleted/);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("before");
      await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
      await expect(page.getByTestId("notice")).toHaveCount(0);
      await page.waitForTimeout(250);
      await tap(page, ["undo"]);
      await expect(rows(page)).toHaveCount(1);
      await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    });
  });
}

test("the ✕ is aria-hidden and out of the focus order; the row's accessible name is unchanged", async ({ page }) => {
  await ready(page, 412);
  await tap(page, ["d1", "add", "d2", "enter"]);
  await done(page, 1);
  const x = rowx(page);
  await expect(x).toHaveAttribute("aria-hidden", "true");
  await expect(x).toHaveAttribute("tabindex", "-1");
  // the row's buttons by role: Recall and Insert only (the ✕ is hidden from the accessibility tree)
  await expect(rows(page).last().getByRole("button")).toHaveCount(2);
  expect(await x.textContent()).toBe("✕");
});

test("a running row and the Undo note have no ✕; a cancelled row has one", async ({ page }) => {
  await ready(page, 412, "engine=fake&delay=3000");
  await tap(page, ["d1", "add", "d2"]);
  await tap(page, ["enter"], { busyEnter: true });
  await expect(page.locator('article.item[data-status="pending"]')).toHaveCount(1);
  await expect(page.locator(".rowx")).toHaveCount(0);
  await page.locator("button.cancel").dispatchEvent("click");
  await expect(page.locator('article.item[data-status="cancelled"]')).toHaveCount(1);
  await expect(rowx(page)).toHaveCount(1);
});

test("the safe-start note row has no ✕", async ({ page }) => {
  await ready(page, 412);
  await page.evaluate(() => (window.n62.session as unknown as { note(text: string): void }).note("safe start"));
  await expect(page.getByTestId("safe-start")).toHaveCount(1);
  await expect(page.locator(".rowx")).toHaveCount(0);
});

test("the tap is counted: row.x is 1 after one tap on ✕", async ({ page }) => {
  await ready(page, 412);
  await tap(page, ["d1", "add", "d2", "enter"]);
  await done(page, 1);
  const x = await box(rowx(page));
  await page.touchscreen.tap(x.x + x.width / 2, x.y + x.height / 2);
  await expect(rows(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await window.n62.session.uses()).state.counts["row.x"])).toBe(1);
});

test("the tap is counted with the gesture chunk held back (R834f1): row.x is 1", async ({ page }) => {
  await page.route(/rowGesturesCode/, async (r) => {
    await new Promise((done) => setTimeout(done, 4000));
    await r.continue();
  });
  await ready(page, 412);
  await tap(page, ["d1", "add", "d2", "enter"]);
  await done(page, 1);
  await expect(rows(page).last()).not.toHaveAttribute("data-gestures", "");
  const x = await box(rowx(page));
  await page.touchscreen.tap(x.x + x.width / 2, x.y + x.height / 2);
  await expect(rows(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await window.n62.session.uses()).state.counts["row.x"])).toBe(1);
});

test("with the gesture chunk in, one tap on ✕ is counted once (R834f1): row.x is 1, not 2", async ({ page }) => {
  await ready(page, 412);
  await tap(page, ["d1", "add", "d2", "enter"]);
  await done(page, 1);
  await expect(rows(page).last()).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  const x = await box(rowx(page));
  await page.touchscreen.tap(x.x + x.width / 2, x.y + x.height / 2);
  await expect(rows(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await page.evaluate(async () => (await window.n62.session.uses()).state.counts["row.x"])).toBe(1);
});

test("a hold on ✕ is the row's hold: nothing is deleted, copied or picked; a swipe left starting on ✕ deletes the row", async ({ page }) => {
  await ready(page, 412);
  await page.evaluate(() => navigator.clipboard.writeText("before"));
  await tap(page, ["d1", "add", "d2", "enter"]);
  await done(page, 1);
  await expect(rows(page).last()).toHaveAttribute("data-gestures", "", { timeout: 15_000 });
  await finger(page, "article.item .rowx", { ms: 700 });
  await page.waitForTimeout(450);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("before");
  const width = (await box(rows(page).last())).width;
  await finger(page, "article.item .rowx", { dx: -0.6 * width, steps: 10, still: 120 });
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("undo-note")).toHaveText(/Row deleted/);
});

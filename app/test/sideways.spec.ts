// SPDX-License-Identifier: GPL-3.0-or-later
// R1089 (F633, docs/05 3.9): a phone's browser tab held sideways (under 600 px tall, so not the wide layout) scrolls the
// column: line and history above, the bar and the keypad below. Nothing is cut, and a finger gets back up.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, touch } from "./helpers.ts";

const app = (p: Page) => p.locator("main.app");
const scrollTop = (p: Page): Promise<number> => app(p).evaluate((el) => el.scrollTop);
const overflow = (p: Page): Promise<number> => app(p).evaluate((el) => el.scrollHeight - el.clientHeight);
const line = (p: Page) => p.getByTestId("entry");
const lastRow = (p: Page) => p.locator('[data-testid="result"]').last();

/** One finger from the point (x, y), dy px up or down, lifted at rest (no fling). */
async function drag(p: Page, x: number, y: number, dy: number): Promise<void> {
  const cdp = await p.context().newCDPSession(p);
  const at = (type: string, py?: number): Promise<unknown> =>
    cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: py === undefined ? [] : [{ x, y: py }] });
  await at("touchStart", y);
  for (let i = 1; i <= 8; i++) await at("touchMove", y + (dy * i) / 8);
  await p.waitForTimeout(120);
  await at("touchEnd");
  await cdp.detach();
}

for (const [width, height] of [[915, 412], [844, 390]] as const) {
  test.describe(`a phone tab held sideways, ${width} × ${height}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, "");
    });

    test("the line, the last history row and every key scroll into view and take a tap; Enter shows the answer", async ({ page }) => {
      await tap(page, ["d1", "add", "d2", "enter"]);
      await expect(lastRow(page).locator(".result")).toHaveText("3");
      await expect(lastRow(page).locator(".result")).toBeInViewport({ ratio: 1 });
      await expect(line(page)).toBeInViewport({ ratio: 1 });
      const ids = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-key]")].map((el) => el.dataset["key"] ?? ""));
      expect(ids.length).toBeGreaterThan(40);
      for (const id of ids) {
        const key = page.locator(`[data-key="${id}"]`);
        await key.tap({ trial: true, timeout: 3000 }); // scrolls to it; fails when something else takes the touch
        await expect(key).toBeInViewport({ ratio: 0.98 }); // (sub-pixel row heights)
      }
      for (const target of [line(page), lastRow(page)]) {
        await target.tap({ trial: true, timeout: 3000 });
        await expect(target).toBeInViewport({ ratio: 1 });
      }
    });

    test("a finger scrolls down on the history and back up on the bar, also at the bottom", async ({ page }) => {
      expect(await scrollTop(page)).toBe(0);
      const max = await overflow(page);
      expect(max).toBeGreaterThan(0);
      await drag(page, width / 2, 100, -90); // on the history
      await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
      for (let i = 0; i < 6; i++) await drag(page, 20, 300, -90); // in the margin beside the column
      await expect.poll(() => scrollTop(page)).toBeGreaterThanOrEqual(max - 1);
      await expect(page.locator('[data-key="enter"]')).toBeInViewport({ ratio: 1 });
      const bar = await page.getByTestId("bar").boundingBox(); // stuck at the top: a handle the keys below cannot cover
      expect(bar?.y).toBeGreaterThanOrEqual(-0.5);
      await expect(page.getByTestId("bar")).toBeInViewport({ ratio: 1 });
      for (let i = 0; i < 6; i++) await drag(page, width / 2, (bar?.y ?? 0) + (bar?.height ?? 0) / 2, 120);
      await expect.poll(() => scrollTop(page)).toBe(0);
      await expect(line(page)).toBeInViewport({ ratio: 1 });
    });

    test("keys tapped below stay under the finger while the line takes them; Enter goes back up to the answer", async ({ page }) => {
      await app(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
      const at = await scrollTop(page);
      expect(at).toBeGreaterThan(0);
      for (const [i, id] of ["d1", "add", "d2"].entries()) {
        await page.locator(`[data-key="${id}"]`).tap({ trial: true }); // (in view already, but for the sticky bar)
        const before = await scrollTop(page);
        const box = await page.locator(`[data-key="${id}"]`).boundingBox();
        await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
        await expect.poll(() => page.evaluate(() => window.n62.entry.value.length)).toBe(i + 1);
        expect(await scrollTop(page), id).toBe(before);
      }
      await tap(page, ["enter"]);
      await expect.poll(() => scrollTop(page)).toBe(0);
      await expect(lastRow(page).locator(".result")).toHaveText("3");
      await expect(lastRow(page).locator(".result")).toBeInViewport({ ratio: 1 });
    });

    test("a sheet opened from a key below comes into view; a flick on a key still types its layer", async ({ page }) => {
      await app(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
      expect(await scrollTop(page)).toBeGreaterThan(0);
      await tap(page, ["math"]); // Find: its key is in view down there, the sheet's place is not
      const find = page.getByTestId("find");
      await expect(find).toBeInViewport({ ratio: 0.9 });
      await tap(page, ["esc"]);
      await expect(find).toHaveCount(0);
      await page.locator('[data-key="d7"]').tap({ trial: true });
      const at = await scrollTop(page);
      const f = await touch(page, "d7");
      await f.move(0, 30, 4);
      await f.end();
      await expect.poll(() => page.evaluate(() => window.n62.entry.value)).not.toBe("");
      expect(await scrollTop(page)).toBe(at);
    });
  });
}

for (const [width, height] of [[412, 915], [800, 1340], [1340, 800]] as const)
  test(`control: at ${width} × ${height} the column does not scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    expect(await overflow(page)).toBe(0);
    expect(await app(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe("visible");
  });

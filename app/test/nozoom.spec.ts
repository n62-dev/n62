// SPDX-License-Identifier: GPL-3.0-or-later
// R1116: an iPhone does not zoom the page by a pinch or a double tap. iOS ignores the viewport's user-scalable=no, so
// where `ongesturestart` exists (WebKit) the gestures and a two-finger touchmove are cancelled (input/noZoom.ts), and
// touch-action takes the double-tap zoom away everywhere. Chromium has no gesture events: the property is put on the
// window here, and the events are made by hand. The iPhone is the real test (R225's check, points 3 and 4).
import { expect, test, type Page } from "@playwright/test";
import { open, setFontScale, tap, entryValue } from "./helpers.ts";

const webkit = async (page: Page): Promise<void> => void (await page.addInitScript(() => void Object.defineProperty(window, "ongesturestart", { value: null, writable: true, configurable: true })));

/** Is a cancelable event of this type, dispatched on the page, cancelled? `scale` is WebKit's touch event field. */
const prevented = (page: Page, type: string, scale?: number): Promise<boolean> =>
  page.evaluate(
    ([type, scale]) => {
      const e = new Event(type as string, { bubbles: true, cancelable: true });
      if (scale !== null) Object.defineProperty(e, "scale", { value: scale });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    },
    [type, scale ?? null] as const,
  );

/** The guard's chunk is in (it loads when the browser is idle). */
const guarded = (page: Page): Promise<void> => expect.poll(() => prevented(page, "gesturestart")).toBe(true);

test("with ongesturestart, a gesture and a two-finger touchmove are cancelled; a one-finger touchmove is not", async ({ page }) => {
  await webkit(page);
  await open(page);
  await guarded(page);
  expect(await prevented(page, "gesturechange")).toBe(true);
  expect(await prevented(page, "touchmove", 1.2)).toBe(true);
  expect(await prevented(page, "touchmove", 0.8)).toBe(true);
  expect(await prevented(page, "touchmove", 1)).toBe(false); // lists scroll
  expect(await prevented(page, "touchmove")).toBe(false);
});

test("control: without ongesturestart no page-wide touchmove listener is added", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { pageTouchmoves: seen });
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, f: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
      if (type === "touchmove" && (this === window || this === document || this === document.documentElement || this === document.body)) seen.push(String(f));
      add.call(this, type, f, o);
    };
  });
  await open(page);
  await page.waitForTimeout(1500); // past the idle loads
  expect(await page.evaluate(() => (window as unknown as { pageTouchmoves: string[] }).pageTouchmoves)).toEqual([]);
  expect(await prevented(page, "gesturestart")).toBe(false);
  expect(await prevented(page, "touchmove", 1.2)).toBe(false);
});

/** The tappable controls on screen that keep the double-tap zoom. The browser intersects touch-action up the tree, but
 *  WebKit starts again at `auto` at every scroller (overflow auto or scroll): only a value on the control, on an
 *  ancestor up to the nearest scroller, or on that scroller counts (R1116 audit). */
const zooming = (page: Page): Promise<{ checked: number; bad: string[] }> =>
  page.evaluate(() => {
    const sel = 'button, input, select, textarea, label, summary, a[href], [role^="menuitem"], [role="button"], [role="tab"], [role="switch"], [tabindex], [data-testid="bar"]';
    const scrolls = (s: CSSStyleDeclaration): boolean => [s.overflowX, s.overflowY].some((o) => o === "auto" || o === "scroll");
    const bad: string[] = [];
    let checked = 0;
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (!el.checkVisibility()) continue;
      checked++;
      let at: Element | null = el;
      let covered = false;
      while (at && !covered) {
        const style = getComputedStyle(at);
        covered = style.touchAction !== "auto";
        at = scrolls(style) ? null : at.parentElement;
      }
      if (!covered) bad.push(`${el.tagName.toLowerCase()}.${el.className} ${el.dataset["testid"] ?? el.textContent?.trim().slice(0, 20)}`);
    }
    return { checked, bad };
  });

const check = async (page: Page, screen: string): Promise<void> => {
  const r = await zooming(page);
  expect(r.checked, screen).toBeGreaterThan(5);
  expect.soft(r.bad, screen).toEqual([]);
};

test("every tappable control has a touch-action without a double-tap zoom: start screen, Apps, Find, Settings", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page);
  await check(page, "start");
  await tap(page, ["@place"]);
  await expect(page.getByTestId("apps")).toBeVisible();
  await check(page, "Apps");
  await page.evaluate(() => history.back());
  await expect(page.getByTestId("apps")).toHaveCount(0);
  await tap(page, ["math"]);
  await expect(page.getByTestId("find")).toBeVisible();
  await check(page, "Find");
  await page.evaluate(() => history.back());
  await expect(page.getByTestId("find")).toHaveCount(0);
  await tap(page, ["help", "d3"]);
  await expect(page.getByTestId("menu")).toBeVisible();
  await check(page, "Settings");
});

test("the same for a running history row and for the slots of an app (scrollers of their own)", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "engine=fake&delay=3000");
  await tap(page, ["d1", "add", "d2"]);
  await tap(page, ["enter"], { busyEnter: true });
  await expect(page.locator('article.item[data-status="pending"]')).toHaveCount(1);
  await check(page, "pending row");
  await expect(page.locator('article.item[data-status="pending"]')).toHaveCount(1); // checked while it still ran
  await expect(page.locator('article.item[data-status="done"]')).toHaveCount(1, { timeout: 10_000 });
  await tap(page, ["@symb"]);
  await expect(page.locator('[data-slot="0"]')).toBeVisible();
  await check(page, "Symb slots");
});

test("control: with the guard on, keys still type and the font scale still works", async ({ page }) => {
  await webkit(page);
  await open(page);
  await guarded(page);
  await tap(page, ["d4", "d2"]);
  expect(await entryValue(page)).toBe("42");
  const size = (): Promise<number> => page.locator('[data-key="d4"] .main').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const before = await size();
  await setFontScale(page, 1.5);
  await expect.poll(size).toBeGreaterThan(before);
});

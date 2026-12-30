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

/** The tappable controls on screen that keep the double-tap zoom: neither they nor an ancestor has a touch-action
 *  (the browser takes the intersection up the tree, so one ancestor's is enough). */
const zooming = (page: Page): Promise<{ checked: number; bad: string[] }> =>
  page.evaluate(() => {
    const sel = 'button, input, select, textarea, label, summary, a[href], [role^="menuitem"], [role="button"], [role="tab"], [role="switch"], [tabindex], [data-testid="bar"]';
    const bad: string[] = [];
    let checked = 0;
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (!el.checkVisibility()) continue;
      checked++;
      let at: Element | null = el;
      while (at && getComputedStyle(at).touchAction === "auto") at = at.parentElement;
      if (!at) bad.push(`${el.tagName.toLowerCase()}.${el.className} ${el.dataset["testid"] ?? el.textContent?.trim().slice(0, 20)}`);
    }
    return { checked, bad };
  });

test("every tappable control has a touch-action without a double-tap zoom: start screen, Apps, Find, Settings", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page);
  const check = async (screen: string): Promise<void> => {
    const r = await zooming(page);
    expect(r.checked, screen).toBeGreaterThan(5);
    expect(r.bad, screen).toEqual([]);
  };
  await check("start");
  await tap(page, ["@place"]);
  await expect(page.getByTestId("apps")).toBeVisible();
  await check("Apps");
  await page.evaluate(() => history.back());
  await expect(page.getByTestId("apps")).toHaveCount(0);
  await tap(page, ["math"]);
  await expect(page.getByTestId("find")).toBeVisible();
  await check("Find");
  await page.evaluate(() => history.back());
  await expect(page.getByTestId("find")).toHaveCount(0);
  await tap(page, ["help", "d3"]);
  await expect(page.getByTestId("menu")).toBeVisible();
  await check("Settings");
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

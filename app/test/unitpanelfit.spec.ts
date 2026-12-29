// SPDX-License-Identifier: GPL-3.0-or-later
// R1106 (L-S2-1): the unit view's panel never covers the app bar. It is capped to its space and scrolls between the line and
// the ← → Check row; a σ result breaks between its numbers only. On phase-1 the panel ran over the bar at 360 × 640 (and,
// with σ, at 360 × 740), where a tap on the middle of → Check switched RAD to DEG. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { open, setFontScale, unitsKey, flick } from "./helpers.ts";

const LINES = { "1/3 × 2": "\\frac{1}{3}\\times2", "G × 2": "\\const{G}{G}\\times2" } as const;
const BUTTONS = ["unit-prev", "unit-next", "unit-check"] as const;

async function evaluated(page: Page, latex: string, size: { width: number; height: number }, scale = 1): Promise<void> {
  await page.setViewportSize(size);
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  if (scale !== 1) await setFontScale(page, scale);
  await page.evaluate((l) => window.n62.entry.set(l, {}), latex);
  await unitsKey(page);
  await flick(page, "enter", "up");
  await expect(page.getByTestId("unit-result")).toBeVisible();
}

const angle = (page: Page): Promise<string> => page.evaluate(() => window.n62.session.settings.angle);

/** The active slot's caret is inside the line's box. */
const caretSeen = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const c = window.n62.unitView?.field.shadowRoot?.querySelector(".pas-caret")?.getBoundingClientRect();
    const f = document.querySelector("[data-testid=unit-view] .formula")!.getBoundingClientRect();
    return !!c && c.top >= f.top - 1 && c.bottom <= f.bottom + 1;
  });

/** ← → Check: the element at each one's middle is that button, the line's first line is on screen and nothing reaches the
 *  bar; a tap on → Check's middle leaves the angle mode as it was. */
async function fits(page: Page): Promise<void> {
  const at = await page.evaluate((ids) => {
    const middle = (id: string) => {
      const b = document.querySelector(`[data-testid='${id}']`)!;
      const r = b.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      return { id, x, y, own: b.contains(document.elementFromPoint(x, y)) };
    };
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { buttons: ids.map(middle), line: box("[data-testid=unit-view] .formula"), view: box("[data-testid=unit-view]"), bar: box(".bar"), height: innerHeight };
  }, BUTTONS);
  expect(at.buttons.filter((b) => !b.own).map((b) => b.id), "the element at each button's middle is that button").toEqual([]);
  // the wide layout has the bar beside the column, not under it
  const under = at.bar.left < at.view.right ? at.bar.top : at.height;
  expect(at.line.top, "the line's first line is on screen").toBeGreaterThanOrEqual(0);
  expect(at.line.bottom).toBeLessThanOrEqual(under + 0.5);
  expect(at.view.top, "the panel's top").toBeGreaterThanOrEqual(-0.5);
  expect(at.view.bottom, "the panel ends above the bar").toBeLessThanOrEqual(under + 0.5);
  // the line's first line: its box is a field's height at least, and the active slot is in it (a tall formula scrolls)
  await expect.poll(() => caretSeen(page), { message: "the active slot is in view" }).toBe(true);
  const was = await angle(page);
  const check = at.buttons[2]!;
  await page.touchscreen.tap(check.x, check.y);
  await expect(page.getByTestId("unit-check")).toHaveText("✕ Check");
  expect(await angle(page), "the angle mode").toBe(was);
}

/** The value line's words (split at plain spaces: digit groups are thin spaces) that stand on more than one line. */
const brokenNumbers = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const walk = document.createTreeWalker(document.querySelector("[data-testid=unit-result] .value")!, NodeFilter.SHOW_TEXT);
    const chars: { c: string; y: number }[] = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent ?? "";
      for (let i = 0; i < t.length; i++) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const b = r.getClientRects()[0];
        chars.push({ c: t[i]!, y: b ? Math.round(b.top + b.height / 2) : -1 });
      }
    }
    const words: (typeof chars)[] = [[]];
    for (const ch of chars) ch.c === " " ? words.push([]) : words.at(-1)!.push(ch);
    const lines = (w: typeof chars) => w.filter((c) => c.c !== "⚠" && /[0-9]/.test(c.c)).map((c) => c.y);
    return words.filter((w) => Math.max(...lines(w)) - Math.min(...lines(w)) > 4).map((w) => w.map((c) => c.c).join(""));
  });

for (const size of [{ width: 360, height: 640 }, { width: 360, height: 740 }])
  for (const [name, latex] of Object.entries(LINES))
    test(`${name} at ${size.width} × ${size.height}: the panel stays above the bar, ← → Check are hit, numbers are whole`, async ({ page }) => {
      await evaluated(page, latex, size);
      if (name === "G × 2") expect(await brokenNumbers(page)).toEqual([]);
      await fits(page);
    });

for (const [name, size, scale] of [
  ["393 × 851", { width: 393, height: 851 }, 1],
  ["a tablet", { width: 800, height: 1280 }, 1],
  ["a wide tablet", { width: 1280, height: 800 }, 1],
  ["text scale 1.5", { width: 393, height: 851 }, 1.5],
  ["split screen", { width: 600, height: 480 }, 1],
] as const)
  for (const [line, latex] of Object.entries(LINES))
    test(`control, ${name}: ${line}`, async ({ page }) => {
      // split screen: the window shrinks with the result up; the column scrolls then (R1089), so the panel is looked at with its end in view
      await evaluated(page, latex, name === "split screen" ? { width: 393, height: 851 } : size, scale);
      await page.setViewportSize(size);
      await page.getByTestId("unit-check").scrollIntoViewIfNeeded();
      if (line === "G × 2") expect(await brokenNumbers(page)).toEqual([]); // (without σ a long number may wrap, R158)
      await fits(page);
    });

// a number wider than the whole line wraps inside its own box: cut off at the panel's edge it would read as a smaller one
for (const [name, size, scale] of [
  ["393 × 851, text scale 1.5", { width: 393, height: 851 }, 1.5],
  ["360 × 640", { width: 360, height: 640 }, 1],
] as const)
  test(`a σ result wider than the line wraps, none of it is cut off (${name})`, async ({ page }) => {
    await evaluated(page, "314159265359000000000000000000\\pm3", size, scale);
    const at = await page.evaluate(() => {
      const below = document.querySelector("[data-testid=unit-view] .below")!;
      const value = below.querySelector(".result .value")!;
      // the right end of the digit furthest to the right: a cut one stands past the panel's edge
      const walk = document.createTreeWalker(value, NodeFilter.SHOW_TEXT);
      let right = 0, digits = "";
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        for (const [i, c] of [...(n.textContent ?? "")].entries()) {
          if (!/[0-9]/.test(c)) continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          right = Math.max(right, r.getBoundingClientRect().right);
          digits += c;
        }
      return { digits, right, edge: below.getBoundingClientRect().right, over: below.scrollWidth - below.clientWidth };
    });
    expect(at.digits, "the number is drawn in full").toContain("314159265359000000000000000000");
    expect(at.over, "nothing to pan to sideways").toBeLessThanOrEqual(0);
    expect(at.right, "the last digit is inside the panel").toBeLessThanOrEqual(at.edge + 0.5);
  });

/** A finger's drag from `from` up by `dy`. */
async function dragUp(page: Page, from: { x: number; y: number }, dy: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, y?: number) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
  await send("touchStart", from.y);
  for (let i = 1; i <= 6; i++) await send("touchMove", from.y - (dy * i) / 6);
  await send("touchEnd");
  await cdp.detach();
}

test("the capped panel scrolls under a finger, and the drag folds no keys", async ({ page }) => {
  await evaluated(page, LINES["G × 2"], { width: 360, height: 640 });
  const below = page.locator("[data-testid=unit-view] .below");
  const scroll = () => below.evaluate((e) => e.scrollTop);
  expect(await below.evaluate((e) => e.scrollHeight - e.clientHeight), "there is more below").toBeGreaterThan(10);
  expect(await scroll()).toBe(0);
  const b = (await below.boundingBox())!;
  // down first: a swipe down on the line folds the keys (R53); on the panel's scroller it must not
  await dragUp(page, { x: b.x + 40, y: b.y + 8 }, -b.height);
  await expect(page.getByTestId("folded-bar")).toHaveCount(0);
  await dragUp(page, { x: b.x + 40, y: b.y + b.height - 4 }, b.height);
  await expect.poll(scroll).toBeGreaterThan(5);
  await expect(page.getByTestId("folded-bar")).toHaveCount(0);
});

test("a formula taller than its room scrolls to the slot ← and → step to", async ({ page }) => {
  await evaluated(page, LINES["1/3 × 2"], { width: 360, height: 640 });
  const formula = page.locator("[data-testid=unit-view] .formula");
  expect(await formula.evaluate((e) => e.scrollHeight - e.clientHeight), "the fraction does not fit").toBeGreaterThan(10);
  for (const step of ["unit-prev", "unit-prev", "unit-next", "unit-next"]) {
    // by place: a dead one (at an end) is aria-disabled, which a locator's tap would wait on
    const b = (await page.getByTestId(step).boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect.poll(() => caretSeen(page), { message: `after ${step}` }).toBe(true);
  }
});

test("▼ to the alternatives row brings it into the capped panel's view", async ({ page }) => {
  await evaluated(page, LINES["G × 2"], { width: 360, height: 640 });
  await page.locator('[data-key="down"]').tap();
  await expect(page.locator("[data-testid=unit-view] .alt[data-focus]")).toHaveCount(1);
  await expect
    .poll(() => page.locator("[data-testid=unit-view] .alt[data-focus]").evaluate((a) => {
      const r = a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }))
    .toBe(true);
});

// R1106f1: a σ result whose value needs a second line for its ± part is seen whole, without a scroll
for (const [name, latex] of Object.entries({ "G × 2": LINES["G × 2"], "G × 2 over 3": "\\frac{\\const{G}{G}\\times2}{3}" }))
  test(`${name} at 360 × 640: every number of the result is in view without a scroll`, async ({ page }) => {
    await evaluated(page, latex, { width: 360, height: 640 });
    const at = await page.evaluate(() => {
      const below = document.querySelector("[data-testid=unit-view] .below")!;
      const b = below.getBoundingClientRect();
      const nums = [...below.querySelectorAll(".result .num")].map((n) => n.getBoundingClientRect());
      return { scroll: below.scrollTop, count: nums.length, out: nums.filter((r) => r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5).map((r) => [r.top, r.bottom, b.top, b.bottom]) };
    });
    expect(at.count, "the value and σ").toBeGreaterThanOrEqual(2);
    expect(at.scroll).toBe(0);
    expect(at.out, "numbers cut by .below's box").toEqual([]);
    await fits(page);
  });

// SPDX-License-Identifier: GPL-3.0-or-later
// R15c4 (decisions.md "R15c" point 7): the first-start tips. A one-time overlay over the app, in its own lazy chunk: it
// dims the screen, rings the place name and ☰, and says what each opens (R706: those two cards at the first start, all seven
// from Settings; the other five come at their moment, tipsinplace.spec.ts). Any tap or key closes it and does nothing else;
// Android back closes it. It is shown once (the flag is in the kv store), and Settings › Help and about shows it again.
// `open` adds tips=off to every other test; `tips=on` keeps the default.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, setFontScale, tap } from "./helpers.ts";

const tips = (page: Page) => page.getByTestId("tips");
const ON = "engine=fake&tips=on";
const TIPS_CHUNK = /tipsHost/;

/** The stored flag, read from IndexedDB as the app wrote it. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const req = indexedDB.open("n62", 1);
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("kv")) return resolve(null);
          const g = db.transaction("kv", "readonly").objectStore("kv").get("tipsSeen");
          g.onsuccess = () => resolve(g.result ?? null);
          g.onerror = () => resolve(null);
        };
      }),
  );

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a fresh profile shows the tips; a reload does not", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  await expect(tips(page)).toContainText("Tap ⊞▾ for your apps. Home stays; a second tap on CAS puts another app in its place");
  await expect(tips(page)).toContainText("Tap ☰ for Delete, Share, Export and Settings ›");
  await expect(tips(page).locator(".tip")).toHaveCount(2); // R706: the other five come at their moment (tipsinplace.spec.ts)
  await expect(tips(page).locator(".tip .n")).toHaveCount(2); // R171: only the two ringed cards carry a number
  await expect(page.getByTestId("tips-got-it")).toHaveText("Got it");
  await page.getByTestId("tips-got-it").tap();
  await expect(tips(page)).toHaveCount(0);
  await expect.poll(() => stored(page)).not.toBeNull();
  await open(page, ON);
  await page.waitForTimeout(1500); // the first start showed it by now
  await expect(tips(page)).toHaveCount(0);
});

test("the tips are shown once even if they are not closed before a reload", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  await expect.poll(() => stored(page)).not.toBeNull();
  await open(page, ON);
  await page.waitForTimeout(1500);
  await expect(tips(page)).toHaveCount(0);
});

test("the rings sit on the place name and ☰, measured from their boxes", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  for (const [ring, target] of [["tips-ring-place", "place"], ["tips-ring-menu", "menu-button"]] as const) {
    const r = (await page.getByTestId(ring).boundingBox())!;
    const b = (await page.getByTestId(target).boundingBox())!;
    // (a ring is kept 2 px inside the screen, so it may start up to 2 px inside the control's box)
    expect(r.x, ring).toBeLessThanOrEqual(b.x + 2);
    expect(r.x + r.width, ring).toBeGreaterThanOrEqual(b.x + b.width - 2);
    expect(r.width, ring).toBeLessThanOrEqual(b.width + 16);
    expect(r.height, ring).toBeLessThanOrEqual(b.height + 16);
  }
});

// R113: the rings are centred on the controls' visible content (the tile and name, the ☰ glyph), not on their padded
// boxes, and none reaches past the bar (R722: on the keys) by more than the padding (at 360 × 780, the phone check's width).
test("each ring is centred on its control's content and stays within the bar's padding", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  const status = (await page.getByTestId("bar").boundingBox())!;
  for (const [ring, target] of [["tips-ring-place", "place"], ["tips-ring-menu", "menu-button"]] as const) {
    const r = (await page.getByTestId(ring).boundingBox())!;
    const c = await page.getByTestId(target).evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const b = range.getBoundingClientRect();
      return { mid: b.top + b.height / 2, h: b.height };
    });
    expect(c.h, target).toBeGreaterThan(0);
    expect(Math.abs(r.y + r.height / 2 - c.mid), `${ring}: centre`).toBeLessThanOrEqual(1);
    expect(r.y + r.height, `${ring}: bottom`).toBeLessThanOrEqual(status.y + status.height + 4);
    expect(r.y, `${ring}: top`).toBeGreaterThanOrEqual(status.y - 4);
  }
});

// R171, R352: seven cards and Got it fit the small phone at the largest font scale: none cut by the screen's edges (R290: and the
// big phone at the same scale).
for (const [w, h] of [[360, 740], [412, 915]] as const) {
  test(`at ${w} × ${h} and font scale 2.0 every card and Got it lie inside the viewport`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, "engine=fake&tips=off");
    await setFontScale(page, 2);
    await tap(page, ["help", "d8"]);
    await page.getByTestId("menu").locator('[data-id="tips"]').tap();
    await expect(tips(page)).toBeVisible();
    const boxes = [...(await page.locator(".tips .tip").all()), page.getByTestId("tips-got-it")];
    expect(boxes.length).toBe(8);
    for (const [i, b] of boxes.entries()) {
      const r = (await b.boundingBox())!;
      expect(r.x, `box ${i}: left`).toBeGreaterThanOrEqual(0);
      expect(r.y, `box ${i}: top`).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, `box ${i}: right`).toBeLessThanOrEqual(w);
      expect(r.y + r.height, `box ${i}: bottom`).toBeLessThanOrEqual(h);
    }
  });
}

test("a key press only closes the tips; so does a tap on the keypad, and Android back", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  await page.keyboard.press("5");
  await expect(tips(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
  expect(await page.evaluate(() => window.n62.session.taps.counts.presses)).toBe(0);
  await page.evaluate(() => window.n62.entry.ready);
  // the Settings row shows them again (below); a tap on a key under the overlay closes it and presses nothing
  await tap(page, ["help", "d8"]);
  await page.getByTestId("menu").locator('[data-id="tips"]').tap();
  await expect(tips(page)).toBeVisible();
  await page.mouse.click(206, 700); // the keypad is under the overlay
  await expect(tips(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["help", "d8"]);
  await page.getByTestId("menu").locator('[data-id="tips"]').tap();
  await expect(tips(page)).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(tips(page)).toHaveCount(0);
  await tap(page, ["d4", "d2"]);
  expect(await entryValue(page)).toBe("42");
});

test("Settings › Help and about: its first row shows the tips again, after they were seen", async ({ page }) => {
  await open(page); // tips=off: nothing shown
  await page.waitForTimeout(500);
  await expect(tips(page)).toHaveCount(0);
  await tap(page, ["help", "d8"]);
  const rows = page.getByTestId("menu").getByRole("menuitem");
  await expect(rows.first()).toHaveAttribute("data-id", "tips");
  await expect(rows.first()).toContainText("Show tips and hints again"); // (R882: the hints too, hints.spec.ts)
  await rows.first().tap();
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await expect(tips(page)).toBeVisible();
  // all seven cards, as before R706 (the two of the first start and the five that come at their moment)
  await expect(tips(page).locator(".tip")).toHaveCount(7);
  await expect(tips(page)).toContainText("Tap ⊞▾ for your apps. Home stays; a second tap on CAS puts another app in its place");
  await expect(tips(page)).toContainText("Tap ☰ for Delete, Share, Export and Settings ›");
  await expect(tips(page)).toContainText("On a history row, tap the input or the result to pick it, hold to copy and swipe left to delete");
  await expect(tips(page)).toContainText("Tap ⌄ on the bar or swipe down on the line to fold the keypad");
  await expect(tips(page)).toContainText("On the line, drag to scroll and hold to select a term. Select and Deselect grow and shrink it");
  await expect(tips(page)).toContainText("= exact. ≈ rounded, every digit shown is right. ⚠ could not be checked.");
  await expect(tips(page)).toContainText("Units: type the numbers, then Shift + Units (Tmpl). A unit after each number; → Check checks the result against a unit");
  await page.keyboard.press("Escape");
  await expect(tips(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
});

test("the overlay's code is its own chunk: not fetched with tips=off, fetched after the start when they show", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  await open(page); // tips=off
  await page.waitForTimeout(1500);
  expect(urls.filter((u) => TIPS_CHUNK.test(u))).toEqual([]);
  const fresh = await page.context().newPage();
  const more: string[] = [];
  fresh.on("request", (r) => more.push(r.url()));
  await fresh.goto("/?engine=fake&tips=on");
  await expect(fresh.getByTestId("tips")).toBeVisible();
  expect(more.filter((u) => TIPS_CHUNK.test(u)).length).toBeGreaterThan(0);
});

test("it follows prefers-reduced-motion", async ({ page }) => {
  await open(page, ON);
  await expect(tips(page)).toBeVisible();
  expect(await tips(page).evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
});

// R266: the tips are skipped for a start in which a key was pressed (R8: nothing typed is lost). The idle callbacks are
// held back 1.5 s here, so the keys land inside the window before the tips would show.
const slowIdle = (page: Page) =>
  page.addInitScript(() => {
    const idle = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (cb, o) => setTimeout(() => idle(cb, o), 1500) as unknown as number;
  });

test("R266: keys pressed before the tips would show: no tips, the line holds them, the flag is not set", async ({ page }) => {
  await slowIdle(page);
  await page.goto("/?engine=fake&tips=on");
  await page.locator('[data-key="d2"]').waitFor();
  await tap(page, ["d2", "d3"]);
  await page.waitForFunction(() => window.n62.entry.field !== undefined, undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.entry.ready);
  await page.waitForTimeout(3500); // past the held idle window and the 2 s cap
  await expect(tips(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("23");
  expect(await stored(page)).toBeNull();
});

test("R266 control: a first start with no key pressed shows the tips", async ({ page }) => {
  await slowIdle(page);
  await page.goto("/?engine=fake&tips=on");
  await expect(tips(page)).toBeVisible({ timeout: 8000 });
  await expect.poll(() => stored(page)).not.toBeNull();
});

test("R266: a relaunch with stored presses and no typing shows the tips", async ({ page }) => {
  await slowIdle(page);
  await page.goto("/?engine=fake&tips=on");
  await page.locator('[data-key="d2"]').waitFor();
  await tap(page, ["d2"]);
  await page.evaluate(() => window.n62.entry.ready);
  await page.evaluate(() => window.n62.session.taps.load().then((c) => c?.flush())); // (R320: the counter is a lazy chunk)
  await page.evaluate(() => window.n62.yieldWriter());
  const next = await page.context().newPage();
  await slowIdle(next);
  await next.goto("/?engine=fake&tips=on");
  await next.waitForFunction(() => window.n62?.session.taps.counts.presses > 0, undefined, { timeout: 10_000 }); // the stored count is in
  await expect(tips(next)).toBeVisible({ timeout: 8000 });
});

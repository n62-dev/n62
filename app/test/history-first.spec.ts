// SPDX-License-Identifier: GPL-3.0-or-later
// R133 (F172): until the engine is ready History draws the newest 5 rows (10 MathLive renders: input and result each);
// a frame after it, 20 (40). The newest row recalls and inserts in both states; a picked row above the five is drawn.
import { expect, test, type Page } from "@playwright/test";
import { tap, tapTwice } from "./helpers.ts";

const N = 200;

async function seed(page: Page): Promise<void> {
  await page.goto("/?engine=fake&tips=off");
  await page.waitForFunction(() => window.n62 !== undefined);
  await page.evaluate(async (n) => {
    const items = Array.from({ length: n }, (_, k) => ({
      id: k + 1, view: "home", latex: `${k}+1`, status: "done", resultLatex: String(k + 1), text: String(k + 1), approximate: false, startedAt: 0,
    }));
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("n62", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const tx = req.result.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ home: items, cas: [] }, "history");
        tx.objectStore("kv").put("home", "view");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }, N);
}

/** A launch whose engine is ready after `ready` ms (2.5 s): the history is read and drawn first. */
async function held(page: Page, ready = 2500, before: () => Promise<void> = async () => {}): Promise<void> {
  await seed(page);
  await before(); // (after the seeding launch, so only the launch under test is held)
  await page.goto(`/?engine=fake&tips=off&readydelay=${ready}`);
  await page.waitForFunction((n) => window.n62?.session.home.length === n, N);
  await page.waitForFunction(() => window.n62.renderStats.count >= 10);
}

/** R338: answer a module's request only after `ms`; the promise is settled once it was answered. */
async function slow(page: Page, glob: string, ms: number): Promise<{ done: Promise<void> }> {
  let answered!: () => void;
  const done = new Promise<void>((r) => (answered = r));
  await page.route(glob, async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue();
    answered();
  });
  return { done };
}

// Why the cases delay these chunks and not the settings read (the package asked for that one): restore() awaits the settings read
// before it reads the history (session.svelte.ts), so no row is on screen when the settings are applied, and Object.assign of the
// same values fires no $state update; the settings read cannot redraw a row. The re-draws seen under load came from the chunks.
// The rows drawn while the engine starts were drawn again when the Format keys' code (cycleForms) and the tidy chunk came in
// after MathLive: the display function's new object, with the same LaTeX, redrew each result once per chunk (10, then 15, then 20).
// The delays below put the chunks after MathLive, or MathLive after them; both orders draw 5 rows, input and result each: 10 renders.
// Since R990 the tidy chunk is fetched after the engine's ready, and since R991 the forms too (they come with the sheet's view and
// main.ts's own preload, both held to ready): the count after it holds their arrival.
for (const order of ["the chunks after MathLive", "MathLive after the chunks"]) {
  test(`engine not ready: the newest five rows (10 renders), ${order}; a frame after ready, twenty (about 40)`, async ({ page }) => {
    const late = order === "the chunks after MathLive";
    let lazy: { done: Promise<void> }[] = [];
    await held(page, 5000, async () => {
      lazy = await Promise.all([
        slow(page, "**/node_modules/.vite/deps/mathlive.js*", late ? 0 : 1500),
        slow(page, "**/src/state/cycleForms.ts*", late ? 1500 : 0),
        slow(page, "**/src/render/tidy.ts*", late ? 1500 : 0),
      ]);
    });
    // (bounded: a glob that never matches, a chunk the dev server already holds, must end in the count check below, not a timeout)
    const landed = (ls: { done: Promise<void> }[], ms: number) => Promise.all(ls.map((l) => Promise.race([l.done, new Promise((r) => setTimeout(r, ms))])));
    const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // (the draws after the last chunk)
    // R991: only MathLive lands before ready; the forms' code (cycleForms, with the sheet's view) and the tidy chunk wait for the
    // engine's ready (main.ts's preloads) and are counted after it (a chunk that redraws the rows shows there)
    await landed(lazy.slice(0, 1), 4000);
    await frames();
    expect(await page.evaluate(() => window.n62.session.engineState)).toBe("starting");
    await expect(page.locator("article.item")).toHaveCount(5);
    // 5 rows, input and result each: 10 renders, far from 400 for all 200 rows
    const before = await page.evaluate(() => window.n62.renderStats.count);
    expect(before).toBeGreaterThanOrEqual(10);
    expect(before).toBeLessThanOrEqual(15);
    await expect(page.locator("article.item").last()).toContainText(String(N));
    await expect.poll(() => page.evaluate(() => window.n62.session.engineState)).toBe("ready");
    await expect(page.locator("article.item")).toHaveCount(20);
    await landed(lazy.slice(1), 8000); // the forms and the tidy chunk, then their draws: none redraws a row
    await frames();
    // 15 rows more, 2 renders each
    const after = await page.evaluate(() => window.n62.renderStats.count);
    expect(after - before).toBeGreaterThanOrEqual(30);
    expect(after - before).toBeLessThanOrEqual(40);
  });
}

test("the newest row recalls and inserts before and after ready", async ({ page }) => {
  await held(page);
  await tapTwice(page.locator("article.item").last().locator(".in"), "click");
  expect(await page.evaluate(() => window.n62.entry.value)).toBe(`${N - 1}+1`);
  await page.evaluate(() => window.n62.entry.clear());
  await tapTwice(page.locator("article.item").last().locator(".result"), "click");
  await expect.poll(() => page.evaluate(() => window.n62.entry.value)).toContain(String(N));
  await page.evaluate(() => window.n62.entry.clear());
  await expect.poll(() => page.evaluate(() => window.n62.session.engineState)).toBe("ready");
  await expect(page.locator("article.item")).toHaveCount(20);
  await tapTwice(page.locator("article.item").last().locator(".in"), "click");
  expect(await page.evaluate(() => window.n62.entry.value)).toBe(`${N - 1}+1`);
});

test("scrolling to the top after ready adds 20; a row picked above the five is drawn while starting", async ({ page }) => {
  await held(page);
  for (let i = 0; i < 8; i++) await tap(page, ["up"]); // the picked row is the 8th from the bottom
  await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
  expect(await page.locator("article.item").count()).toBeGreaterThanOrEqual(8);
  await expect.poll(() => page.evaluate(() => window.n62.session.engineState)).toBe("ready");
  await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
  const drawn = await page.locator("article.item").count();
  await page.locator(".history").evaluate((el) => (el.scrollTop = 0));
  await expect.poll(() => page.locator("article.item").count()).toBeGreaterThanOrEqual(drawn + 15);
});

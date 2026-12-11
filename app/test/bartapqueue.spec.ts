// SPDX-License-Identifier: GPL-3.0-or-later
// R991: a bar tap that opens a sheet (APP▾, ☰), Tmpl, and the keys after them, while the sheet's view (views/Sheet.svelte, R46)
// is not in yet: the tap waits for the view as a keypad key does (route.ts `wait`), the keys after it queue behind it (R8),
// and Android back while the sheet is pending drops the open and stays on the page. The view's chunk is held back by
// `page.route` until the test lets it go (the dev server serves the module at its source path, as loadsafterready.spec.ts
// reads it); the controls run the same presses with the chunk in at once. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { engineReady } from "./core-lib.ts";
import { entryValue, lastResult, noneHeld, open, sheet, tap } from "./helpers.ts";

/** The sheet's view module (its style part too) and the sheet's model, which comes in the same load (sheetView.svelte.ts). */
const SHEET_VIEW = /\/src\/views\/(Sheet\.svelte|sheet\.svelte\.ts)(\?|$)/;

/** Android back's own code (R782: loaded when idle after the start; backLayerFront.ts waits for it). */
const BACK_LAYER = /\/src\/input\/backLayer\.ts(\?|$)/;

/** Hold the view's chunk (or `what`) back from the start: the returned function lets it go. `fail`: the requests abort when let go. */
async function holdView(page: Page, fail = false, what = SHEET_VIEW): Promise<() => void> {
  let go!: () => void;
  const gate = new Promise<void>((r) => (go = r));
  await page.route(what, async (route) => {
    await gate;
    await (fail ? route.abort() : route.continue());
  });
  return go;
}

const viewIn = (p: Page): Promise<boolean> =>
  p.evaluate(async () => {
    const url = "/src/views/sheetView.svelte.ts";
    const m = (await import(/* @vite-ignore */ url)) as typeof import("../src/views/sheetView.svelte.ts");
    return m.sheetChunk.C !== null;
  });
const state = (p: Page) =>
  p.evaluate(() => ({ app: window.n62.shell.app, sheet: window.n62.shell.sheet?.id ?? null, pending: window.n62.shell.sheetPending !== null }));
const rows = (p: Page) => p.locator('[data-status="done"]');

/** Open the page with the view held (or not) and wait until it is up; a held view is checked to be still out. `real`: the
 *  engine, not the fake one (which echoes the input). */
async function start(page: Page, held: boolean, fail = false, real = false): Promise<() => void> {
  const go = held ? await holdView(page, fail) : (): void => {};
  await open(page, real ? "" : undefined);
  if (real) await engineReady(page);
  if (held) expect(await viewIn(page)).toBe(false);
  else await expect.poll(() => viewIn(page)).toBe(true);
  return go;
}

for (const held of [true, false]) {
  const when = held ? "while the sheet's view is held" : "with the sheet's view in (control)";

  // (c44, c45: APP▾ then 4 while the view is held; Solve must be open once it is in, before any view key is tapped)
  test(`APP▾ then 4 ${when}: once the view is in, Solve is open (the Apps sheet's row 4), not the Function app`, async ({ page }) => {
    const go = await start(page, held);
    await tap(page, ["@place", "d4"]);
    await page.waitForTimeout(300);
    if (held) expect((await state(page)).app, "nothing ran before the view is in").toBeNull();
    go();
    await expect.poll(async () => (await state(page)).app).toBe("solve");
    await expect.poll(async () => (await state(page)).sheet).toBeNull();
    await tap(page, ["@symb"]);
    await expect.poll(() => page.evaluate(() => [window.n62.shell.app, window.n62.shell.view])).toEqual(["solve", "symb"]);
  });

  test(`Tmpl then back ${when}: the page stays, no sheet is open, 2 + 2 Enter gives 4`, async ({ page }) => {
    const go = await start(page, held, false, true);
    const url = page.url();
    await tap(page, ["tmpl"]);
    if (!held) await expect(sheet(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.n62 !== undefined)).toBe(true);
    go();
    await page.waitForTimeout(300);
    await expect.poll(() => state(page)).toEqual({ app: null, sheet: null, pending: false });
    await expect(sheet(page)).toHaveCount(0);
    await tap(page, ["d2", "add", "d2", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "4");
    expect(page.url()).toBe(url);
  });

  test(`☰ then 1 ${when}: the menu's row 1 runs (Delete the last row)`, async ({ page }) => {
    const go = await start(page, held);
    await tap(page, ["d2", "add", "d3", "enter", "d4", "add", "d4", "enter"]);
    await expect(rows(page)).toHaveCount(2);
    await tap(page, ["@menu", "d1"]);
    go();
    await expect(rows(page)).toHaveCount(1);
    await expect.poll(async () => (await state(page)).sheet).toBeNull();
    expect(await entryValue(page)).toBe("");
  });

  for (const bar of ["@menu", "@place"])
    test(`${bar} then back ${when}: the sheet closes once open, the page stays, a digit lands`, async ({ page }) => {
      const go = await start(page, held);
      const url = page.url();
      await tap(page, ["d2", "add", "d3", "enter"]);
      await expect(rows(page)).toHaveCount(1);
      await tap(page, [bar]);
      if (!held) await expect.poll(async () => (await state(page)).sheet).not.toBeNull();
      await page.evaluate(() => history.back());
      await page.waitForTimeout(300);
      expect(page.url()).toBe(url);
      go();
      await page.waitForTimeout(300);
      await expect.poll(() => state(page)).toEqual({ app: null, sheet: null, pending: false });
      await tap(page, ["d7"]);
      await expect.poll(() => entryValue(page)).toBe("7");
      await expect(rows(page)).toHaveCount(1);
      expect(page.url()).toBe(url);
    });
}

// R991f1 (c48 under load): back before its own code (backLayer.ts) was in popped the front's guard and closed nothing until that
// code came, so the 2 typed meanwhile picked the open Tmpl sheet's row 2. The back now closes at once, in order with the keys.
for (const held of [true, false])
  test(`Tmpl then back while back's code is held${held ? " and the view too" : ", the view in"}: the sheet closes before the next keys, 2 + 2 Enter gives 4`, async ({ page }) => {
    const backIn = await holdView(page, false, BACK_LAYER);
    const go = await start(page, held, false, true);
    const url = page.url();
    await tap(page, ["tmpl"]);
    if (!held) await expect(sheet(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    await tap(page, ["d2", "add", "d2"]);
    go();
    await expect.poll(() => state(page)).toEqual({ app: null, sheet: null, pending: false });
    await expect.poll(() => entryValue(page), "the keys after the back, on the line before back's code is in").toBe("2+2");
    expect(page.url()).toBe(url);
    backIn();
    await tap(page, ["enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "4");
    expect(page.url()).toBe(url);
  });

// (held only: with the sheet open at once, the second back has nothing left to close and leaves the page, as it should)
test(`Tmpl then back, back while the view is held: the page stays, no sheet is open, 2 + 2 Enter gives 4`, async ({ page }) => {
  const go = await start(page, true, false, true);
  const url = page.url();
  await tap(page, ["tmpl"]);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => history.back());
    await page.waitForTimeout(300);
    expect(page.url(), `back ${i + 1}`).toBe(url);
    expect(await page.evaluate(() => window.n62 !== undefined)).toBe(true);
  }
  go();
  await page.waitForTimeout(300);
  await expect.poll(() => state(page)).toEqual({ app: null, sheet: null, pending: false });
  await expect(sheet(page)).toHaveCount(0);
  await tap(page, ["d2", "add", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "4");
  expect(page.url()).toBe(url);
});

test("a digit pressed while the view is held after a sheet key lands on the line once it is in", async ({ page }) => {
  const go = await start(page, true);
  await tap(page, ["@place", "esc", "d7"]);
  await page.waitForTimeout(300);
  expect(await entryValue(page)).toBe("");
  go();
  await expect.poll(() => entryValue(page)).toBe("7");
  await expect.poll(async () => (await state(page)).sheet).toBeNull();
});

test("a view that fails to load: the sheet closes and the queued keys run without it", async ({ page }) => {
  const go = await start(page, true, true);
  await tap(page, ["@place", "d4", "d5"]);
  go();
  await expect.poll(() => state(page)).toEqual({ app: null, sheet: null, pending: false });
  await expect.poll(() => entryValue(page)).toBe("45");
});

// route.ts replay (Waiting `row`): an Enter queued behind the view while the row a queued Enter before it started still runs
// waits once for that row (at most HOLD_MS, 2 s), with the keys after it; a row that outlasts it refuses the Enter as before.
for (const [ms, runs] of [[800, true], [3500, false]] as const)
  test(`APP▾, Esc, 2 + 2 Enter 3 Enter while the view is held, each row ${ms} ms: ${runs ? "both rows are done, no refusal" : "the second Enter is refused (control)"}`, async ({ page }) => {
    const release = await holdView(page);
    await open(page, `engine=fake&delay=${ms}`);
    await tap(page, ["@place", "esc", "d2", "add", "d2", "enter", "d3", "enter"]);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.n62.session.items.length), "nothing ran before the view is in").toBe(0);
    release();
    if (runs) {
      await expect(rows(page)).toHaveCount(2, { timeout: 5000 });
      await expect.poll(() => entryValue(page)).toBe("");
    } else {
      await expect(rows(page)).toHaveCount(1, { timeout: 8000 });
      await page.waitForTimeout(500);
      await expect(rows(page)).toHaveCount(1);
      expect(await entryValue(page)).toBe("3");
    }
    expect(await page.evaluate(() => window.n62.session.items.map((i) => i.latex))).toEqual(runs ? ["2+2", "3"] : ["2+2"]);
  });

// R991f2 (store.spec's R550 on a loaded host): Store ▶ waits for the view, Esc queues behind it, Shift is pressed at once; the
// queued Esc, replayed on the store sheet, closed it and used up that later Shift too, so π came out as 3. A key replayed
// from the queue leaves the Shift or Alpha pressed after it (sheetKeys.ts: only a live press uses a one-shot up).
test("Store ▶, Esc and Shift while the view is held, then 3 once it is in: π, the store refused, the line kept", async ({ page }) => {
  const go = await start(page, true, false, true);
  await tap(page, ["d3", "shift", "emark", "esc", "shift"]);
  await page.waitForTimeout(300);
  go();
  await page.waitForFunction(noneHeld, undefined, { timeout: 10_000 });
  await expect.poll(async () => (await state(page)).sheet).toBeNull();
  expect(await page.evaluate(() => window.n62.session.shift), "the Shift pressed after Esc").toBe(true);
  await tap(page, ["d3", "enter"]);
  const row = page.locator('[data-status="error"]').last();
  await expect(row).toContainText("π is a built-in name: store into another name");
});

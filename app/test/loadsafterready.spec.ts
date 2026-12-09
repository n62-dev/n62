// SPDX-License-Identifier: GPL-3.0-or-later
// R990 (F172, A73f2): the start-time background loads (the Mode code, the sheet's view, tidy, forms, removed rows, the back
// layer, the key names, the fold) wait for the engine's ready, so they never slow the worker's start. A press needs none of
// them: a key before ready lands, the Mode sheet opens on demand; the native haptics load (key vibration) is not held.
// The fake engine holds its ready back (readydelay); the page's own request list (Resource Timing) is read in the same
// evaluate as the engine's state, so "before ready" is exact.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, tap } from "./helpers.ts";

/** The preloads (the dev server serves each module at its source path). */
const PRELOADS: Record<string, RegExp> = {
  modeSheet: /\/src\/views\/modeSheet\.ts/,
  sheetView: /\/src\/views\/Sheet\.svelte/,
  tidy: /\/src\/render\/tidy\.ts/,
  forms: /\/src\/state\/cycleForms\.ts/,
  removed: /\/src\/state\/removedRows\.ts/,
  backLayer: /\/src\/input\/backLayer\.ts/,
  keyNames: /\/src\/keyboard\/keyNames\.ts/,
  fold: /\/src\/keyboard\/Fold\.svelte/,
};
const NATIVE = /capacitor_core|@capacitor\/core/;

type Seen = { state: string; urls: string[] };
/** The engine's state and every URL the page has requested so far, read at one moment. */
const seen = (page: Page): Promise<Seen> =>
  page.evaluate(() => ({
    state: window.n62?.session.engineState ?? "starting",
    urls: performance.getEntriesByType("resource").map((e) => e.name),
  }));
const asked = (s: Seen): string[] => Object.keys(PRELOADS).filter((k) => s.urls.some((u) => PRELOADS[k]!.test(u)));

async function launch(page: Page, readyMs: number): Promise<void> {
  // (the dev server's modules pass Resource Timing's default 250 entries)
  await page.addInitScript(() => performance.setResourceTimingBufferSize(100_000));
  await page.goto(`/?engine=fake&tips=off&readydelay=${readyMs}`);
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
}

test("no preload is requested before the engine is ready; each is after it, and the native haptics before it", async ({ page }) => {
  await launch(page, 2000);
  let samples = 0;
  let native = false;
  const early = new Set<string>();
  for (;;) {
    const s = await seen(page);
    if (s.state !== "starting") break;
    samples++;
    asked(s).forEach((k) => early.add(k));
    native ||= s.urls.some((u) => NATIVE.test(u));
    await page.waitForTimeout(50);
  }
  expect(samples).toBeGreaterThan(5); // (the loop saw the start, not only the end)
  expect([...early], "requested before ready").toEqual([]);
  expect(native, "loadNative is not held").toBe(true);
  await expect.poll(async () => asked(await seen(page)), { timeout: 10_000 }).toEqual(Object.keys(PRELOADS));
});

test("before ready: a key lands and the Mode sheet opens (its code on demand)", async ({ page }) => {
  await launch(page, 8000);
  await page.evaluate(() => window.n62.entry.ready);
  await tap(page, ["d2", "d3"]);
  await expect.poll(() => entryValue(page)).toBe("23");
  await tap(page, ["@mode"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  const s = await seen(page);
  expect(s.state).toBe("starting");
  expect(asked(s)).toContain("modeSheet");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1036 (F566, core c48's flake): Android back right after the Tmpl key, before its sheet is up, never leaves the page. The cause was
// a layer given back between two loads (held went false for a moment: backLayer.ts released the layer and issued its
// history.go(-1), landing about 50 ms later), so a back in that window traversed past the app's first entry (about:blank). The
// chunks Tmpl waits for (the sheet's view and model, the palettes) and back's own code are held by routes and let go a few ms
// apart, in a different order each round, the real engine, a fresh page each time.
import { expect, test, type Page } from "@playwright/test";
import { engineReady } from "./core-lib.ts";
import { lastResult, open, sheet, tap } from "./helpers.ts";

const CHUNKS = [
  /\/src\/views\/(Sheet\.svelte|sheet\.svelte\.ts)(\?|$)/,
  /\/src\/views\/tmplSheet\.ts(\?|$)/,
  /\/src\/keyboard\/shiftPalettes\.ts(\?|$)/,
  /\/src\/input\/backLayer\.ts(\?|$)/, // (R782: loaded when idle after the start; backLayerFront.ts waits for it)
];

/** Each chunk is let go `lag` ms after the Tmpl tap: 0 to 63 ms, in a different order per round. */
const lag = (round: number, chunk: number): number => (((round * 5 + chunk * 3) % 11) * 7) % 70;
const lags = (round: number): string => CHUNKS.map((_, i) => lag(round, i)).join("/");

/** Open the page with the chunks held; `go` starts their timers (one tap later). `log`: history.go calls and popstates, kept in the page. */
async function start(page: Page, round: number): Promise<() => void> {
  const gates = CHUNKS.map(() => {
    const g = { go: (): void => {}, wait: Promise.resolve() };
    g.wait = new Promise<void>((r) => (g.go = r));
    return g;
  });
  for (const [i, re] of CHUNKS.entries()) {
    await page.route(re, async (route) => {
      await gates[i]?.wait;
      await route.continue();
    });
  }
  await page.addInitScript(() => {
    const w = window as unknown as { __hist: string[] };
    w.__hist = [];
    const go = history.go.bind(history);
    history.go = (d?: number): void => (w.__hist.push(`go(${d})`), go(d));
    window.addEventListener("popstate", () => w.__hist.push("popstate"));
  });
  await open(page, "");
  await engineReady(page);
  return () => void gates.forEach((g, i) => setTimeout(() => g.go(), lag(round, i)));
}
const hist = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __hist: string[] }).__hist);

// the cause itself: while Tmpl loads nothing is taken back, so there is no traversal of ours for a back to ride on
for (let round = 0; round < 20; round++)
  test(`Tmpl with its chunks let go ${lags(round)} ms after the tap, round ${round + 1}: its layer is never given back before the sheet is up`, async ({ page }) => {
    const go = await start(page, round);
    const len = await page.evaluate(() => history.length);
    go();
    await tap(page, ["tmpl"]);
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(150);
    expect(await hist(page), "no history.go and no popstate on the way").toEqual([]);
    expect(await page.evaluate(() => [history.length, history.state])).toEqual([len + 1, { n62Layer: 0 }]);
  });

// the user's side: back at once after the tap
for (let round = 0; round < 20; round++)
  test(`Tmpl, then back at once, chunks let go ${lags(round)} ms after the tap, round ${round + 1}: the page stays the app, 2 + 2 Enter gives 4`, async ({ page }) => {
    const go = await start(page, round);
    const url = page.url();
    go();
    await tap(page, ["tmpl"]);
    await page.evaluate(() => history.back());
    await page.waitForTimeout(400);
    expect(page.url(), "back never leaves the page").toBe(url);
    await expect.poll(() => page.evaluate(() => [window.n62.shell.sheet?.id ?? null, window.n62.shell.route?.sheetLoad ?? null])).toEqual([null, null]);
    await tap(page, ["d2", "add", "d2", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "4");
    expect(page.url()).toBe(url);
  });

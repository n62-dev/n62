// SPDX-License-Identifier: GPL-3.0-or-later
// R1036 (F566, core c48's flake): Android back right after the Tmpl key, before its sheet is up, never leaves the page. The cause was
// a layer given back between two loads (held went false for a moment: backLayer.ts released the layer and issued its
// history.go(-1), landing about 50 ms later), so a back in that window traversed past the app's first entry (about:blank). The
// chunks Tmpl waits for (the sheet's view and model, the palettes) and back's own code are held by routes and let go a few ms
// apart, in a different order each round, the real engine, a fresh page each time.
import { expect, test, type Page } from "@playwright/test";
import { engineReady } from "./core-lib.ts";
import { entryValue, lastResult, open, setClipboard, sheet, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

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

// R1036f1: a sheet that waits for its model alone (shell.sheetPending, with App's sheetLoad null: a menu asked before the idle load, R151)
// holds the back layer too. A back queued behind it re-arms the layer, so a second back before the model arrives waits as well and never
// leaves the page (App.svelte `held`, its back's re-arm).
for (let round = 0; round < 10; round++)
  test(`a sheet waiting for its model, two backs in a row, round ${round + 1}: the page stays the app, no sheet is left open, 2 + 2 Enter gives 4`, async ({ page }) => {
    let release = (): void => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/src\/views\/sheet\.svelte\.ts(\?|$)/, async (route) => {
      await held;
      await route.continue();
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __pops: number };
      w.__pops = 0;
      window.addEventListener("popstate", () => w.__pops++);
    });
    await open(page, "");
    await engineReady(page);
    const url = page.url();
    await page.evaluate(() => window.n62.shell.showMenu("Row", [{ id: "copy", label: "Copy" }]));
    await expect.poll(() => page.evaluate(() => window.n62.shell.sheetPending !== null)).toBe(true);
    const pops = (): Promise<number> => page.evaluate(() => (window as unknown as { __pops: number }).__pops);
    await page.waitForTimeout(round * 7); // (the layer's own push may still be due)
    await page.evaluate(() => history.back());
    await expect.poll(pops).toBe(1); // (one traversal at a time, as the platform's two backs: the second after the first's popstate)
    await page.evaluate(() => history.back());
    await expect.poll(pops).toBe(2);
    expect(page.url(), "the second back waits for the model too").toBe(url);
    release();
    await page.waitForTimeout(300);
    expect(page.url(), "back never leaves the page").toBe(url);
    await expect.poll(() => page.evaluate(() => [window.n62.shell.sheet?.id ?? null, window.n62.shell.sheetPending, window.n62.shell.route?.sheetLoad ?? null])).toEqual([null, null, null]);
    await tap(page, ["d2", "add", "d2", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "4");
    expect(page.url()).toBe(url);
  });

// R1036f1: only the held sheet layer waits a task before it gives its entry back. Shift's layer, which Select or Deselect releases,
// asks for its history.go(-1) in the press's own task, so the traversal is under way before the next press (given back a task later,
// the next Shift could come first; with the traversal at once, Playwright's tap waits for it, as the specs around expect).
test("Shift + Select, then at once Shift + Deselect with the clipboard holding 7: the line holds 7, and each Shift's entry is asked back in the press's own task", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __goes: string[] };
    w.__goes = [];
    let inPress = false;
    for (const e of ["pointerdown", "pointerup"])
      window.addEventListener(e, () => ((inPress = true), void setTimeout(() => (inPress = false))), true);
    const go = history.go.bind(history);
    history.go = (d?: number): void => (w.__goes.push(`go(${d}) ${inPress ? "in the press's task" : "a task later"}`), go(d));
  });
  await open(page, "");
  await engineReady(page);
  await page.evaluate(async () => {
    const path = "/src/input/backLayerFront.ts";
    await ((await import(path)) as { loadBackLayer: () => Promise<unknown> }).loadBackLayer(); // (before it, a layer's entry is the front's guard)
  });
  await setClipboard(page, "7"); // nothing to copy: Shift + Select leaves it
  await tap(page, ["shift", "select", "shift", "deselect"]);
  await expect.poll(() => entryValue(page)).toBe("7");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __goes: string[] }).__goes)).toEqual(["go(-1) in the press's task", "go(-1) in the press's task"]);
});

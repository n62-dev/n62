// SPDX-License-Identifier: GPL-3.0-or-later
// A241: the mis-tap counters, by real taps (the fake engine). R15b's and R21's "would change if 36 px keys are mis-tapped" read from
// Settings › Counters › Removal tests › Likely mis-taps: an undone key (⌫, Undo or Esc within 1.5 s leaves the line as it was), an
// unused sheet (opened and closed within 1 s, no pick) and a dead press next to a tap on its neighbour (within 1 s). Counts only.
import { expect, test, type Page } from "@playwright/test";
import { anyTap, entryValue, open, sheet, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });

/** The counter's keys (waits for its chunk, which also replays what waited for it). */
const keys = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(async () => {
    await window.n62.session.taps.load();
    return { ...window.n62.session.taps.counts.keys };
  });
/** The mis-tap counts; Esc settles a frame after its press (App.svelte), so the read waits a little. */
const mis = async (page: Page): Promise<Record<string, number>> =>
  (await page.waitForTimeout(150), Object.fromEntries(Object.entries(await keys(page)).filter(([k]) => /^(undone|unused|next):/.test(k))));

test.beforeEach(async ({ page }) => {
  await open(page);
});

test("(a) a key undone by ⌫ within 1.5 s is one undone count under its key and layer", async ({ page }) => {
  await tap(page, ["d7"]);
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe("");
  expect(await mis(page)).toEqual({ "undone:d7:primary": 1 });
});

test("(a) Undo and Esc count too", async ({ page }) => {
  await tap(page, ["d4"]);
  await tap(page, ["undo"]);
  await tap(page, ["d5"]);
  await tap(page, ["esc"]);
  expect(await mis(page)).toEqual({ "undone:d4:primary": 1, "undone:d5:primary": 1 });
});

test("(d) ⌫ after a key typed 3 s before is not counted; the key's press is", async ({ page }) => {
  await tap(page, ["d7"]);
  await page.waitForTimeout(3100);
  await tap(page, ["bksp"]);
  expect(await mis(page)).toEqual({});
  expect((await keys(page))["d7:primary"]).toBe(1);
});

test("(b) a sheet closed within 1 s with no pick is one unused count under the key that opened it", async ({ page }) => {
  await tap(page, ["help"]); // the gear: Settings
  await expect(sheet(page)).toBeVisible();
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  const m = await mis(page);
  expect(m).toEqual({ "unused:help:primary": 1 });
});

test("(d) a sheet closed after a pick is not counted", async ({ page }) => {
  await tap(page, ["help"]);
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('[role^="menuitem"][data-id="mode"]').tap(); // a pick: its level opens
  await tap(page, ["esc"]);
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  expect(await mis(page)).toEqual({});
});

test("(c) a dead press within 1 s after a tap on its neighbour is one next-to count under the pair", async ({ page }) => {
  await tap(page, ["d0"]);
  await anyTap(page, "fmt"); // Fmt with no result to take: a dead press, its neighbour on the row
  expect(await mis(page)).toEqual({ "next:d0:primary+fmt:primary": 1 });
});

test("(e) Settings › Counters › Removal tests › Likely mis-taps lists the five highest of each kind per 100 presses of that key", async ({ page }) => {
  await page.evaluate(async () => {
    const taps = window.n62.session.taps;
    const c = await taps.load();
    if (!c) throw new Error("no counter");
    const keys: Record<string, number> = { "d7:primary": 200, "mode:primary": 10, "undone:d7:primary": 10, "unused:mode:primary": 2 };
    for (const [i, n] of [50, 40, 30, 20, 10, 5].entries()) {
      keys[`k${i}:primary`] = 100;
      keys[`undone:k${i}:primary`] = n;
    }
    c.counts = { ...c.counts, keys, presses: 400 };
  });
  await tap(page, ["help"]);
  const row = (id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
  await row("counters").tap();
  await row("uses").tap();
  await row("mistaps").tap();
  await row("undone").tap();
  const rows = sheet(page).locator('[role^="menuitem"]');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("k0:primary");
  await expect(rows.first()).toContainText("50 per 100");
  await expect(rows.last()).toContainText("k4:primary");
  await tap(page, ["esc"]);
  await row("unused").tap();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("mode:primary");
  await expect(rows.first()).toContainText("20 per 100");
});

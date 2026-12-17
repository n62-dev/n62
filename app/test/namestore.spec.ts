// SPDX-License-Identifier: GPL-3.0-or-later
// G394 (docs/archive/name-rules.md section 4): the name registry is stored. ΔT defined by keys (R357: 5, Store ▶, Shift + 9's Δ,
// T, Enter), then Vars shows ΔT = 5, after a relaunch too; a backup restored on the same page after Memory's Clear all (G394f1),
// and into an empty store (a new context: nothing stored, the registry with it), shows ΔT = 5 again. R356 and R357 extend it
// (namefield.spec.ts: Vars' insert and its copy); Copy as Python and the library's export and import wait for G395. The real
// engine (the definitions replay).
import { devices, expect, test, type Page } from "@playwright/test";
import { open, savePicker, tap } from "./helpers.ts";

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
const find = (page: Page) => page.getByTestId("find");
const varRow = (page: Page) => find(page).locator('[role="menuitem"][data-id="var:DeltaT"]');
/** Vars shows the stored DeltaT as ΔT with its value 5. */
async function varsShowsDeltaT(page: Page): Promise<void> {
  await tap(page, ["vars"]);
  await expect(find(page)).toBeVisible();
  await expect(varRow(page)).toContainText("ΔT");
  await expect(varRow(page)).toContainText("= 5");
  await expect(varRow(page)).not.toContainText("DeltaT");
  await tap(page, ["esc"]);
  await expect(find(page)).toBeHidden();
}
/** The registry as stored, once the start read it (the store is written asynchronously). */
const storedNames = (page: Page): Promise<unknown> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open("n62", 1);
        req.onsuccess = () => {
          const get = req.result.transaction("kv", "readonly").objectStore("kv").get("names");
          get.onsuccess = () => resolve((get.result as { value?: unknown } | undefined)?.value);
        };
      }),
  );

/** A fresh page with ΔT = 5 defined by keys (R357: ▼ 4 is Δ, the fourth cell of the palette's Greek row), its pair stored and Vars showing it. */
async function defineDeltaT(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await savePicker(page, "none"); // the file comes back as a download
  await open(page, "");
  await ready(page);
  await tap(page, ["d5", "shift", "emark", "shift", "d9", "down", "d4", "div", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect.poll(() => storedNames(page)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  await varsShowsDeltaT(page);
}
/** Settings › Data › Backup: the file's path (it comes back as a download). */
async function backup(page: Page): Promise<string> {
  await tap(page, ["help"]);
  await page.getByTestId("menu").locator('[data-id="data"]').tap();
  const download = page.waitForEvent("download");
  await page.getByTestId("menu").locator('[data-id="backup"]').tap();
  return (await (await download).path()) as string;
}
/** Settings › Data › Restore of the file at `path`, its names part listed; the page reloads with it. */
async function restore(page: Page, path: string): Promise<void> {
  await tap(page, ["help"]);
  await page.getByTestId("menu").locator('[data-id="data"]').tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("menu").locator('[data-id="restore"]').tap();
  await (await chooser).setFiles(path);
  await expect(page.getByTestId("menu").locator('[data-id="names"]')).toBeVisible();
  const load = page.waitForEvent("load");
  await page.getByTestId("menu").locator('[data-id="restore"]').tap();
  await load;
  await ready(page);
}

test("ΔT, a backup, Memory's Clear all, the restore on the same page: Vars shows ΔT = 5, the stored pair DeltaT as ΔT (G394f1)", async ({ page }) => {
  test.setTimeout(120_000);
  await defineDeltaT(page);
  const path = await backup(page);
  await tap(page, ["esc"]);
  await tap(page, ["shift", "math"]); // Memory
  await expect(find(page)).toBeVisible();
  const clearAll = find(page).locator('[role^="menuitem"][data-id="clearall"]');
  await clearAll.tap();
  await expect(clearAll).toContainText("again");
  await clearAll.tap();
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.length)).toBe(0);
  // the registry keeps the spelling of a purged name (nameStore.ts adds pairs, never drops one): ΔT defined again is DeltaT
  expect(await storedNames(page)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  await tap(page, ["esc"]);
  await expect(find(page)).toBeHidden();
  await tap(page, ["vars"]);
  await expect(varRow(page)).toHaveCount(0);
  await tap(page, ["esc"]);
  await expect(find(page)).toBeHidden();
  await restore(page, path);
  await expect.poll(() => storedNames(page)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  await varsShowsDeltaT(page);
});

test("ΔT stored by key text: Vars shows ΔT = 5, after a relaunch, and after a backup restored into an empty store", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await defineDeltaT(page);

  // a relaunch: the registry is read back
  await page.waitForTimeout(900); // the history write is debounced
  await page.reload();
  await ready(page);
  await varsShowsDeltaT(page);

  // the backup holds the part; restored into an empty store, ΔT = 5 again
  const path = await backup(page);
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: new URL(page.url()).origin });
  const other = await ctx.newPage();
  await open(other, "");
  await ready(other);
  expect(await other.evaluate(() => window.n62.session.userNames.length)).toBe(0);
  await restore(other, path);
  await expect.poll(() => storedNames(other)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
  await varsShowsDeltaT(other);
  await ctx.close();
});

// R1046 (F572): Shift + 9's palette is a lazy chunk; here its load is held by a route until the test ends it.
for (const end of ["slow", "fails", "esc"] as const) {
  const title = {
    slow: "R1046: keys after Shift + 9 in a name field wait for a palette that takes over 2 s to load",
    fails: "R1046: a palette that does not load releases the keys held for it",
    esc: "R1046: Esc while Shift + 9's palette loads closes the store sheet",
  }[end];
  test(title, async ({ page }) => {
    let finish = (): void => {};
    const held = new Promise<void>((done) => (finish = done));
    await page.route(/\/keyboard\/shiftPalettes\.ts/, async (route) => (await held, end === "fails" ? route.abort() : route.continue()));
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await ready(page);
    await tap(page, ["d5", "shift", "emark"]);
    const store = page.getByTestId("store");
    await expect(store).toBeVisible();
    if (end === "esc") {
      await tap(page, ["shift", "d9", "esc"]);
      await expect(store).toBeHidden();
    } else if (end === "fails") {
      await tap(page, ["shift", "d9", "div"]);
      await page.waitForTimeout(2500); // longer than holdKeys' 2 s cap (route.ts): T must still be waiting
      expect(await page.evaluate(() => window.n62.shell.sheet?.level.filter)).toBe("");
      finish();
      await expect.poll(() => page.evaluate(() => window.n62.shell.sheet?.level.filter)).toBe("T");
    } else {
      await tap(page, ["shift", "d9", "down"]);
      await page.waitForTimeout(2500); // longer than holdKeys' 2 s cap (route.ts): ▼ must still be waiting
      finish();
      await expect(page.getByTestId("sheet-title")).toContainText("Symbols and Greek");
      await tap(page, ["d4", "div", "enter"]);
      await expect.poll(() => storedNames(page)).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    }
    finish();
  });
}

// G395 (not merged when R357 was built): Copy as Python names ΔT (`DeltaT = 5  # ΔT`), and the library's export, Memory's Clear all
// and its import bring ΔT = 5 back. R357's round trip ends here once G395 is in.
test.fixme("G395: ΔT by keys, Copy as Python gives DeltaT = 5  # ΔT; the library export, Clear all and import: Vars shows ΔT = 5", async ({ page }) => {
  await defineDeltaT(page);
});

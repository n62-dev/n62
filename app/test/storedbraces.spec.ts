// SPDX-License-Identifier: GPL-3.0-or-later
// G930 (F677): a Home list stays a list after a restart and after Restore from a file: it is drawn in braces, and two
// picked rows multiply element by element ({1,2}×{3,4} = {3,8}, derived; a vector's product would be 11). The real engine.
import { devices, expect, test, type Page } from "@playwright/test";
import { open, savePicker, tap, tapTwice } from "./helpers.ts";

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
const results = (page: Page) => page.locator('[data-testid="result"] .result');

/** Each result row as drawn: its text and its LaTeX. */
const drawn = (page: Page): Promise<(string | null)[][]> =>
  results(page).evaluateAll((els) => els.map((e) => [e.getAttribute("data-text"), e.querySelector(".math")?.getAttribute("data-latex") ?? null]));

/** Enter the LaTeX `line` (or tap the list keys for it), Enter or Shift + Enter, and wait for its row. */
async function enter(page: Page, line: string, approx = false): Promise<void> {
  const n = await page.locator('[data-status="done"]').count();
  await page.evaluate((v) => {
    const mf = window.n62.entry.field!;
    mf.value = v;
    mf.focus();
  }, line);
  await tap(page, approx ? ["shift", "enter"] : ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(n + 1);
}
const list = (...xs: number[]): string => `\\left\\{${xs.join(",")}\\right\\}`;

/** Pick row a × row b (from 0) and give the result's text. */
async function product(page: Page, a: number, b: number): Promise<string | null> {
  const n = await page.locator('[data-status="done"]').count();
  await tapTwice(results(page).nth(a));
  await tap(page, ["mul"]);
  await tapTwice(results(page).nth(b));
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(n + 1);
  return results(page).last().getAttribute("data-text");
}

async function start(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await ready(page);
}
async function reload(page: Page): Promise<void> {
  await page.waitForTimeout(900); // the writes are debounced and asynchronous
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined);
  await ready(page);
}

for (const approx of [false, true])
  test(`two list rows picked after a reload multiply as lists (${approx ? "≈" : "exact"})`, async ({ page }) => {
    await start(page);
    await enter(page, list(1, 2), approx);
    await enter(page, list(3, 4), approx);
    const before = await drawn(page);
    expect(before.map((r) => r[0])).toEqual(["{1,2}", "{3,4}"]);
    expect(await page.evaluate(() => window.n62.session.home.map((i) => i.facts?.exact))).toEqual([!approx, !approx]);
    await reload(page);
    await expect(results(page)).toHaveCount(2);
    expect(await drawn(page)).toEqual(before);
    expect(await product(page, 0, 1)).toBe("{3,8}");
  });

// Under load the two tests above lost this race: the code a row tap needs comes after the taps, here held back on purpose
test("rows picked while the tap's code still loads after a reload multiply in the keys' order", async ({ page }) => {
  await start(page);
  await enter(page, list(1, 2));
  await enter(page, list(3, 4));
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let held = 0;
  await page.route(/\/clipboard\/actions\.svelte\.ts/, async (route) => {
    held++;
    await gate;
    await route.continue();
  });
  await reload(page);
  await expect(results(page)).toHaveCount(2);
  await tapTwice(results(page).nth(0));
  await tap(page, ["mul"]);
  await tapTwice(results(page).nth(1));
  await tap(page, ["enter"]);
  expect(held).toBeGreaterThan(0);
  release();
  await expect(page.locator('[data-status="done"]')).toHaveCount(3);
  expect(await results(page).last().getAttribute("data-text")).toBe("{3,8}");
});

test("controls: a vector, a matrix, a list of lists, Ans and a CAS list are drawn the same after a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);
  await enter(page, "\\left[1,2\\right]");
  await enter(page, "\\begin{pmatrix}1 & 2\\\\3 & 4\\end{pmatrix}");
  await enter(page, list(1, 2).replace("1,2", `${list(1, 2)},${list(3, 4)}`));
  await enter(page, list(5, 6));
  const home = await drawn(page);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await enter(page, list(7, 8));
  const cas = await drawn(page);
  await reload(page);
  await expect(results(page)).toHaveCount(1); // the app is still in CAS
  expect(await drawn(page)).toEqual(cas);
  await page.evaluate(() => window.n62.session.setView("home"));
  await expect(results(page)).toHaveCount(4);
  expect(await drawn(page)).toEqual(home);
  await enter(page, "\\ans\\times2"); // Ans after the reload is the list
  expect(await results(page).last().getAttribute("data-text")).toBe("{10,12}");
});

test("two list rows from a restored backup multiply as lists", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await savePicker(page, "none"); // the file comes back as a download
  await start(page);
  await enter(page, list(1, 2));
  await enter(page, list(3, 4));
  await page.waitForTimeout(900);
  const before = await drawn(page);
  const section = async (p: Page): Promise<void> => {
    await tap(p, ["help"]);
    await p.getByTestId("menu").locator('[data-id="data"]').tap();
    await expect(p.getByTestId("sheet-title")).toHaveText("Settings › Data");
  };
  await section(page);
  const download = page.waitForEvent("download");
  await page.getByTestId("menu").locator('[data-id="backup"]').tap();
  const path = (await (await download).path()) as string;

  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: new URL(page.url()).origin });
  const other = await ctx.newPage();
  await start(other);
  await section(other);
  const chooser = other.waitForEvent("filechooser");
  await other.getByTestId("menu").locator('[data-id="restore"]').tap();
  await (await chooser).setFiles(path);
  await expect(other.getByTestId("sheet-title")).toHaveText("Restore from a file");
  const load = other.waitForEvent("load");
  await other.getByTestId("menu").locator('[data-id="restore"]').tap();
  await load;
  await other.waitForFunction(() => window.n62 !== undefined);
  await ready(other);
  await expect(results(other)).toHaveCount(2);
  expect(await drawn(other)).toEqual(before);
  expect(await product(other, 0, 1)).toBe("{3,8}");
  await ctx.close();
});

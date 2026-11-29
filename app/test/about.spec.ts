// SPDX-License-Identifier: GPL-3.0-or-later
// R87 (docs/05 3.4, docs/archive/mockups/settings.html frame 7): Settings › Help and about holds About N62 (version, licence,
// source) and the parts we use with their licences, each licence's full text a level that scrolls. The data is a lazy
// chunk: nothing is fetched at start. By keys and by touch. The fake engine.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, sheetKey, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const rows = (page: Page) => sheet(page).locator('[role^="menuitem"]');
const text = (page: Page) => page.getByTestId("sheet-text");
const version = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("start fetches no About data; opening Help and about does not either, About N62 does", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  await open(page);
  await tap(page, ["help", "d8"]);
  await expect(title(page)).toHaveText("Settings › Help and about");
  expect(urls.filter((u) => /virtual:about|about-[\w-]+\.js/.test(u))).toEqual([]);
  await tap(page, ["d3"]);
  await expect(row(page, "version")).toBeVisible();
  expect(urls.filter((u) => /virtual:about|about-[\w-]+\.js/.test(u)).length).toBeGreaterThan(0);
});

test.describe("by keys", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    // R173: Report a problem is the second row (after the first-start tips), so About is digit 3, Why trust it (R174) digit 4 and Parts digit 5
    await tap(page, ["help", "d8"]);
  });

  test("Help and about: About N62, Parts we use and (R131) Desktop keys; digit 1 shows the name, the version, GPL-3.0-or-later and the source URL", async ({ page }) => {
    await expect(rows(page)).toHaveCount(6);
    await expect(row(page, "about")).toContainText("About N62");
    await expect(row(page, "trust")).toContainText("Why trust it");
    await expect(row(page, "parts")).toContainText("Parts we use and their licences");
    await expect(row(page, "keys")).toContainText("Desktop keys");
    await tap(page, ["d3"]);
    await expect(title(page)).toHaveText("Settings › Help and about › About");
    await expect(row(page, "version")).toContainText(version);
    await expect(row(page, "licence")).toContainText("GPL-3.0-or-later");
    await expect(row(page, "source")).toContainText("https://github.com/n62-dev/n62");
    for (const r of await rows(page).allInnerTexts()) expect(r).not.toMatch(/\b(HP|Prime)\b/);
    await tap(page, ["esc"]);
    await expect(title(page)).toHaveText("Settings › Help and about");
  });

  test("About › Licence opens the GPL text as a level that scrolls; ▼ pages down, ◀ goes back onto the same row", async ({ page }) => {
    await sheetKey(page, ["d3", "d2"]);
    // the first licence text loads its lazy chunk; under the full run's load that took more than the default 5 s once (pipeline run 350)
    await expect(text(page)).toContainText("GNU GENERAL PUBLIC LICENSE", { timeout: 20_000 });
    await expect(title(page)).toHaveText("Help and about › About › GPL-3.0-or-later");
    await expect(page.getByTestId("sheet-count")).toHaveCount(0); // a text has no item count
    const scrolls = await text(page).evaluate((e) => e.scrollHeight > e.clientHeight * 3);
    expect(scrolls).toBe(true);
    expect(await text(page).evaluate((e) => e.scrollTop)).toBe(0);
    await sheetKey(page, ["down"]);
    await expect.poll(() => text(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(50);
    await sheetKey(page, ["up"]);
    await expect.poll(() => text(page).evaluate((e) => e.scrollTop)).toBe(0);
    await sheetKey(page, ["left"]);
    await expect(row(page, "licence")).toHaveAttribute("data-active", "true");
  });

  test("a digit pressed while the About data loads waits for its rows (R8): 2 2 typed at once still opens the GPL text", async ({ page }) => {
    // the full e2e run under load (pipeline run 349) lost the 2 on the level that still showed Loading…
    await page.route(/virtual:about|about-[\w-]+\.js/, async (r) => {
      await new Promise((done) => setTimeout(done, 800));
      await r.continue();
    });
    await sheetKey(page, ["d3", "d2"]);
    await expect(text(page)).toContainText("GNU GENERAL PUBLIC LICENSE");
    await expect(title(page)).toHaveText("Help and about › About › GPL-3.0-or-later");
  });

  test("Parts we use: a row per part with its licence; Enter on MPFR shows the LGPL text, on GMP both of its licences", async ({ page }) => {
    await tap(page, ["d5"]);
    await expect(title(page)).toHaveText("Settings › Help and about › Parts");
    await expect.poll(() => rows(page).count()).toBeGreaterThan(30); // the chunk loads on the first look
    const mpfr = rows(page).filter({ hasText: "MPFR 4.2.2" });
    await expect(mpfr).toContainText("LGPL-3.0-or-later");
    await mpfr.tap();
    await expect(text(page)).toContainText("GNU LESSER GENERAL PUBLIC LICENSE");
    await tap(page, ["esc"]);
    await rows(page).filter({ hasText: "GMP 6.3.0" }).tap();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).first()).toContainText("LGPL-3.0-or-later");
    await expect(rows(page).last()).toContainText("GPL-2.0-or-later");
  });
});

test("Why trust it (R174) at 360 × 740: the first line and the last are readable, the level scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  await tap(page, ["help", "d8", "d4"]);
  await expect(title(page)).toHaveText("Settings › Help and about › Why trust it");
  await expect(text(page)).toContainText("recorded answers", { timeout: 20_000 });
  await expect(text(page)).toContainText("Giac patches");
  const box = await sheet(page).boundingBox();
  const view = page.viewportSize();
  expect(box && view && box.x >= 0 && box.x + box.width <= view.width).toBe(true); // not cut at the sides
  const t = text(page);
  expect(await t.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true); // longer than the level: it scrolls
  // the first line sits inside the text's box at the top
  const first = await t.evaluate((e) => {
    const r = document.createRange();
    r.setStart(e.firstChild as Node, 0);
    r.setEnd(e.firstChild as Node, 1);
    const b = r.getBoundingClientRect(), c = e.getBoundingClientRect();
    return b.top >= c.top - 1 && b.bottom <= c.bottom + 1 && b.left >= c.left - 1 && b.right <= c.right + 1;
  });
  expect(first).toBe(true);
  await sheetKey(page, ["down", "down", "down", "down", "down", "down"]);
  await expect.poll(() => t.evaluate((e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 1)).toBe(true);
  await expect(t).toContainText("Trap 2 is in RAD.");
  // the last line sits inside the text's box at the bottom
  const last = await t.evaluate((e) => {
    const n = e.lastChild as Node, len = (n.textContent ?? "").length;
    const r = document.createRange();
    r.setStart(n, Math.max(0, len - 1));
    r.setEnd(n, len);
    const b = r.getBoundingClientRect(), c = e.getBoundingClientRect();
    return b.top >= c.top - 1 && b.bottom <= c.bottom + 1 && b.right <= c.right + 1;
  });
  expect(last).toBe(true);
  await sheetKey(page, ["left"]);
  await expect(row(page, "trust")).toHaveAttribute("data-active", "true");
});

test.describe("by touch", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await page.getByTestId("chip-format").tap(); // Settings › Mode (R927); ‹ up to Settings
    await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
    await row(page, "help").tap();
  });

  test("Parts we use: the highlighted part's copyright line shows under the list; a tap opens its licence; the text scrolls by touch wheel", async ({ page }) => {
    await row(page, "parts").tap();
    const giac = rows(page).filter({ hasText: "Giac 2.1.0" });
    await expect(giac).toContainText("GPL-3.0-or-later");
    await giac.tap();
    await expect(title(page)).toHaveText("Help and about › Parts › GPL-3.0-or-later");
    await expect(text(page)).toContainText("GNU GENERAL PUBLIC LICENSE");
    await text(page).hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => text(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
    await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
    await expect(title(page)).toHaveText("Settings › Help and about › Parts");
  });

  test("About N62: Credits opens a text; × closes the sheet", async ({ page }) => {
    await row(page, "about").tap();
    await row(page, "credits").tap();
    await expect(text(page)).toContainText("Giac");
    await expect(text(page)).toContainText("libqalculate by Hanna Knutsson for the names and titles of units and constants and for their numbers");
    await expect(text(page)).toContainText("find/factors.yaml");
    await sheet(page).getByRole("button", { name: "Close" }).tap();
    await expect(sheet(page)).toHaveCount(0);
  });
});

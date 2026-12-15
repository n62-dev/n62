// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S57 probe (2026-12-03): app results reused in Home. Solve's root of x·eˣ = 5 and Function's root of x² − 2 copied
// (☰ Copy) and pasted on Home's line, then used (x·eˣ must give 5, x² must give 2); each value of the linreg and stats1
// sheets put on the line as a chip and entered (the chip must be worth its full value). Prints PROBE lines; asserts
// nothing; hunt-maths-apps.py has the oracle values. Copy into app/test/ and run there:
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-maths-apps.spec.ts --project=chromium-phone --no-deps --reporter=line`
import { expect, test, type Page } from "@playwright/test";
import { menuItem, open, sheetKey, systemPaste, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(180_000);
const rows = (page: Page) => page.locator("article.item[data-status]");
const settled = (page: Page) => page.evaluate(() => { const s = window.n62.session; const l = s.view === "home" ? s.home : s.cas; return s.busy ? -1 : l.length; });
const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());

async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
async function rowText(page: Page): Promise<string> {
  const r = rows(page).last();
  const res = r.locator(".result");
  const text = (await res.count()) ? await res.first().getAttribute("data-text") : (await r.textContent())?.replace(/\s+/g, " ").trim();
  const m = r.locator('[data-testid="mark"]');
  return `${await r.getAttribute("data-status")} ${text} [${(await m.count()) ? await m.first().getAttribute("data-mark") : "none"}]`;
}
async function enter(page: Page, ids: string[]): Promise<string> {
  const n = await settled(page);
  await tap(page, ids);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBeGreaterThan(n).catch(() => {});
  return (await settled(page)) > n ? rowText(page) : "no row";
}

test("Solve root to Home by Copy and Paste", async ({ page }) => {
  await ready(page);
  await tap(page, ["@place", "d4", "@symb"]);
  await tap(page, ["x", "shift", "ln", "x", "right", "shift", "dot", "d5", "enter", "@num"]);
  const row = page.locator('[data-testid="solve-table"] tr[data-name="x"]');
  await expect(row).toBeVisible();
  await row.locator("th button").tap();
  await tap(page, ["shift", "esc", "d1", "enter", "@menu", "d1"]);
  await expect(row.locator("td")).toHaveText("1.32672466524");
  await menuItem(page, "copy");
  const text = await clipboard(page);
  await tap(page, ["@home"]);
  await page.waitForTimeout(300);
  await systemPaste(page);
  await tap(page, ["mul", "shift", "ln"]);
  await systemPaste(page);
  await page.waitForTimeout(200);
  const line = await page.evaluate(() => window.n62.entry.value);
  console.log(`PROBE | Solve copy | ${text} | line ${line} | x·e^x → ${await enter(page, ["enter"])}`);
});
test("Function root to Home by Copy and Paste", async ({ page }) => {
  await ready(page);
  await tap(page, ["@symb"]);
  await tap(page, ["x", "pow", "d2", "right", "sub", "d2", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, Array<string>(10).fill("right"));
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await menuItem(page, "copy");
  await expect.poll(() => clipboard(page)).not.toBe("");
  const text = await clipboard(page);
  await tap(page, ["@home"]);
  await page.waitForTimeout(300);
  await systemPaste(page);
  console.log(`PROBE | Function copy | ${text} | x² → ${await enter(page, ["sq", "enter"])}`);
  await systemPaste(page);
  console.log(`PROBE | Function copy | x²−2 → ${await enter(page, ["sq", "sub", "d2", "enter"])}`);
});
const LISTS: [string, string][] = [
  ["linreg", "\\operatorname{linreg}\\left(\\left\\{1,2,3,4,5\\right\\},\\left\\{2.1,3.9,6.2,7.8,10.1\\right\\}\\right)"],
  ["stats1", "\\operatorname{stats1}\\left(\\left\\{1.5,2.25,3.7,4.1,7\\right\\}\\right)"],
];
for (const [name, latex] of LISTS)
  test(`${name}: every sheet value as a chip`, async ({ page }) => {
    await ready(page);
    await page.evaluate((l) => window.n62.entry.set(l), latex);
    console.log(`PROBE | ${name} row | ${await enter(page, ["enter"])}`);
    const src = (await rows(page).count()) - 1;
    const menu = page.getByTestId("menu");
    await rows(page).nth(src).locator(".result").tap();
    await rows(page).nth(src).locator(".result").tap();
    await expect(menu).toBeVisible();
    const items = await menu.locator("[data-id]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-id")}=${e.querySelector(".value")?.textContent?.trim()}`));
    await tap(page, ["esc"]);
    for (const [i, it] of items.entries()) {
      if (i > 8) break;
      await tap(page, ["esc"]); // drops a pick
      await rows(page).nth(src).locator(".result").tap();
      if (!(await menu.isVisible())) await rows(page).nth(src).locator(".result").tap();
      await expect(menu).toBeVisible({ timeout: 3000 });
      await sheetKey(page, [`d${i + 1}`]);
      await page.waitForTimeout(200);
      const line = await page.evaluate(() => window.n62.entry.value);
      console.log(`PROBE | ${name} | ${it} | line ${line} | → ${await enter(page, ["enter"])}`);
    }
  });

// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S57 probe (2026-12-03): a result reused in a new line, in Home and CAS: picked (tap, Enter) as a chip, copied and
// pasted, stored, Ans, recalled, after a view switch, a reload, a row's removal and its Undo, and the line's Undo and Redo;
// in FIX 4 and after Fmt (the chip must carry the full digits). Prints PROBE lines (the line put on the entry and the
// row Enter makes, with its mark); asserts nothing. Copy into app/test/ and run there:
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-maths-reuse.spec.ts --project=chromium-phone --no-deps --reporter=line`
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(120_000);

const rows = (page: Page) => page.locator("article.item[data-status]");
const settled = (page: Page) => page.evaluate(() => { const s = window.n62.session; const l = s.view === "home" ? s.home : s.cas; return s.busy ? -1 : l.length; });

async function ready(page: Page, reload = false): Promise<void> {
  if (reload) await page.reload();
  else {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
  }
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
}
/** Keys (spec ids) then Enter, waiting for the new row. */
async function keys(page: Page, ids: string[]): Promise<void> {
  const n = await settled(page);
  await tap(page, [...ids, "enter"]);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBe(n + 1);
}
async function submit(page: Page, latex: string): Promise<void> {
  const n = await settled(page);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBe(n + 1);
}
async function state(r: ReturnType<typeof rows>): Promise<string> {
  const res = r.locator(".result");
  const text = (await res.count()) ? await res.first().getAttribute("data-text") : (await r.textContent())?.replace(/\s+/g, " ").trim();
  const m = r.locator('[data-testid="mark"]');
  const mark = (await m.count()) ? `${await m.first().getAttribute("data-mark")}${(await m.first().textContent())?.trim()}` : "none";
  return `${text} [${mark}]`;
}
/** A row's result picked and put on the line (tap, Enter); `k` counts from the oldest drawn row. */
async function pick(page: Page, k: number, part: "result" | "in" = "result"): Promise<void> {
  await rows(page).nth(k).locator(part === "result" ? ".result" : ".in").tap();
  await tap(page, ["enter"]);
  await page.waitForTimeout(300);
}
async function report(page: Page, name: string, ids: string[]): Promise<void> {
  const line = await page.evaluate(() => window.n62.entry.value);
  const n = await settled(page);
  await tap(page, ids);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBeGreaterThan(n).catch(() => {});
  const got = (await settled(page)) > n ? await state(rows(page).last()) : `no row; line now ${await page.evaluate(() => window.n62.entry.value)}`;
  console.log(`PROBE | ${name} | line ${line} | → ${got}`);
}
const third = ["d1", "div", "d3", "right"];

test("chip of 1/3, ×3 and ×3−1", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  console.log(`PROBE | source | ${await state(rows(page).last())}`);
  await pick(page, 0);
  await report(page, "chip ×3", ["mul", "d3", "enter"]);
  await pick(page, 0);
  await report(page, "chip ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
  await keys(page, ["shift", "add", "mul", "d3"]).catch(() => {});
  console.log(`PROBE | Ans×3 after | ${await state(rows(page).last())}`);
});
test("chip after a view switch and back", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await submit(page, "x+1");
  await page.evaluate(() => window.n62.session.setView("home"));
  await page.waitForTimeout(300);
  await pick(page, 0);
  await report(page, "after switch chip ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
});
test("chip after a reload", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  await page.evaluate(() => window.n62.session.flushHistory());
  await ready(page, true);
  await pick(page, 0);
  await report(page, "after reload chip ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
});
test("Copy and Paste of a result, Home 1/3 and FIX 4 2/3", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  await rows(page).nth(0).locator(".result").tap();
  await tap(page, ["shift", "select"]);
  await page.waitForTimeout(400);
  console.log(`PROBE | clipboard of 1/3 | ${await page.evaluate(() => navigator.clipboard.readText())}`);
  await tap(page, ["shift", "deselect"]);
  await page.waitForTimeout(300);
  await report(page, "paste ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
  await page.evaluate(() => { const st = window.n62.session.settings as unknown as Record<string, unknown>; st.format = "fix"; st.fixDecimals = 4; });
  await keys(page, ["d2", "div", "d3", "right"]);
  const k = (await rows(page).count()) - 1;
  console.log(`PROBE | FIX4 source | ${await state(rows(page).last())}`);
  await rows(page).nth(k).locator(".result").tap();
  await tap(page, ["shift", "select"]);
  await page.waitForTimeout(400);
  console.log(`PROBE | clipboard of FIX4 2/3 | ${await page.evaluate(() => navigator.clipboard.readText())}`);
  await tap(page, ["shift", "deselect"]);
  await page.waitForTimeout(300);
  await report(page, "FIX4 paste ×3", ["mul", "d3", "enter"]);
  await pick(page, k);
  await report(page, "FIX4 chip ×3", ["mul", "d3", "enter"]);
});
test("Fmt SCI then the chip", async ({ page }) => {
  await ready(page);
  await keys(page, ["d2", "div", "d3", "right"]);
  await tap(page, ["fmt"]);
  await page.waitForTimeout(300);
  console.log(`PROBE | after Fmt | ${await state(rows(page).last())}`);
  await pick(page, 0);
  await report(page, "Fmt chip ×3−2", ["mul", "d3", "sub", "d2", "enter"]);
  await tap(page, ["frac"]); // empty line: the last result to its fraction
  await page.waitForTimeout(300);
  console.log(`PROBE | after a b/c | ${await state(rows(page).last())}`);
});
test("Store then the name", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  await tap(page, ["shift", "emark"]);
  await page.getByTestId("store").locator('[data-id="name:B"]').tap();
  await page.waitForTimeout(500);
  console.log(`PROBE | stored | ${await state(rows(page).last())}`);
  await submit(page, "B\\times3-1");
  console.log(`PROBE | B×3−1 | ${await state(rows(page).last())}`);
});
test("removal, Undo, recall of an input with a chip", async ({ page }) => {
  await ready(page);
  await keys(page, ["d7"]);
  await keys(page, third);
  await pick(page, 1);
  await keys(page, ["add", "d1"]); // 4/3 via the chip of row 1
  console.log(`PROBE | chip row | ${await state(rows(page).last())} input ${await rows(page).last().locator(".in").getAttribute("data-latex").catch(() => "?")}`);
  await page.evaluate(() => { const s = window.n62.session; s.removeItem(s.home[0]); });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await page.evaluate(() => window.n62.session.setView("home"));
  await page.waitForTimeout(300);
  const last = (await rows(page).count()) - 1;
  await pick(page, last, "in");
  await report(page, "recall after removal + switch", ["enter"]);
  await page.evaluate(() => { const s = window.n62.session; s.removeItem(s.home[0]); }); // the 1/3 row itself
  await page.waitForTimeout(300);
  const l2 = (await rows(page).count()) - 1;
  await pick(page, l2, "in");
  await report(page, "recall after its source row was removed", ["enter"]);
  await page.evaluate(() => window.n62.session.undoRemoved());
  await page.waitForTimeout(300);
  const l3 = (await rows(page).count()) - 1;
  await pick(page, l3, "in");
  await report(page, "recall after Undo of the removal", ["enter"]);
});
test("line Undo and Redo around a chip", async ({ page }) => {
  await ready(page);
  await keys(page, third);
  await pick(page, 0);
  await tap(page, ["mul", "d3", "undo", "undo", "redo", "redo"]);
  await report(page, "chip ×3 undo undo redo redo", ["sub", "d1", "enter"]);
  await pick(page, 0);
  await tap(page, ["undo"]);
  await tap(page, ["redo"]);
  await report(page, "chip undone and redone, ×3", ["mul", "d3", "enter"]);
});
test("CAS: chips of 1/3, x+1 and sqrt(2)", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await submit(page, "\\frac{1}{3}");
  await submit(page, "x+1");
  await submit(page, "\\sqrt{2}");
  await pick(page, 0);
  await report(page, "CAS chip 1/3 ×3", ["mul", "d3", "enter"]);
  await pick(page, 1);
  await report(page, "CAS chip x+1 ×2", ["mul", "d2", "enter"]);
  await pick(page, 2);
  await report(page, "CAS chip sqrt2 ^2", ["sq", "enter"]);
  await page.evaluate(() => window.n62.session.setView("home"));
  await submit(page, "\\sqrt{2}");
  await pick(page, 0);
  await report(page, "Home chip sqrt2 ^2 −2", ["sq", "sub", "d2", "enter"]);
});
test("what a Home row keeps for its chip: √2, 1/3, π, 2^0.5, ln 2", async ({ page }) => {
  await ready(page);
  for (const l of ["\\sqrt{2}", "\\frac{1}{3}", "\\pi", "2^{0.5}", "\\ln\\left(2\\right)", "\\sqrt{8}"]) {
    await submit(page, l);
    const it = await page.evaluate(() => { const s = window.n62.session; const i = s.home.at(-1) as unknown as Record<string, unknown>; return JSON.stringify({ full: i.full, exact: i.exact, chip: s.chipFor(s.home.at(-1)!) }); });
    await pick(page, (await rows(page).count()) - 1);
    await report(page, `${l} chip² −(${l})² | kept ${it}`, ["sq", "enter"]);
  }
});
test("angle mode: a DEG chip used in RAD, a DEG input recalled in RAD", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await submit(page, "\\arcsin\\left(0.5\\right)");
  console.log(`PROBE | DEG asin(0.5) | ${await state(rows(page).last())}`);
  await submit(page, "\\sin\\left(30\\right)");
  await page.evaluate(() => window.n62.session.setAngle("rad"));
  await pick(page, 0);
  await pick(page, 0);
  await report(page, "RAD: DEG asin chip ×1", ["mul", "d1", "enter"]);
  await page.evaluate(() => window.n62.entry.clear());
  await pick(page, 1, "in");
  await report(page, "RAD: recall of DEG sin(30)", ["enter"]);
  console.log(`PROBE | its row | ${(await rows(page).last().textContent())?.replace(/\s+/g, " ").trim()}`);
});
test("decimal comma: 1/3, Copy, Paste, ×3−1; chip ×3−1", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  await keys(page, third);
  console.log(`PROBE | comma source | ${await state(rows(page).last())}`);
  await rows(page).nth(0).locator(".result").tap();
  await tap(page, ["shift", "select"]);
  await page.waitForTimeout(400);
  console.log(`PROBE | comma clipboard | ${await page.evaluate(() => navigator.clipboard.readText())}`);
  await tap(page, ["shift", "deselect"]);
  await page.waitForTimeout(300);
  await report(page, "comma paste ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
  await pick(page, 0);
  await report(page, "comma chip ×3−1", ["mul", "d3", "sub", "d1", "enter"]);
});

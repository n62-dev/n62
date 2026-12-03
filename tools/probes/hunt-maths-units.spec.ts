// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S57 probe (2026-12-03): units and σ reused. Home lines with `\unit` and `\pfx` chips (as Find puts them); the
// unit view's results (72 km/h → m/s; 12.34 ± 0.05 m × 3.2 ± 0.1 m) brought back as Home rows, then picked as a chip and
// used again (×2), copied, and recalled after a view switch; how the σ chip draws on the line. Prints PROBE lines;
// asserts nothing. Copy into app/test/ and run there:
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-maths-units.spec.ts --project=chromium-phone --no-deps --reporter=line`
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(180_000);
const rows = (page: Page) => page.locator("article.item[data-status]");
const settled = (page: Page) => page.evaluate(() => { const s = window.n62.session; const l = s.view === "home" ? s.home : s.cas; return s.busy ? -1 : l.length; });
const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const result = (page: Page) => page.getByTestId("unit-result");

async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
async function plan(page: Page, steps: string): Promise<void> {
  for (const s of steps.split(" ")) {
    if (s.startsWith("↑")) await flick(page, s.slice(1), "up");
    else await tap(page, [s]);
  }
}
async function rowText(page: Page): Promise<string> {
  const r = rows(page).last();
  const res = r.locator(".result");
  const text = (await res.count()) ? await res.first().getAttribute("data-text") : (await r.textContent())?.replace(/\s+/g, " ").trim();
  const m = r.locator('[data-testid="mark"]');
  const mark = (await m.count()) ? `${await m.first().getAttribute("data-mark")}` : "none";
  const note = ` row: ${(await r.textContent())?.replace(/\s+/g, " ").trim().slice(0, 160)}`;
  const sigma = await page.evaluate(() => { const s = window.n62.session; const it = (s.view === "home" ? s.home : s.cas).at(-1); return it ? String(s.sigma(it)) : "-"; });
  return `${await r.getAttribute("data-status")} ${text} [${mark}] σ line: ${sigma}${note}`;
}
async function run(page: Page, latex: string): Promise<string> {
  const n = await settled(page);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBe(n + 1).catch(() => {});
  return (await settled(page)) === n + 1 ? rowText(page) : "no row";
}
/** The last Home row's result picked, Enter (on the line), then keys and Enter. */
async function reuse(page: Page, name: string, ids: string[], keep = false): Promise<void> {
  if (!keep) await page.evaluate(() => window.n62.entry.clear());
  const k = (await rows(page).count()) - 1;
  if ((await rows(page).nth(k).locator(".result").count()) === 0) return console.log(`PROBE | ${name} | no result to pick`);
  await rows(page).nth(k).locator(".result").tap();
  await tap(page, ["enter"]);
  await page.waitForTimeout(300);
  const line = await page.evaluate(() => window.n62.entry.value);
  const drawn = await page.evaluate(() => (window.n62.entry.field as unknown as HTMLElement).shadowRoot?.textContent?.replace(/\s+/g, " ").slice(0, 120));
  const n = await settled(page);
  await tap(page, [...ids, "enter"]);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBeGreaterThan(n).catch(() => {});
  console.log(`PROBE | ${name} | line ${line} | drawn ${drawn} | → ${(await settled(page)) > n ? await rowText(page) : "no row"}`);
}

test("Home lines with unit and prefix chips", async ({ page }) => {
  await ready(page);
  const M = "\\unit{m}{\\mathrm{m}}", S = "\\unit{s}{\\mathrm{s}}", K = "\\pfx{k}{\\mathrm{k}}", FT = "\\unit{ft}{\\mathrm{ft}}", N = "\\unit{N}{\\mathrm{N}}";
  for (const l of [`5${K}${M}`, `5${K}${M}\\times2`, `\\frac{72${K}${M}}{2${S}}`, `3${FT}`, `3${FT}+1${M}`, `2${N}\\times3${M}`, `1${M}+1${S}`, `5${K}${M}-4999${M}`, `\\sqrt{16${M}^{2}}`, `10\\unit{percent}{\\mathrm{\\%}}\\times50`])
    console.log(`PROBE | home | ${l} | ${await run(page, l)}`);
  await run(page, `5${K}${M}`);
  await reuse(page, "Home 5 km chip ×2", ["mul", "d2"]);
  await page.evaluate(() => window.n62.session.setView("cas"));
  for (const l of [`5${K}${M}`, `3${FT}+1${M}`]) console.log(`PROBE | cas | ${l} | ${await run(page, l)}`);
});
test("unit view 72 km/h → m/s, back on Home, reused", async ({ page }) => {
  await ready(page);
  await plan(page, "d7 d2");
  await flick(page, "tmpl", "up");
  await up(page);
  await plan(page, "d4 d9 div ↑d3 ↑enter");
  await expect(result(page)).toBeVisible();
  await page.getByTestId("unit-alt").filter({ hasText: /^m\/s$/ }).tap();
  await expect(result(page)).toHaveAttribute("data-text", "20");
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  console.log(`PROBE | unit row | ${await rowText(page)}`);
  await reuse(page, "20 m/s chip after the kept 72 ×2", ["mul", "d2"], true);
  await reuse(page, "20 m/s row's chip... (the 2880 row) ×1", ["mul", "d1"]);
  await page.evaluate(() => window.n62.session.removeItem(window.n62.session.home[window.n62.session.home.length - 1]));
  await page.evaluate(() => window.n62.session.removeItem(window.n62.session.home[window.n62.session.home.length - 1]));
  await page.waitForTimeout(300);
  console.log(`PROBE | after removing two | ${await rowText(page)}`);
  await reuse(page, "20 m/s chip alone ×2", ["mul", "d2"]);
  await reuse(page, "the 20 m/s ×2 row's chip +1", ["add", "d1"]);
  await page.evaluate(() => window.n62.session.setView("cas"));
  await page.evaluate(() => window.n62.session.setView("home"));
  await page.waitForTimeout(300);
  const k = (await rows(page).count()) - 1;
  await rows(page).nth(k).locator(".in").tap();
  await tap(page, ["enter"]);
  await page.waitForTimeout(300);
  const line = await page.evaluate(() => window.n62.entry.value);
  const n = await settled(page);
  await tap(page, ["enter"]);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBeGreaterThan(n).catch(() => {});
  console.log(`PROBE | recall after switch | line ${line} | → ${await rowText(page)}`);
});
test("unit view σ product, back on Home, reused", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "d2", "dot", "d3", "d4", "shift", "comma", "d0", "dot", "d0", "d5"]);
  await tap(page, ["mul", "d3", "dot", "d2", "shift", "comma", "d0", "dot", "d1"]);
  await flick(page, "tmpl", "up");
  await up(page);
  await plan(page, "d9 enter d9 ↑enter");
  await expect(result(page)).toBeVisible();
  console.log(`PROBE | σ view | ${await result(page).getAttribute("data-text")} | ${(await page.getByTestId("unit-sub").textContent())?.trim()}`);
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  console.log(`PROBE | σ row | ${await rowText(page)}`);
  await reuse(page, "σ chip ×2", ["mul", "d2"]);
  await reuse(page, "σ chip of the ×2 row, −0", ["sub", "d0"]);
  // Home σ directly (no units), chip ×2 and chip − chip
  console.log(`PROBE | home σ | ${await run(page, "12.34\\pm0.05\\times3.2\\pm0.1")}`);
  await reuse(page, "home σ chip ×2", ["mul", "d2"]);
});
/** 9.81 ± 0.01, the units key, the unit typed by `unitKeys` ("" for none), Eval, Esc: the Home row. */
async function sigmaRow(page: Page, unitKeys: string): Promise<void> {
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["d9", "dot", "d8", "d1", "shift", "comma", "d0", "dot", "d0", "d1"]);
  await flick(page, "tmpl", "up");
  await up(page);
  await plan(page, `${unitKeys}${unitKeys ? " " : ""}↑enter`);
  await expect(result(page)).toBeVisible();
  console.log(`PROBE | σ view ${unitKeys || "no unit"} | ${await result(page).getAttribute("data-text")} | ${(await page.getByTestId("unit-sub").textContent().catch(() => ""))?.trim()}`);
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  console.log(`PROBE | σ row ${unitKeys || "no unit"} | ${await rowText(page)}`);
}
for (const [name, keys] of [["no unit", ""], ["m", "d9"]] as const)
  test(`σ 9.81 ± 0.01 (${name}): chip ×2, Ans ×2, chip + 0`, async ({ page }) => {
    await ready(page);
    await sigmaRow(page, keys);
    await reuse(page, `σ ${name} chip ×2`, ["mul", "d2"]);
    await sigmaRow(page, keys);
    await reuse(page, `σ ${name} chip +0`, ["add", "d0"]);
    await sigmaRow(page, keys);
    await page.evaluate(() => window.n62.entry.clear());
    const n = await settled(page);
    await tap(page, ["shift", "add", "mul", "d2", "enter"]);
    await expect.poll(() => settled(page), { timeout: 20_000 }).toBeGreaterThan(n).catch(() => {});
    console.log(`PROBE | σ ${name} Ans ×2 | ${await rowText(page)}`);
  });
/** A unit view visit with m on 9.81 ± 0.01, Esc, then the line cleared `how`, then 2 and the units key: what the view's line holds. */
for (const how of ["esc key", "shift esc (Clear)", "enter on Home", "bksp to empty"] as const)
  test(`slots after a visit, line cleared by ${how}`, async ({ page }) => {
    await ready(page);
    await tap(page, ["d9", "dot", "d8", "d1"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await plan(page, "d9 ↑enter");
    await expect(result(page)).toBeVisible();
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    const kept = await page.evaluate(() => window.n62.entry.value);
    if (how === "esc key") await tap(page, ["esc"]);
    else if (how === "shift esc (Clear)") await tap(page, ["shift", "esc"]);
    else if (how === "enter on Home") await tap(page, ["enter"]);
    else for (let i = 0; i < 12 && (await page.evaluate(() => window.n62.entry.value)) !== ""; i++) await tap(page, ["bksp"]);
    await page.waitForTimeout(300);
    const cleared = await page.evaluate(() => window.n62.entry.value);
    await tap(page, ["d2"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await page.waitForTimeout(300);
    const view = await page.evaluate(() => window.n62.unitView?.field.value);
    await flick(page, "enter", "up");
    await page.waitForTimeout(800);
    const res = `${await result(page).getAttribute("data-text").catch(() => "none")} ${await result(page).getAttribute("data-unit").catch(() => "")}`;
    console.log(`PROBE | slots, ${how} | after Esc: ${kept} | cleared: ${cleared} | view line: ${view} | Eval: ${res}`);
  });
/** A visit with m, Esc, Esc; the unit row's chip × 2, Enter (Home); then 2 and the units key: does the new number get the chip's m? */
for (const after of ["chip ×2 Enter", "chip on the line only, Esc"] as const)
  test(`slots after a unit chip was used: ${after}`, async ({ page }) => {
    await ready(page);
    await tap(page, ["d9", "dot", "d8", "d1"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await plan(page, "d9 ↑enter");
    await expect(result(page)).toBeVisible();
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await tap(page, ["esc"]);
    const k = (await rows(page).count()) - 1;
    await rows(page).nth(k).locator(".result").tap();
    await tap(page, ["enter"]);
    await page.waitForTimeout(300);
    const chipLine = await page.evaluate(() => window.n62.entry.value);
    if (after === "chip ×2 Enter") await tap(page, ["mul", "d2", "enter"]);
    else await tap(page, ["esc"]);
    await page.waitForTimeout(500);
    await tap(page, ["d2"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await page.waitForTimeout(300);
    const view = await page.evaluate(() => window.n62.unitView?.field.value);
    await flick(page, "enter", "up");
    await page.waitForTimeout(800);
    const res = `${await result(page).getAttribute("data-text").catch(() => "none")} ${await result(page).getAttribute("data-unit").catch(() => "")}`;
    console.log(`PROBE | slots after ${after} | chip line: ${chipLine} | view line: ${view} | Eval: ${res}`);
  });
/** A visit with m on 9.81, Esc, the line cleared `how`, then the same 9.81 typed again and the units key: is the old m back? */
for (const how of ["esc key", "shift esc (Clear)", "enter on Home"] as const)
  test(`the same number again after ${how}`, async ({ page }) => {
    await ready(page);
    await tap(page, ["d9", "dot", "d8", "d1"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await plan(page, "d9 ↑enter");
    await expect(result(page)).toBeVisible();
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    if (how === "esc key") await tap(page, ["esc"]);
    else if (how === "shift esc (Clear)") await tap(page, ["shift", "esc"]);
    else await tap(page, ["enter"]);
    await page.waitForTimeout(300);
    const cleared = await page.evaluate(() => window.n62.entry.value);
    await tap(page, ["d9", "dot", "d8", "d1"]);
    await flick(page, "tmpl", "up");
    await up(page);
    await page.waitForTimeout(300);
    const view = await page.evaluate(() => window.n62.unitView?.field.value);
    await plan(page, "d9 ↑enter");
    await page.waitForTimeout(800);
    const res = `${await result(page).getAttribute("data-text").catch(() => "none")} ${await page.getByTestId("unit-unit").textContent().catch(() => "")}`;
    console.log(`PROBE | same number after ${how} | cleared: [${cleared}] | view line: ${view?.slice(0, 120)} | m typed, Eval: ${res}`);
  });

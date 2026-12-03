// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S57 probe (2026-12-03): the Chars sheet's cells in a line. What each cell puts on the line; each Greek letter
// as a name in Home and CAS, unstored (2·X) and stored (5 ▶ X, then 2·X: must be 10); ‰ beside a chip; ° ′ ″ in RAD and
// DEG. Prints PROBE lines; asserts nothing. Copy into app/test/ and run there:
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-maths-chars.spec.ts --project=chromium-phone --no-deps --reporter=line`
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.setTimeout(300_000);
const rows = (page: Page) => page.locator("article.item[data-status]");
const settled = (page: Page) => page.evaluate(() => { const s = window.n62.session; const l = s.view === "home" ? s.home : s.cas; return s.busy ? -1 : l.length; });
const GREEK = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "lambda", "mu", "nu", "xi", "rho", "sigma", "tau", "upsilon", "phi", "chi", "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Phi", "Psi", "Omega"];

async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
async function run(page: Page, latex: string): Promise<string> {
  const n = await settled(page);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect.poll(() => settled(page), { timeout: 20_000 }).toBe(n + 1).catch(() => {});
  if ((await settled(page)) !== n + 1) return "no row";
  const r = rows(page).last();
  const res = r.locator(".result");
  const text = (await res.count()) ? await res.first().getAttribute("data-text") : (await r.textContent())?.replace(/\s+/g, " ").trim();
  const m = r.locator('[data-testid="mark"]');
  const mark = (await m.count()) ? `${await m.first().getAttribute("data-mark")}` : "none";
  return `${r ? await r.getAttribute("data-status") : ""} ${text} [${mark}]`;
}

test("what each cell types", async ({ page }) => {
  await ready(page);
  const out: string[] = [];
  for (const id of [...GREEK, "deg", "minute", "second", "plusminus", "times", "cdot", "angle", "sqrt", "inf", "permille", "ne", "le", "ge"]) {
    await tap(page, ["shift", "vars"]);
    await sheet(page).locator(`[data-id="${id}"]`).tap();
    await page.waitForTimeout(100);
    out.push(`${id}=${await page.evaluate(() => window.n62.entry.value)}`);
    await tap(page, ["esc"]);
    await page.evaluate(() => window.n62.entry.clear?.());
    await page.waitForTimeout(50);
  }
  console.log(`PROBE | cells | ${out.join(" ")}`);
});
for (const view of ["home", "cas"] as const)
  test(`Greek names in ${view}`, async ({ page }) => {
    await ready(page);
    await page.evaluate((v) => window.n62.session.setView(v), view);
    for (const g of GREEK) {
      const free = await run(page, `2\\${g}`);
      const st = await run(page, `5\\blacktriangleright\\${g}`);
      const used = await run(page, `2\\${g}`);
      console.log(`PROBE | ${view} | ${g} | free 2·${g}: ${free} | store: ${st} | stored 2·${g}: ${used}`);
    }
  });
test("‰ and ° ′ ″", async ({ page }) => {
  await ready(page);
  const lines = ["5‰", "50\\times200‰", "\\frac{1}{3}", "\\ans‰", "100‰^{2}", "2‰!",
    "\\sin\\left(30\\degree\\right)", "30\\degree15\\prime", "30\\degree15\\prime30\\doubleprime", "\\sin\\left(30\\degree15\\prime30\\doubleprime\\right)", "1\\degree\\times180", "90\\degree-\\frac{\\pi}{2}"];
  for (const angle of ["rad", "deg"] as const) {
    await page.evaluate((a) => window.n62.session.setAngle(a), angle);
    for (const l of lines) console.log(`PROBE | ${angle} | ${l} | ${await run(page, l)}`);
  }
});

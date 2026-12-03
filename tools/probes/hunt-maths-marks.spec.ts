// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's S57 probe (2026-12-03): the mark (= ≈ ⚠) and the shown text of 41 everyday Home lines in each number format
// (STD 12 and 6 digits, FIX 4, SCI, ENG) and after a b/c (the fraction form). Prints one PROBE line per row; asserts
// nothing. tools/probes/hunt-maths-marks.py checks each line against the oracle (= only when the text is the exact value,
// the text correctly rounded). Copy into app/test/ and run there:
// `PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/hunt-maths-marks.spec.ts --reporter=line > out.txt`
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

const rows = (page: Page) => page.locator("article.item[data-status]");
/** Rows in the view's list, settled (the DOM draws a window of the newest rows only). */
const doneCount = (page: Page) => page.evaluate(() => { const s = window.n62.session; const l = s.view === "home" ? s.home : s.cas; return s.busy ? -1 : l.length; });

/** The lines (LaTeX as the keys type it); hunt-maths-marks.py holds their oracle expressions by index. */
export const LINES = [
  "\\frac{1}{3}", "\\frac{2}{3}", "0.1+0.2", "\\sqrt{2}", "\\pi", "\\exponentialE^{1}", "2^{10}", "2^{0.5}", "10^{-5}", "1.5\\times10^{3}",
  "\\sin\\left(\\frac{\\pi}{6}\\right)", "\\cos\\left(1\\right)", "\\ln\\left(2\\right)", "\\log\\left(1000\\right)", "7\\div8", "100\\div7",
  "123456789\\times987654321", "0.1\\times3", "\\frac{1}{7}", "\\frac{22}{7}", "9.81\\times2.5", "\\sqrt{16}", "20!", "2^{64}",
  "\\frac{1}{1024}", "1-0.9", "\\tan\\left(\\frac{\\pi}{4}\\right)", "-2.5\\times\\left(-4\\right)", "\\sqrt[3]{27}", "1\\div3\\times3",
  "0.000123456789012345", "6.02214076\\times10^{23}\\div1000", "\\frac{4}{3}\\pi\\times2^{3}",
  // the ⚠ and cancellation lines
  "\\exponentialE^{\\pi\\sqrt{163}}", "\\sin\\left(10^{22}\\right)", "10^{20}+1-10^{20}", "\\left(1+10^{-15}\\right)^{10^{15}}",
  "0.1+0.2-0.3", "\\sqrt{2}^{2}-2", "1-\\cos\\left(10^{-8}\\right)", "1.1^{100}",
];

async function rowState(page: Page): Promise<string> {
  const r = rows(page).last();
  const st = await r.getAttribute("data-status");
  const res = r.locator(".result");
  const text = (await res.count()) ? await res.first().getAttribute("data-text") : (await r.textContent())?.replace(/\s+/g, " ").trim();
  const m = r.locator('[data-testid="mark"]');
  const mark = (await m.count()) ? `${await m.first().getAttribute("data-mark")}${(await m.first().textContent())?.trim() ?? ""}` : "none";
  return `${st} | ${text} | ${mark}`;
}

const FORMATS: { name: string; format: string; digits: number; fix?: number; frac?: boolean }[] = [
  { name: "STD12", format: "std", digits: 12 },
  { name: "STD6", format: "std", digits: 6 },
  { name: "FIX4", format: "fix", digits: 12, fix: 4 },
  { name: "SCI12", format: "sci", digits: 12 },
  { name: "ENG8", format: "eng", digits: 8 },
  { name: "FRAC12", format: "std", digits: 12, frac: true },
  { name: "STD30", format: "std", digits: 30 },
  { name: "FIX0", format: "fix", digits: 12, fix: 0 },
  { name: "SCI3", format: "sci", digits: 3 },
];

test.setTimeout(300_000);
for (const f of FORMATS)
  test(`marks ${f.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate((s) => {
      const st = window.n62.session.settings as unknown as Record<string, unknown>;
      st.format = s.format;
      st.digits = s.digits;
      if (s.fix !== undefined) st.fixDecimals = s.fix;
    }, f);
    for (const [i, l] of LINES.entries()) {
      const n = await doneCount(page);
      await page.evaluate((x) => window.n62.session.submit(x), l);
      await expect.poll(() => doneCount(page), { timeout: 30_000 }).toBe(n + 1);
      await page.waitForTimeout(150);
      if (f.frac) {
        await tap(page, ["frac"]).catch(async (e: Error) => { await page.screenshot({ path: "test-results/hunt-frac.png" }); throw e; });
        await page.waitForTimeout(400);
      }
      console.log(`PROBE | ${f.name} | ${i} | ${l} | ${await rowState(page)}`);
    }
  });

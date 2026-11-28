// SPDX-License-Identifier: GPL-3.0-or-later
// sandra's pick-insert probe (2026-11-28, owner: "5x5, tap 6x6, insert gives 5x56x6"): what a picked history row puts on a
// line that already has text, by each path (a lit input then Enter, a lit result then Enter, Copy then Paste), and what
// Enter then evaluates. A probe, not a test: copy it into app/test/ and run it there
// (`PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test test/pick-insert.spec.ts --reporter=line`); it prints.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const rows = (page: Page) => page.locator("article.item[data-status]");
const doneCount = (page: Page) => page.locator('[data-status="done"], [data-status="error"]').count();

async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
async function line(page: Page, keys: string[]): Promise<void> {
  for (const k of keys) {
    if (k.startsWith("↑")) await flick(page, k.slice(1), "up");
    else await tap(page, [k]);
  }
}
async function row(page: Page, keys: string[]): Promise<void> {
  const n = await doneCount(page);
  await line(page, [...keys, "enter"]);
  await expect.poll(() => doneCount(page), { timeout: 20_000 }).toBe(n + 1);
}
async function lastRow(page: Page): Promise<string> {
  const r = rows(page).last();
  const st = await r.getAttribute("data-status");
  const res = (await r.locator(".result").count()) ? await r.locator(".result").getAttribute("data-text") : null;
  return `${st}: ${res ?? (await r.textContent())?.replace(/\s+/g, " ").trim()}`;
}

type How = "enter" | "tap2" | "copypaste";
interface Case {
  name: string;
  view?: "home" | "cas";
  rows: (string[] | { latex: string })[];
  line: string[];
  pick: number;
  part: "input" | "result";
  how?: How;
  caretStart?: boolean;
}
const cases: Case[] = [
  { name: "5×5 + input 6×6", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "input" },
  { name: "5×5 + input 6×6 (second tap)", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "input", how: "tap2" },
  { name: "5×5 + input 6×6 (copy, paste)", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "input", how: "copypaste" },
  { name: "5×5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "result" },
  { name: "5×5 + result 36 (copy, paste)", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "result", how: "copypaste" },
  { name: "5 + result 36 (second tap)", rows: [["d6", "mul", "d6"]], line: ["d5"], pick: 0, part: "result", how: "tap2" },
  { name: "5 + result 1÷3 (Home, copy, paste)", rows: [["d1", "div", "d3"]], line: ["d5"], pick: 0, part: "result", how: "copypaste" },
  { name: "5 + result -3 (copy, paste)", rows: [["d2", "sub", "d5"]], line: ["d5"], pick: 0, part: "result", how: "copypaste" },
  { name: "5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5"], pick: 0, part: "result" },
  { name: "5 + input 6×6", rows: [["d6", "mul", "d6"]], line: ["d5"], pick: 0, part: "input" },
  { name: "2+ + input 3×4", rows: [["d3", "mul", "d4"]], line: ["d2", "add"], pick: 0, part: "input" },
  { name: "2× + input 3+4", rows: [["d3", "add", "d4"]], line: ["d2", "mul"], pick: 0, part: "input" },
  { name: "2× + result 7 of 3+4", rows: [["d3", "add", "d4"]], line: ["d2", "mul"], pick: 0, part: "result" },
  { name: "3+4 then 2÷ + input", rows: [["d3", "add", "d4"]], line: ["d2", "div"], pick: 0, part: "input" },
  { name: "sin( + input 3+4", rows: [["d3", "add", "d4"]], line: ["sin"], pick: 0, part: "input" },
  { name: "sin( + result 7", rows: [["d3", "add", "d4"]], line: ["sin"], pick: 0, part: "result" },
  { name: "caret at start of 5×5 + input 6×6", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "input", caretStart: true },
  { name: "caret at start of 5×5 + input 2+3", rows: [["d2", "add", "d3"]], line: ["d5", "mul", "d5"], pick: 0, part: "input", caretStart: true },
  { name: "caret at start of 5×5 + result 36", rows: [["d6", "mul", "d6"]], line: ["d5", "mul", "d5"], pick: 0, part: "result", caretStart: true },
  { name: "5 + result -3 (2-5)", rows: [["d2", "sub", "d5"]], line: ["d5"], pick: 0, part: "result" },
  { name: "5 + input 2-5", rows: [["d2", "sub", "d5"]], line: ["d5"], pick: 0, part: "input" },
  { name: "5 + input (−)3", rows: [["neg", "d3"]], line: ["d5"], pick: 0, part: "input" },
  { name: "5× + input (−)3", rows: [["neg", "d3"]], line: ["d5", "mul"], pick: 0, part: "input" },
  { name: "5^ + input 2+1", rows: [["d2", "add", "d1"]], line: ["d5", "pow"], pick: 0, part: "input" },
  { name: "5 + result 1÷3 (Home)", rows: [["d1", "div", "d3"]], line: ["d5"], pick: 0, part: "result" },
  { name: "5 + input 1÷3 (Home)", rows: [["d1", "div", "d3"]], line: ["d5"], pick: 0, part: "input" },
  { name: "CAS 5 + result 1/3", view: "cas", rows: [{ latex: "\\frac{1}{3}" }], line: ["d5"], pick: 0, part: "result" },
  { name: "CAS 2 + input x+1", view: "cas", rows: [["x", "add", "d1"]], line: ["d2"], pick: 0, part: "input" },
  { name: "CAS 2 + result x+1", view: "cas", rows: [["x", "add", "d1"]], line: ["d2"], pick: 0, part: "result" },
  { name: "CAS 2× + input x+1", view: "cas", rows: [["x", "add", "d1"]], line: ["d2", "mul"], pick: 0, part: "input" },
  { name: "CAS 2 + result matrix", view: "cas", rows: [{ latex: "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}" }], line: ["d2"], pick: 0, part: "result" },
  { name: "CAS 2 + input matrix", view: "cas", rows: [{ latex: "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}" }], line: ["d2"], pick: 0, part: "input" },
];

test.setTimeout(60_000);
for (const c of cases)
  test(c.name, async ({ page }) => {
    await ready(page);
    if (c.view) await page.evaluate((v) => window.n62.session.setView(v), c.view);
    for (const r of c.rows) {
      if (Array.isArray(r)) await row(page, r);
      else {
        const n = await doneCount(page);
        await page.evaluate((l) => window.n62.session.submit(l), r.latex);
        await expect.poll(() => doneCount(page), { timeout: 20_000 }).toBe(n + 1);
      }
    }
    const rowText = await lastRow(page);
    const inputText = await rows(page).nth(c.pick).locator(".in").textContent();
    await line(page, c.line);
    if (c.caretStart) await page.evaluate(() => void ((window.n62.entry.field as unknown as { position: number }).position = 0));
    const before = await page.evaluate(() => window.n62.entry.value);
    const target = rows(page).nth(c.pick).locator(c.part === "input" ? ".in" : ".result");
    const how = c.how ?? "enter";
    if (how === "copypaste") {
      await target.tap();
      await tap(page, ["shift", "select"]); // Copy (the lit part)
      await page.waitForTimeout(300);
      if (c.caretStart) await page.evaluate(() => void ((window.n62.entry.field as unknown as { position: number }).position = 0));
      await tap(page, ["shift", "deselect"]); // Paste
    } else {
      await target.tap();
      if (how === "tap2") await target.tap();
      else await tap(page, ["enter"]);
    }
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => window.n62.entry.value);
    const n = await doneCount(page);
    await tap(page, ["enter"]);
    await expect.poll(() => doneCount(page), { timeout: 6_000 }).toBeGreaterThan(n).catch(() => {});
    const value = (await doneCount(page)) > n ? await lastRow(page) : `no new row; screen says: ${await page.evaluate(() => [...document.querySelectorAll('[data-testid="notice"], [data-testid="entry-error"], [role="status"], [role="alert"]')].map((e) => e.textContent?.trim()).filter(Boolean).join(" / "))}`;
    console.log(`PROBE | ${c.name} | row: ${rowText} input: ${inputText?.trim()} | before: ${before} | after: ${after} | Enter → ${value}`);
  });

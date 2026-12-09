// SPDX-License-Identifier: GPL-3.0-or-later
// R370 (owner, 2026-11-16: "F1…F0 callable from Home"): a Function slot that compiles is a function Home and CAS call by
// name, picked in Vars (its call form, R117). The real engine. Expected values derived: 2.5² + 1 = 7.25 (exact, `=`);
// t² + 1 for CAS's free t; 2³ = 8. A cleared slot answers as a free name does (the package's step 1, recorded on phase-1:
// `\operatorname{F9}\left(2.5\right)` with no slot F9 gives `F9(5/2)` in Home and in CAS): `F1(5/2)`, never a stale 7.25.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, menuItem, open, tap } from "./helpers.ts";

const find = (page: Page) => page.getByTestId("find");
const fnRow = (page: Page) => find(page).locator('[role^="menuitem"][data-id="userfn:F1"]');
const done = (page: Page) => page.locator('[data-status="done"]');
const keys = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(async () => {
    const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
    return (JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> }).keys;
  });

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
}
/** Vars, the F1 row (listed as a function), its call form on the line, then `digits` and Enter. */
async function callF1(page: Page, digits: string[], rows: number): Promise<void> {
  await tap(page, ["vars"]);
  await expect(fnRow(page)).toBeVisible();
  await fnRow(page).tap();
  await expect(find(page)).toBeHidden();
  await tap(page, [...digits, "enter"]);
  await expect(done(page)).toHaveCount(rows);
}
/** Symb's F1 typed afresh (the line holds the stored text: Shift + Esc, Clear, empties it first). */
async function setF1(page: Page, keysIn: string[], latex: RegExp): Promise<void> {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["shift", "esc", ...keysIn, "enter"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", latex);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await ready(page);
});

test("F1 = x²+1 in Symb: Home F1(2.5) by Vars = 7.25, CAS F1(t) = t²+1, x³ then 8, kept after a reload, gone after Clear; counted", async ({ page }) => {
  await setF1(page, ["x", "sq", "add", "d1"], /^x\^2\+1$/);
  await expect.poll(async () => (await keys(page))["event:slot-define"]).toBe(1);
  await tap(page, ["@home"]);
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "home");
  await callF1(page, ["d2", "dot", "d5"], 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7.25");
  await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "=");
  await expect.poll(async () => (await keys(page))["event:slot-call"]).toBe(1);
  expect((await keys(page))["event:slot-define"]).toBe(1);
  expect(await page.evaluate(() => window.n62.session.userNames.find((n) => n.name === "F1")?.kind)).toBe("fn");

  await tap(page, ["@cas"]);
  await callF1(page, ["alpha", "div"], 1); // Alpha + the ÷ key types t in CAS (G2 item 45); CAS has its own rows
  await expect(lastResult(page)).toHaveAttribute("data-text", "t^2+1");
  await expect.poll(async () => (await keys(page))["event:slot-call"]).toBe(2);

  await setF1(page, ["x", "pow", "d3"], /^x\^3$/);
  await tap(page, ["@home"]);
  await callF1(page, ["d2"], 2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "8");

  // a relaunch: the log replays F1
  await page.waitForTimeout(900);
  await page.reload();
  await ready(page);
  await page.evaluate(() => window.n62.entry.ready);
  await callF1(page, ["d2"], 3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "8");

  // Clear in Symb: Vars no longer lists F1, and its call answers as a free name's
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await menuItem(page, "clear");
  await expect(page.locator('[data-name="F1"] .math')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.some((n) => n.name === "F1"))).toBe(false);
  await tap(page, ["@home"]);
  await tap(page, ["vars"]);
  await expect(find(page)).toBeVisible();
  await expect(fnRow(page)).toHaveCount(0);
  await tap(page, ["esc"]);
  await page.evaluate(() => window.n62.entry.set("\\operatorname{F1}\\left(2.5\\right)"));
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(4);
  await expect(lastResult(page)).toHaveAttribute("data-text", "F1(5/2)");
});

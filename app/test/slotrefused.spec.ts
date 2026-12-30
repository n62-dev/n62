// SPDX-License-Identifier: GPL-3.0-or-later
// R1088 (F631): a Function slot whose definition the engine refuses (G912: it would make g read the slot's own x) says why
// in Symb and Plot, is shown off and is not drawn. The real engine. Home's g(t) := x·t reads the name F1 binds, so
// F1 = g(2) is refused; F2 = x² is a fine slot beside it. Once g is 2t, F1 = g(2) = 4 (derived).
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, tap } from "./helpers.ts";

const WHY = "g reads x, which F1 uses as its parameter: rename one";
const slot = (page: Page, name: string) => page.locator(`.slot[data-name="${name}"]`);
const done = (page: Page) => page.locator('[data-status="done"]');

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
}
/** A line typed as LaTeX into the entry line shown, then Enter. */
async function enter(page: Page, latex: string): Promise<void> {
  await page.evaluate((l) => window.n62.entry.set(l), latex);
  await tap(page, ["enter"]);
}
const userNames = (page: Page): Promise<string[]> => page.evaluate(() => window.n62.session.userNames.map((n) => n.name));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await ready(page);
});

test("F1 = g(2) with g(t) := x·t: the refusal under F1 and in Plot, F1 off; F2 = x² as before; fixed and entered again, F1 is on", async ({ page }) => {
  await enter(page, "g\\left(t\\right):=x\\cdot t");
  await expect(done(page)).toHaveCount(1);

  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await enter(page, "g\\left(2\\right)");
  await expect(slot(page, "F1").getByRole("alert")).toHaveText(WHY);
  await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await slot(page, "F1").getByRole("switch").click();
  await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "false");

  // the control: a fine slot as before
  await slot(page, "F2").locator(".body").click();
  await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
  await enter(page, "x^{2}");
  await expect.poll(() => userNames(page)).toContain("F2");
  await expect(slot(page, "F2").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(slot(page, "F2").getByRole("alert")).toHaveCount(0);
  expect(await userNames(page)).not.toContain("F1");

  await tap(page, ["@plot"]);
  await expect(page.getByTestId("plot-notes")).toHaveText(`F1 is not drawn: ${WHY}`);

  // a relaunch keeps the reason
  await page.waitForTimeout(900);
  await page.reload();
  await ready(page);
  await page.evaluate(() => window.n62.entry.ready);
  await tap(page, ["@symb"]);
  await expect(slot(page, "F1").getByRole("alert")).toHaveText(WHY);
  await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "false");

  // g reads no name of F1's any more: F1's line entered again
  await tap(page, ["@home"]);
  await enter(page, "g\\left(t\\right):=2t");
  await expect(done(page)).toHaveCount(2);
  await tap(page, ["@symb"]);
  await slot(page, "F1").locator(".body").click();
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["enter"]);
  await expect.poll(() => userNames(page)).toContain("F1");
  await expect(slot(page, "F1").getByRole("alert")).toHaveCount(0);
  await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await tap(page, ["@home"]);
  await enter(page, "\\operatorname{F1}\\left(3\\right)");
  await expect(done(page)).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "4");
});

/** F1 = g(2) entered with g(t) := x·t: refused. Then Home stores `fix` as g and stays on Home. */
async function refusedThen(page: Page, fix: string): Promise<void> {
  await enter(page, "g\\left(t\\right):=x\\cdot t");
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await enter(page, "g\\left(2\\right)");
  await expect(slot(page, "F1").getByRole("alert")).toHaveText(WHY);
  await tap(page, ["@home"]);
  await enter(page, fix);
  await expect(done(page)).toHaveCount(2);
}
async function relaunch(page: Page): Promise<void> {
  await page.waitForTimeout(900);
  await page.reload();
  await ready(page);
  await page.evaluate(() => window.n62.entry.ready);
}
/** F1 is on with no words, and Home F1(3) = g(2) = 4 (derived). */
async function f1IsFour(page: Page): Promise<void> {
  await tap(page, ["@home"]);
  await enter(page, "\\operatorname{F1}\\left(3\\right)");
  await expect(done(page)).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "4");
}

test("R1088f1: g fixed to 2t, opening Symb clears the refusal without entering F1 again", async ({ page }) => {
  await refusedThen(page, "g\\left(t\\right):=2t");
  await tap(page, ["@symb"]);
  await expect(slot(page, "F1").getByRole("alert")).toHaveCount(0);
  await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => userNames(page)).toContain("F1");
  await f1IsFour(page);
});

test("R1088f1: g fixed to 2t and relaunched, opening Plot directly clears the refusal and draws F1", async ({ page }) => {
  await refusedThen(page, "g\\left(t\\right):=2t");
  await relaunch(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await expect.poll(() => userNames(page)).toContain("F1");
  await expect(page.getByTestId("plot-notes")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.n62.plot.curves)).toBe(1);
  await f1IsFour(page);
});

test("R1088f1: a g that still reads x keeps the refusal, also after a relaunch", async ({ page }) => {
  await refusedThen(page, "g\\left(t\\right):=x+t");
  for (const again of [false, true]) {
    if (again) await relaunch(page);
    await tap(page, ["@symb"]);
    await expect(slot(page, "F1").getByRole("alert")).toHaveText(WHY);
    await expect(slot(page, "F1").getByRole("switch")).toHaveAttribute("aria-checked", "false");
    await tap(page, ["@plot"]);
    await expect(page.getByTestId("plot-notes")).toHaveText(`F1 is not drawn: ${WHY}`);
    await tap(page, ["@home"]);
  }
  expect(await userNames(page)).not.toContain("F1");
});

test("R1088f1: the engine answers after Plot's board is made (a busy engine): F1 still gets its curve", async ({ page }) => {
  await refusedThen(page, "g\\left(t\\right):=2t");
  // the retry's job held back, so the board is there first, with no slot on
  await page.evaluate(() => {
    const calc = window.n62.session.calc;
    const home = calc.home.bind(calc);
    const held = new Promise<void>((r) => Object.assign(window, { releaseRetry: r }));
    calc.home = async (...args) => (await held, home(...args));
  });
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  expect(await page.evaluate(() => window.n62.plot.curves)).toBe(0);
  await page.evaluate(() => (window as unknown as { releaseRetry: () => void }).releaseRetry());
  await expect.poll(() => page.evaluate(() => window.n62.plot.curves)).toBe(1);
  await expect(page.getByTestId("plot-notes")).toHaveCount(0);
});

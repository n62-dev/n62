// SPDX-License-Identifier: GPL-3.0-or-later
// R1070 (F604): a Solve root CAS checked as exact goes to Home's row as `=`, and its chip computes as exact; a root the CAS
// did not confirm stays ≈. Expected values derived: (x−1)² = 0 has the root 1, 1 + 1/3 = 4/3; V = I·R = 2·4700 = 9400,
// 9400 + 1/3 = 28201/3. x² = 2: oracle sqrt(2) (tests/golden/solve.yaml sqrt2-pos).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const lastMark = (page: Page) => page.locator('[data-status="done"]').last().getByTestId("mark");
const value = (page: Page, name: string) => page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] td`);

/** Apps → Solve, E1 = `latex`, Num with `rows` unknowns. */
async function openSolve(page: Page, latex: string, rows: number): Promise<void> {
  await tap(page, ["@place", "d4"]);
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  await page.evaluate((l) => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, l), latex);
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(rows);
}
async function setValue(page: Page, name: string, keys: string[]): Promise<void> {
  await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
  await expect(page.getByTestId("entry-label")).toHaveText(`${name}=`);
  await tap(page, ["shift", "esc", ...keys, "enter"]);
}
/** ☰ Solve on `name`, then Home: the one row, as it reads. */
async function solveToRow(page: Page, name: string, shown: string, row: string): Promise<void> {
  await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
  await tap(page, ["@menu", "d1"]);
  await expect(value(page, name)).toHaveAttribute("data-value", shown);
  await tap(page, ["@home"]);
  await expect(page.locator('[data-count="solve-row"] .result')).toHaveAttribute("data-text", row);
}
/** A tap on the row puts its chip on the line; + 1÷3, Enter, a b/c (the line-entry default draws a fraction as a decimal). */
async function chipPlusThird(page: Page, result: string): Promise<void> {
  await page.locator('[data-count="solve-row"] .result').tap();
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{\d+\}/);
  await tap(page, ["add", "d1", "div", "d3", "enter"]);
  const last = page.locator('[data-status="done"]:not([data-count])').last();
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  await tap(page, ["frac"]);
  await expect(last.locator(".result")).toHaveAttribute("data-text", result);
  await expect(lastMark(page)).toHaveAttribute("data-mark", "=");
}

test("(x−1)² = 0: the row is x = 1 and its chip computes as exact (R1070)", async ({ page }) => {
  await openSolve(page, "\\left(x-1\\right)^2=0", 1);
  await setValue(page, "x", ["d3"]);
  await solveToRow(page, "x", "1", "x = 1");
  await chipPlusThird(page, "4/3");
});

test("V = I·R with I = 2, R = 4700: the row is V = 9400 and its chip computes as exact (R1070)", async ({ page }) => {
  await openSolve(page, "V=I\\cdot R", 3);
  await setValue(page, "I", ["d2"]);
  await setValue(page, "R", ["d4", "d7", "d0", "d0"]);
  await solveToRow(page, "V", "9400", "V = 9400");
  await chipPlusThird(page, "28201/3");
});

test("x² = 2: a root the CAS did not confirm stays ≈ (R1070)", async ({ page }) => {
  await openSolve(page, "x^2=2", 1);
  await setValue(page, "x", ["d1"]);
  await solveToRow(page, "x", "1.41421356237", "x ≈ 1.41421356237");
});

test("p(x):=x+a with a stored from an approximation: p(x) = 3 is x ≈, never = (R1070)", async ({ page }) => {
  for (const [n, line] of ["a:=\\operatorname{approx}\\left(1\\right)", "p\\left(x\\right):=x+a"].entries()) {
    await page.evaluate((l) => window.n62.entry.set(l), line);
    await tap(page, ["enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(n + 1);
  }
  await page.evaluate(() => window.n62.entry.set(""));
  await openSolve(page, "p\\left(x\\right)=3", 1);
  await solveToRow(page, "x", "2", "x ≈ 2");
});

test("a root with fewer confirmed digits than shown stays ⚠, and its chip is not exact (R1070)", async ({ page }) => {
  // derived: (x − 1/3)⁴ expanded: a quadruple root at 1/3, confirmed to 7 digits (solve.test.ts SB2)
  await openSolve(page, "x^4-\\frac{4}{3}x^3+\\frac{2}{3}x^2-\\frac{4}{27}x+\\frac{1}{81}=0", 1);
  await setValue(page, "x", ["d1"]);
  await solveToRow(page, "x", "0.3333333", "x ⚠ 0.3333333");
  await page.locator('[data-count="solve-row"] .result').tap();
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{\d+\}/);
  await tap(page, ["add", "d1", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  await expect(lastMark(page)).not.toHaveAttribute("data-mark", "=");
});

test("Polynomial roots: a ⚠ root keeps its ⚠ beside the ≈ (R1105)", async ({ page }) => {
  await openSolve(page, "x^2=y", 2);
  // y = 5 as an answer with 5 confirmed digits: the roots of x² = y have no more, fewer than the 12 shown
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.solve!.instance as unknown as { values: Record<string, string>; copies: Record<string, string>; confirmed: Record<string, number> };
    app.values = { ...app.values, y: "5" };
    app.copies = { y: "5" };
    app.confirmed = { y: 5 };
  });
  await tap(page, ["@menu", "d2"]);
  await expect(page.locator('[data-testid="solve-roots"] li')).toHaveText([/^x ≈ \u22122\.236\d*⚠$/, /^x ≈ 2\.236\d*⚠$/]);
});

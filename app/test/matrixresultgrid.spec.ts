// SPDX-License-Identifier: GPL-3.0-or-later
// R578 (F356): a Home result that is a matrix is drawn as a grid (a pmatrix), as the entry line draws a matrix; its text,
// Copy as shown and Ans stay the brackets Giac prints. A = [[2,1,1],[1,3,2],[1,0,0]]: A⁻¹ = [[0,0,1],[-2,1,3],[3,-1,-5]]
// (checked by A·A⁻¹ = I, derived by hand). Controls: a list keeps its braces, a vector its brackets. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, openCopyAs, tap } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
async function run(page: Page, giac: string, rows: number): Promise<void> {
  await page.evaluate((g) => window.n62.session.submit(g, g), giac);
  await expect(page.locator('[data-status="done"]')).toHaveCount(rows, { timeout: 20_000 });
}

test("A⁻¹ is drawn as a pmatrix; the text and Copy as shown stay the brackets, and the mark is =", async ({ page }) => {
  await run(page, "A:=[[2,1,1],[1,3,2],[1,0,0]]", 1);
  await run(page, "A^(-1)", 2);
  const math = lastResult(page).locator(".math");
  await expect(math).toHaveAttribute("data-latex", "\\begin{pmatrix}0&0&1\\\\-2&1&3\\\\3&-1&-5\\end{pmatrix}");
  expect(await math.getAttribute("data-latex")).not.toContain("[[");
  await expect(lastResult(page)).toHaveAttribute("data-text", "[[0,0,1],[-2,1,3],[3,-1,-5]]");
  await expect(page.getByTestId("mark").last()).toHaveText("=");
  await tap(page, ["up"]);
  await openCopyAs(page);
  await tap(page, ["d2"]);
  await expect.poll(() => clipboard(page)).toBe("[[0,0,1],[-2,1,3],[3,-1,-5]]");
});

test("a column result is a one-column pmatrix", async ({ page }) => {
  await run(page, "[[2,1],[1,3]]*[[1],[2]]", 1);
  await expect(lastResult(page).locator(".math")).toHaveAttribute("data-latex", "\\begin{pmatrix}4\\\\7\\end{pmatrix}");
  await expect(lastResult(page)).toHaveAttribute("data-text", "[[4],[7]]");
});

test("controls: a list keeps its braces, a vector its brackets", async ({ page }) => {
  await run(page, "list[1,4]", 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "{1,4}");
  await expect(lastResult(page).locator(".math")).toHaveAttribute("data-latex", "\\{1,4\\}");
  await run(page, "[1,2,3]", 2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "[1,2,3]");
  await expect(lastResult(page).locator(".math")).toHaveAttribute("data-latex", "[1,2,3]");
});

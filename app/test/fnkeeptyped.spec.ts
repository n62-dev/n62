// SPDX-License-Identifier: GPL-3.0-or-later
// R1071 (F605): a Function definition typed but not entered goes in, as Enter would, when the view, the slot or the app
// is left; a line that does not parse stays as text in its slot and Plot says why. Esc still throws the typing away.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
});

const math = (page: Page, name: string) => page.locator(`[data-name="${name}"] .math`);
const curves = async (page: Page): Promise<number> => {
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  return page.evaluate(() => window.n62.plot.curves);
};

test("x² typed, then the Plot tab: F1 is kept and drawn", async ({ page }) => {
  await tap(page, ["x", "sq"]);
  const typed = await entryValue(page);
  await tap(page, ["@plot"]);
  expect(await curves(page)).toBe(1);
  await tap(page, ["@symb"]);
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
  expect(await entryValue(page)).toBe(typed);
});

test("x² typed, then a tap on F2: F1 keeps it and F2 has the line", async ({ page }) => {
  await tap(page, ["x", "sq"]);
  const typed = await entryValue(page);
  await page.locator('.slot[data-name="F2"] .body').click();
  await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["d2", "x"]);
  expect(await entryValue(page)).toBe("2x");
});

test("x² typed, then Home: F1 keeps it and Home's set-aside line comes back", async ({ page }) => {
  await tap(page, ["@home", "d2", "add", "d3", "@symb", "x", "sq"]);
  const typed = await entryValue(page);
  await tap(page, ["@home"]);
  expect(await entryValue(page)).toBe("2+3");
  await tap(page, ["@symb"]);
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
});

test("x² typed, then an empty Home: F1 keeps it and the typing follows as before (R34)", async ({ page }) => {
  await tap(page, ["x", "sq"]);
  const typed = await entryValue(page);
  await tap(page, ["@home"]);
  expect(await entryValue(page)).toBe(typed);
  await tap(page, ["@symb"]);
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
});

test("x² typed, then another app: F1 keeps it", async ({ page }) => {
  await tap(page, ["x", "sq"]);
  const typed = await entryValue(page);
  await page.evaluate(() => window.n62.shell.open("solve"));
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  expect(await entryValue(page)).toBe("");
  await page.evaluate(() => window.n62.shell.open("function", "symb"));
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
});

test("x+ typed, then the Plot tab: kept in F1 and Plot says why it is not drawn", async ({ page }) => {
  await tap(page, ["x", "add"]);
  const typed = await entryValue(page);
  await tap(page, ["@plot"]);
  await expect(page.getByTestId("plot-notes")).toHaveText(/^F1 is not drawn: \S/);
  await expect(page.getByText("Define a function in Symb to draw it.")).toHaveCount(0);
  await tap(page, ["@symb"]);
  await expect(math(page, "F1")).toHaveAttribute("data-latex", typed);
  await expect(page.locator('.slot[data-name="F1"]').getByRole("alert")).toBeVisible();
});

test("control: Esc throws the typing away", async ({ page }) => {
  await tap(page, ["x", "sq", "esc", "@plot"]);
  await expect(page.getByText("Define a function in Symb to draw it.")).toBeVisible();
  await tap(page, ["@symb"]);
  await expect(math(page, "F1")).toHaveCount(0);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1086 (F628): a list, vector or matrix on the Units line is refused in plain words, never "The unit view could not evaluate
// this": a list written as the line's value before any box is laid out; one only the engine finds (sort) when it evaluates.
// A function of a list that gives one value (mean) keeps its boxes and answer, as a single quantity does. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { inUnits, open, tap } from "./helpers.ts";

const REFUSED = "Lists are not supported in Units yet: compute the list in Home";
const line = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.value);
const set = (page: Page, latex: string): Promise<void> => page.evaluate((l) => window.n62.entry.set(l, {}), latex);
const noView = async (page: Page): Promise<void> => {
  await expect(page.getByTestId("notice")).toHaveText(REFUSED);
  expect(await page.evaluate(() => window.n62.unitView === undefined)).toBe(true);
  await expect(page.getByTestId("unit-field")).toHaveCount(0);
};

test.describe("a list on the Units line (R1086)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await tap(page, ["@place", "d5"]);
    await page.waitForFunction(() => window.n62.session.view === "units");
  });

  for (const [name, keys] of [["Enter", ["enter"]], ["Shift + Enter", ["shift", "enter"]]] as const) {
    test(`{1,2,3} and ${name}: refused, no box laid out, the line kept`, async ({ page }) => {
      await tap(page, ["shift", "d8", "d1", "comma", "d2", "comma", "d3"]);
      const typed = await line(page);
      await tap(page, [...keys]);
      await noView(page);
      expect(await line(page)).toBe(typed);
    });
  }

  for (const [name, latex] of [["a number times a list", "2\\left\\{1,2\\right\\}"], ["a vector", "\\left[1,2\\right]"], ["a matrix", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}"]] as const) {
    test(`${name}: refused, no box laid out`, async ({ page }) => {
      await set(page, latex);
      await tap(page, ["enter"]);
      await noView(page);
    });
  }

  test("sort of a list, which only the engine reads: the same words at evaluate", async ({ page }) => {
    await set(page, "\\operatorname{sort}\\left(\\left\\{3,1\\right\\}\\right)");
    await tap(page, ["shift", "enter"]);
    await inUnits(page);
    await expect(page.getByTestId("unit-message")).toHaveText(REFUSED);
  });

  test("a product of two matrices, which only the engine reads as a matrix: the same words at evaluate", async ({ page }) => {
    const m = "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}";
    await set(page, `${m}\\cdot${m}`);
    await tap(page, ["shift", "enter"]);
    await inUnits(page);
    await expect(page.getByTestId("unit-message")).toHaveText(REFUSED);
  });

  test("control: a flat vector's square is its dot product, one value", async ({ page }) => {
    await set(page, "\\left[3,4\\right]^{2}");
    await tap(page, ["shift", "enter"]);
    await inUnits(page);
    await expect(page.getByTestId("unit-result")).toContainText("25");
  });

  test("control: the mean of a list is one value and is evaluated", async ({ page }) => {
    await set(page, "\\operatorname{mean}\\left(\\left\\{1,2,3\\right\\}\\right)");
    await tap(page, ["shift", "enter"]);
    await inUnits(page);
    await expect(page.getByTestId("unit-result")).toContainText("2");
  });

  // R1086f1: a list or matrix of free letters is a formula result, not an error: the same words, and no history row.
  const am = "\\begin{pmatrix}a&2\\\\3&4\\end{pmatrix}";
  for (const [name, latex] of [["sort of letters", "\\operatorname{sort}\\left(\\left\\{b,a\\right\\}\\right)"], ["reverse of letters", "\\operatorname{reverse}\\left(\\left\\{b,a\\right\\}\\right)"], ["a symbolic matrix product", `${am}\\cdot${am}`]] as const) {
    test(`${name}: refused at evaluate, no result and no history row`, async ({ page }) => {
      await set(page, latex);
      await tap(page, ["shift", "enter"]);
      await inUnits(page);
      await expect(page.getByTestId("unit-message")).toHaveText(REFUSED);
      await expect(page.getByTestId("unit-result")).toHaveCount(0);
      await expect(page.locator('.history [data-status="done"]')).toHaveCount(0);
    });
  }

  test("control: the mean of a list of letters is one formula", async ({ page }) => {
    await set(page, "\\operatorname{mean}\\left(\\left\\{a,b\\right\\}\\right)");
    await tap(page, ["shift", "enter"]);
    await inUnits(page);
    await expect(page.getByTestId("unit-result")).toContainText("a");
    await expect(page.locator('.history [data-status="done"]')).toHaveCount(1);
  });

  test("control: a single quantity lays out its box and converts as before", async ({ page }) => {
    await tap(page, ["d5", "enter"]);
    await inUnits(page);
    await tap(page, ["d6", "enter"]); // g
    await expect(page.getByTestId("unit-result")).toContainText("=5g");
  });
});

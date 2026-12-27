// SPDX-License-Identifier: GPL-3.0-or-later
// G919 (F616): a result from a measured constant has no exact value to name: the picked row's line has no "the exact
// value is", Copy as › Exact is greyed out, and Fmt draws no fraction (docs/04 2.4 and 2.8). On the engine.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, openCopyAs, sheet, tap, tapTwice } from "./helpers.ts";

const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);
const exactItem = (page: Page) => page.getByRole("menuitem", { name: /Exact$/ });

/** Find › G (the Newtonian constant of gravitation) with its CODATA uncertainty, onto the line. */
const insertG = (page: Page) => page.evaluate(() => window.n62.entry.insertConst("G", "G", { value: "(667430/10^16)", exact: false, unc: "0.00015E-11" }));

/** The last row has no exact value: the picked row's line names none, and Copy as › Exact is off. */
async function noExact(page: Page): Promise<void> {
  await tap(page, ["up"]);
  await expect(page.getByTestId("row-why")).toBeVisible();
  await expect(page.getByTestId("row-why")).not.toContainText("exact value is");
  await openCopyAs(page);
  await expect(exactItem(page)).toBeDisabled();
}

/** G ▶ A, the store by keys: the Store sheet's row of the name A. */
async function storeG(page: Page): Promise<void> {
  await insertG(page);
  await tap(page, ["shift", "emark"]);
  await page.getByTestId("store").locator('[data-id="name:A"]').tap();
  await expect(page.getByTestId("store")).toBeHidden();
  await done(page, 1);
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

test("G, then Ans × 2", async ({ page }) => {
  await insertG(page);
  await tap(page, ["enter"]);
  await done(page, 1);
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 2);
  await noExact(page);
});

test("G × 2, typed", async ({ page }) => {
  await insertG(page);
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 1);
  await noExact(page);
});

test("a result chip of G, × 2", async ({ page }) => {
  await insertG(page);
  await tap(page, ["enter"]);
  await done(page, 1);
  await tapTwice(lastResult(page));
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 2);
  await noExact(page);
});

test("G ▶ A, then A × 2", async ({ page }) => {
  await storeG(page);
  await page.evaluate(() => window.n62.session.submit("A\\cdot2"));
  await done(page, 2);
  await noExact(page);
});

test("a constant's row has no fraction form: a b/c changes nothing, and no Fmt step draws one", async ({ page }) => {
  await insertG(page);
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 1);
  const first = (await lastResult(page).getAttribute("data-text")) ?? "";
  expect(first).not.toContain("/");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", first);
  for (let i = 0; i < 4; i++) {
    await tap(page, ["fmt"]);
    await expect(lastResult(page)).not.toHaveAttribute("data-text", /\//);
  }
});

test("CAS, G × 2: the row keeps its own form, a b/c draws the decimal and back", async ({ page }) => {
  await tap(page, ["@cas"]);
  await insertG(page);
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "66743/500000000000000");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "1.33486E-10");
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "66743/500000000000000");
});

test("controls: 2 ÷ 3 keeps its fraction, Copy as › Exact and the a b/c form", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await tap(page, ["d2", "div", "d3", "enter"]);
  await done(page, 1);
  await tap(page, ["frac"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2/3");
  await openCopyAs(page);
  await expect(exactItem(page)).toBeEnabled();
  await exactItem(page).tap();
  await expect(sheet(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("2/3");
});

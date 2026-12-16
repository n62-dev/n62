// SPDX-License-Identifier: GPL-3.0-or-later
// R940 (owner, 2026-11-28, bug list 5 point 2; R939 moved Copy as › to ☰ 5): a picked history row shows no buttons: no bar above
// the entry line, none in the folded bar, and no change of height while the history scrolls. What a pick keeps is the row's
// light and its why line (R36, principle 3). Store ▶ is Shift + ᴇ and Copy Shift + Select (rows.spec.ts, store.spec.ts).
import { expect, test, type Page } from "@playwright/test";
import { open, pickedRow, tap, touch } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });

const history = (p: Page) => p.locator("section.history");
const toolbars = (p: Page) => p.locator('[role="toolbar"], [data-testid="row-actions"]');
const results = (p: Page) => p.locator('[data-testid="result"] .result');
const FBAR = '[data-testid="folded-bar"]';

async function rows(p: Page, n = 2): Promise<void> {
  for (let i = 1; i <= n; i++) await tap(p, [`d${i}`, "enter"]);
  await expect(p.locator('[data-status="done"]')).toHaveCount(n);
}
const boxOf = async (l: ReturnType<Page["locator"]>) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("not visible");
  return b;
};

test("a pick draws no toolbar above the line, and the history's height does not change (412 × 915)", async ({ page }) => {
  await open(page);
  await rows(page, 3);
  const before = await boxOf(history(page));
  const tops = () => page.locator("article.item").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  const rowsBefore = await tops();
  await results(page).last().tap(); // a tap picks the row (R832)
  await expect(pickedRow(page)).toHaveCount(1);
  await expect(toolbars(page)).toHaveCount(0);
  expect(await boxOf(history(page))).toEqual(before);
  expect(await tops()).toEqual(rowsBefore);
  await tap(page, ["esc", "up", "up"]); // ▲ walks the rows: still nothing
  await expect(pickedRow(page)).toHaveCount(1);
  await expect(toolbars(page)).toHaveCount(0);
  expect(await boxOf(history(page))).toEqual(before);
  // with text on the line (a tap can pick there) the bar used to stand above the line, in the flow
  await tap(page, ["esc", "d5"]);
  const typed = await boxOf(history(page));
  await results(page).first().tap();
  await expect(pickedRow(page)).toHaveCount(1);
  await expect(toolbars(page)).toHaveCount(0);
  expect(await boxOf(history(page))).toEqual(typed);
});

test("folded with a pick: the folded bar keeps its own boxes and has no Store ▶ or Copy ›", async ({ page }) => {
  await open(page);
  await rows(page);
  const f = await touch(page, '[data-testid="entry"]');
  await f.move(0, 40, 4);
  await f.end();
  await expect(page.getByTestId("keys")).toHaveAttribute("data-folded", "true");
  const items = () => page.locator(`${FBAR} [data-item]`).evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).map((e) => ({ n: (e as HTMLElement).dataset["item"], x: e.getBoundingClientRect().x })).sort((a, b) => a.x - b.x).map((e) => e.n));
  const without = await items();
  await results(page).last().tap();
  await expect(pickedRow(page)).toHaveCount(1);
  await expect(toolbars(page)).toHaveCount(0);
  await expect(page.locator(FBAR).getByRole("button", { name: /Store|Copy/ })).toHaveCount(0);
  await expect(page.locator("[data-fold-acts]")).toHaveCount(0);
  expect(await items()).toEqual(["unfold", "home", "slot", "mode", "angle", "menu"]); // the lock's folded-bar without `digits`, drawn only with the chip split on (R940; R977, R1039)
  expect(await items()).toEqual(without); // a pick changes none of it
});

test("the why line stays on a picked ≈ row, with the keypad up and folded", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.session.submit("\\frac{1}{3}"));
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["up"]);
  await expect(page.getByTestId("row-why")).toHaveText("≈ rounded: the exact value is 1/3");
  await expect(toolbars(page)).toHaveCount(0);
  const f = await touch(page, '[data-testid="entry"]');
  await f.move(0, 40, 4);
  await f.end();
  await expect(page.getByTestId("keys")).toHaveAttribute("data-folded", "true");
  await expect(page.getByTestId("row-why")).toBeVisible();
  await expect(toolbars(page)).toHaveCount(0);
});

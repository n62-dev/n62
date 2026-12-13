// SPDX-License-Identifier: GPL-3.0-or-later
// R576 (F353): Shift + Enter (≈) after a typed line gives the line's decimal. A line with text and no selection is wrapped whole
// in approx(…) and evaluated at once; a selection is wrapped, not evaluated; an empty line in a view with a result is approx(Ans);
// an empty line with no result in the view still gets approx(□) for the prefix order. Key sequences on the real engine; the values
// are 1/3 and √2 to the 12 digits the engine shows (core c37 holds √2's oracle value).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const resultIs = async (page: Page, text: string, count: number): Promise<void> => {
  await expect(page.locator('[data-status="done"]')).toHaveCount(count);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
};
const toCas = (page: Page): Promise<void> => page.evaluate(() => window.n62.session.setView("cas"));
const APPROX = "\\operatorname{\\mathrm{approx}}";

for (const view of ["home", "cas"] as const) {
  test(`${view}: 1 ÷ 3 ▶, Shift + Enter evaluates approx(1/3) at once, the line empty`, async ({ page }) => {
    if (view === "cas") await toCas(page);
    await tap(page, ["d1", "div", "d3", "right", "shift", "enter"]);
    await resultIs(page, "0.333333333333", 1);
    expect(await entryValue(page)).toBe("");
  });

  test(`${view}: √2 Enter, then Shift + Enter on the empty line gives ≈ 1.41421356237 (approx(Ans))`, async ({ page }) => {
    if (view === "cas") await toCas(page);
    await tap(page, ["shift", "sq", "d2", "right", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await tap(page, ["shift", "enter"]);
    await resultIs(page, "1.41421356237", 2);
    expect(await entryValue(page)).toBe("");
  });
}

// controls: they pass before and after the change
test("control: on a fresh view Shift + Enter then 1 ÷ 3 Enter keeps working (the prefix order)", async ({ page }) => {
  await tap(page, ["shift", "enter"]);
  await expect.poll(() => entryValue(page)).toBe(`${APPROX}\\left(\\placeholder{}\\right)`); // (the press inserts after an import(): wait for it)
  await tap(page, ["d1", "div", "d3", "enter"]);
  await resultIs(page, "0.333333333333", 1);
});

test("control: a selection is wrapped, not evaluated (Select twice on 2+3)", async ({ page }) => {
  await tap(page, ["d2", "add", "d3", "select", "select", "shift", "enter"]);
  await expect.poll(() => entryValue(page)).toBe("\\operatorname{approx}\\left(2+3\\right)"); // (MathLive writes the name plain around a selection)
  await expect(page.locator('[data-status="done"]')).toHaveCount(0);
});

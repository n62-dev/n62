// SPDX-License-Identifier: GPL-3.0-or-later
// R1002 (owner, 2026-12-09: "sign into the box"): x² on an empty line makes □² with the □ selected; a sign typed then goes into
// the box, drawn bracketed, and the base's later digits join it: x², (−), 3 is (−3)² = 9. Typed the other way, (−), 3, x² stays
// −3² = −(3²) = −9, as on paper. ⌫ right after the sign takes it back to the selected □ (R989's rule kept). Values derived:
// (−3)² = 9, −(3²) = −9, (−3)⁻¹ = −1/3. Textbook entry, Home and CAS, on the real engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const PH = "\\placeholder{}";
const toCas = (page: Page): Promise<void> => page.evaluate(() => window.n62.session.setView("cas"));
/** The line and its selection's LaTeX ("" when collapsed). */
const lineSel = (page: Page): Promise<[string, string]> =>
  page.evaluate(() => {
    const mf = document.querySelector("math-field") as unknown as { value: string; selectionIsCollapsed: boolean; selection: unknown; getValue: (s: unknown, f: string) => string };
    return [mf.value, mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex")] as [string, string];
  });
/** The one result's text, and in Home its mark (the CAS view draws none). */
const resultIs = async (page: Page, view: "home" | "cas", text: string): Promise<void> => {
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
  if (view === "home") await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "=");
};

for (const view of ["home", "cas"] as const) {
  for (const sign of ["neg", "sub"] as const) {
    test(`${view}: x², ${sign}, 3 draws (−3)² and gives = 9`, async ({ page }) => {
      if (view === "cas") await toCas(page);
      await tap(page, ["sq", sign]);
      expect(await lineSel(page)).toEqual(["\\left(-\\right)^2", ""]);
      await tap(page, ["d3"]);
      expect(await entryValue(page)).toBe("\\left(-3\\right)^2");
      await tap(page, ["enter"]);
      await resultIs(page, view, "9");
    });
  }

  test(`${view}: (−), 3, x² stays −3² and gives = −9`, async ({ page }) => {
    if (view === "cas") await toCas(page);
    await tap(page, ["neg", "d3", "sq"]);
    expect(await entryValue(page)).toBe("-3^2");
    await tap(page, ["enter"]);
    await resultIs(page, view, "-9");
  });

  test(`${view}: x², (−), ⌫ takes the sign back, the □ selected`, async ({ page }) => {
    if (view === "cas") await toCas(page);
    await tap(page, ["sq", "neg", "bksp"]);
    expect(await lineSel(page)).toEqual([`${PH}^2`, PH]);
  });

  test(`${view}: x⁻¹, (−), 3 draws (−3)⁻¹`, async ({ page }) => {
    if (view === "cas") await toCas(page);
    await tap(page, ["shift", "div", "neg", "d3"]);
    expect(await entryValue(page)).toBe("\\left(-3\\right)^{-1}");
  });
}

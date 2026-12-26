// SPDX-License-Identifier: GPL-3.0-or-later
// G916 (F611, owner 2026-12-24): in Units a power or a root of a quantity keeps the typed unit, (3 km)² = 9 km², on the
// engine. The oracles are exact and by hand.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap, unitsKey } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const unit = (page: Page) => page.getByTestId("unit-unit");

/** A key plan step: a key id, or ↑id for a flick up. */
async function plan(page: Page, steps: string): Promise<void> {
  for (const s of steps.split(" ")) {
    if (s.startsWith("↑")) await flick(page, s.slice(1), "up");
    else await tap(page, [s]);
  }
}

/** The line typed in Home, then in Units each slot's unit keys, Enter to the next one and Enter on the last to evaluate. */
async function units(page: Page, line: string, ...slots: string[]): Promise<void> {
  await plan(page, line);
  await unitsKey(page);
  for (const s of slots) await plan(page, `${s} enter`);
}

test.describe("a power keeps the typed unit (G916)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  const rows: [string, string, string[], string, string][] = [
    ["(3 km)² = 9 km²", "d3 sq", ["d4 d9"], "9", "km²"],
    ["(2 ms)³ = 8 ms³", "d2 pow d3 right", ["d1 d3"], "8", "ms³"],
    ["(3 km)⁻¹ = 0.333333333333 1/km", "d3 pow neg d1 right", ["d4 d9"], "0.333333333333", "1/km"],
    ["√(9 km²) = 3 km", "↑sq d9 right", ["d4 d9 sq"], "3", "km"],
    ["(3 m)² = 9 m²", "d3 sq", ["d9"], "9", "m²"],
    ["3 km × 2 km = 6 km²", "d3 mul d2", ["d4 d9", "d4 d9"], "6", "km²"],
  ];
  for (const [name, line, slots, text, u] of rows) {
    test(name, async ({ page }) => {
      await units(page, line, ...slots);
      await expect(result(page)).toHaveAttribute("data-text", text);
      await expect(unit(page)).toHaveText(u);
      await expect(page.getByTestId("unit-mark")).toHaveText(text.includes(".") ? "≈" : "=");
    });
  }

  test("(3 km)² offers m²; a tap gives 9000000 m²", async ({ page }) => {
    await units(page, "d3 sq", "d4 d9");
    await expect(page.getByTestId("unit-alts")).toHaveAttribute("data-fit", /^\d+$/);
    await page.getByTestId("unit-alt").filter({ hasText: /^m²$/ }).tap();
    await expect(result(page)).toHaveAttribute("data-text", "9000000");
    await expect(unit(page)).toHaveText("m²");
  });

  // σ² = (2·3·0.1)² + 2·0.1⁴ = 0.3602 km⁴, σ = 0.6001666… km²
  test("(3 ± 0.1 km)²: σ is in km² too", async ({ page }) => {
    await units(page, "paren d3 shift comma d0 dot d1 right sq", "d4 d9");
    await expect(unit(page)).toHaveText("km²");
    await expect(result(page).locator(".value")).toHaveText("9.00 ± 0.60");
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// G577 (F354): temperatures in a sum in the unit view, from the keys on the engine. T + ΔT is a temperature (owner,
// 2026-11-16), shown in the first quantity's unit (G917): 20 °C + 5 K is 25 °C, and offers K and °F; 5 K + 20 °C stays
// 298.15 K. An absolute temperature in a sum
// that is no T + ΔT says what to write instead of "Use K or Δ°C" (which asked for what was typed).
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap, unitsKey } from "./helpers.ts";

const message = (page: Page) => page.getByTestId("unit-message");

type Temp = "oC" | "oF" | "K";

/** The temperature cell (spec/unit-pad.yaml): K on its tap, °C on its flick up, °F down. */
async function temperature(page: Page, unit: Temp): Promise<void> {
  if (unit === "K") await tap(page, ["space"]);
  else await flick(page, "space", unit === "oC" ? "up" : "down");
}

/** `keys` (two numbers joined by + or − on Home), then the unit view with a slot after each: the first `first`, the
 *  second `second`. */
async function sum(page: Page, keys: string[], second: Temp, first: Temp = "oC"): Promise<void> {
  await tap(page, keys);
  await unitsKey(page);
  await temperature(page, first);
  await tap(page, ["enter"]); // the next slot
  await temperature(page, second);
}

test.describe("temperatures in a sum (G577)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("20 °C + 5 K is 25 °C with K and °F offered; → Check K gives 298.15 K", async ({ page }) => {
    await sum(page, ["d2", "d0", "add", "d5"], "K");
    await flick(page, "enter", "up"); // evaluate at once
    const result = page.getByTestId("unit-result");
    await expect(result).toHaveAttribute("data-text", "25");
    await expect(result).toHaveAttribute("data-unit", "°C");
    await expect(page.getByTestId("unit-mark")).toHaveText("=");
    await expect(page.getByTestId("unit-alts")).toHaveAttribute("data-fit", /^\d+$/); // R159: the row settled
    const chips = await page.getByTestId("unit-alt").allTextContents();
    expect(chips).toContain("K");
    expect(chips).toContain("°F");
    expect(chips).not.toContain("Δ°C");
    await page.getByTestId("unit-check").tap(); // R349: → Check brings the end slot
    await tap(page, ["space"]); // K
    await tap(page, ["enter"]);
    await expect(result).toHaveAttribute("data-text", "298.15");
    await expect(result).toHaveAttribute("data-unit", "K");
  });

  // G917: the answer is in the first quantity's unit
  for (const [name, keys, first, second, text, unit] of [
    ["20 °C − 5 K is 15 °C", ["d2", "d0", "sub", "d5"], "oC", "K", "15", "°C"],
    ["68 °F + 5 K is 77 °F", ["d6", "d8", "add", "d5"], "oF", "K", "77", "°F"],
    ["5 K + 20 °C stays 298.15 K (the first unit)", ["d5", "add", "d2", "d0"], "K", "oC", "298.15", "K"],
  ] as const) {
    test(name, async ({ page }) => {
      await sum(page, [...keys], second, first);
      await flick(page, "enter", "up");
      const result = page.getByTestId("unit-result");
      await expect(result).toHaveAttribute("data-text", text);
      await expect(result).toHaveAttribute("data-unit", unit);
    });
  }

  test("20 °C + 30 °C is refused with words that say what to write, not Use K", async ({ page }) => {
    await sum(page, ["d2", "d0", "add", "d3", "d0"], "oC");
    await flick(page, "enter", "up"); // evaluate at once
    await expect(message(page)).toHaveText("°C here is a temperature, not a difference: write a difference in K or as (T1 − T2)");
    await expect(page.getByTestId("unit-result")).toHaveCount(0);
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R1068 (F602): ▶ and ◀ step over the exponent a key wrote (x², x⁻¹); an exponent typed after xʸ keeps its stops.
// Textbook entry, on the real engine. Values derived by hand: 3²·4 = 36; 3²+1 = 10; 4/3 = 1.33333333333 (3⁻¹·4);
// 3⁻¹+1 = 4/3; 3^(2+1) = 27; 34² + 1 = 1157; 34²/2 = 578; 35² = 1225; 35²·4 = 4900;
// (34²)² = 1156² = 1336336.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const enterGives = async (page: Page, text: string | RegExp): Promise<void> => {
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
};

// [keys, the line before Enter, the result]
const ROWS: [string, string, string | RegExp][] = [
  ["sq d3 right d4", "3^24", "36"],
  ["sq d3 right add d1", "3^2+1", "10"],
  ["d3 sq add d1 left left left d4", "34^2+1", "1157"], // ◀ from after the power lands after the base
  ["shift div d3 right d4", "3^{-1}4", /^(4\/3|1\.33333333333)$/],
  ["shift div d3 right add d1", "3^{-1}+1", /^(4\/3|1\.33333333333)$/],
  // a key's exponent stays one step after a ÷ takes the power into its numerator
  ["d3 sq div d2 left left left d4", "\\frac{34^2}{2}", "578"],
  // Undo and Redo keep it
  ["d3 sq sq left left d4", "\\left(34^2\\right)^2", "1336336"], // the inner 2 is still the key's after a second x²
  ["d3 sq undo redo left d5", "35^2", "1225"], // the power taken back and brought back is still the key's
  ["sq d3 right d4 left left d5", "35^24", "4900"],
  // control: xʸ's typed exponent keeps its stops
  ["d3 pow d2 right d4", "3^24", "36"],
  ["d3 pow d2 right left add d1", "3^{2+1}", "27"],
];

for (const [keys, line, result] of ROWS) {
  test(`${keys} gives ${line}`, async ({ page }) => {
    await tap(page, keys.split(" "));
    expect(await entryValue(page)).toBe(line);
    await enterGives(page, result);
  });
}

test("a tap inside the fixed 2 still edits it", async ({ page }) => {
  await tap(page, ["sq", "d3"]);
  await page.waitForTimeout(400); // past MathLive's double-tap time
  const two = await page.evaluate(async () => {
    const mf = window.n62.entry.field;
    if (!mf) throw new Error("no field");
    mf.minFontScale = mf.minFontScale; // (bounds are kept from a render)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const b = mf.getElementInfo(3)?.bounds;
    if (!b) throw new Error("no bounds");
    return { x: b.right - 1, y: (b.top + b.bottom) / 2 };
  });
  await page.mouse.click(two.x, two.y);
  await tap(page, ["add", "d1"]);
  expect(await entryValue(page)).toBe("3^{2+1}");
  await enterGives(page, "27");
});

test("a recalled row's typed exponent keeps its stops after a key's was entered and cleared", async ({ page }) => {
  await tap(page, ["d3", "pow", "d2", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["d5", "sq", "esc", "up", "left"]);
  expect(await entryValue(page)).toBe("3^2");
  await tap(page, ["left", "add", "d1"]);
  expect(await entryValue(page)).toBe("3^{2+1}");
});

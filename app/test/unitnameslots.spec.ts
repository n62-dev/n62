// SPDX-License-Identifier: GPL-3.0-or-later
// R346: in the unit view each name takes a slot, placed by the parser (one rule with the request). m·v²/2 with g, km/h and
// → J gives the formula result m·v²/25920 J (R347's drawing, G387: ½ · 1/1000 · (1000/3600)² = 1/25920, derived); → W is
// the mismatch; a picked row brings its slots back; a name stored with a unit fills its slot (R315's path) with no note. The
// real engine; key sequences only.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const unitsKey = async (page: Page): Promise<void> => {
  await flick(page, "tmpl", "up");
  await up(page);
};
const leave = async (page: Page): Promise<void> => {
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
};
const result = (page: Page) => page.getByTestId("unit-result");
const ids = (page: Page): Promise<readonly string[] | undefined> => page.evaluate(() => window.n62.unitView?.view.ids);
const filled = (page: Page) => page.evaluate(() => JSON.stringify(window.n62.unitView?.view.filled() ?? null));
const m = ["shift", "alpha", "neg"]; // (Shift + Alpha types the lower case: m on the (−) key, v on 5)
const v = ["shift", "alpha", "d5"];

/** m·v²/2 on the line, the units key, g in m's slot, km/h in v's, Enter past the 2's empty slot (it evaluates). */
async function kinetic(page: Page): Promise<void> {
  await tap(page, [...m, "mul", ...v, "sq", "div", "d2"]);
  await unitsKey(page);
  expect(await ids(page)).toEqual(["u2", "u3", "u1"]); // m's and v's slots after the 2's id, in written order
  await expect(page.getByTestId("unit-reading")).toHaveText("m: no unit"); // the reading names the letter
  await tap(page, ["d6"]); // g
  await expect(page.getByTestId("unit-reading")).toHaveText("m: gram");
  await tap(page, ["enter", "d4", "d9", "div", "shift", "d3"]); // km/h in v's slot
  await tap(page, ["enter", "enter"]); // the 2's slot, left empty: Enter there evaluates
  await expect(result(page)).toHaveAttribute("data-kind", "formula");
}

test.describe("a unit slot after each name (R346)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("m·v²/2 with g and km/h, → Check J: the formula m·v²/25920 J", async ({ page }) => {
    await kinetic(page);
    await page.getByTestId("unit-check").tap(); // → Check (R349)
    await tap(page, ["neg"]); // J
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await expect(result(page)).toHaveAttribute("data-text", "1/25920*m*v^2");
    await expect(result(page)).toHaveAttribute("data-unit", "J");
    await expect(page.getByTestId("unit-key")).toContainText("m in g");
  });

  test("the same formula → W: the mismatch", async ({ page }) => {
    await kinetic(page);
    await page.getByTestId("unit-check").tap();
    await tap(page, ["paren"]); // W
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-message")).toHaveText("Units don't match: J vs W (M·L²·T⁻² vs M·L²·T⁻³)");
  });

  test("picking the row brings its slots back", async ({ page }) => {
    await kinetic(page);
    const slots = await filled(page);
    expect(JSON.parse(slots)).toMatchObject({ u2: { tokens: [{ unit: "g" }] }, u3: { tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }] } });
    await leave(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["up"]); // the row
    await unitsKey(page);
    expect(await filled(page)).toBe(slots);
  });

  test("F stored with a unit, then F × 2 m: F's slot holds its unit, no note", async ({ page }) => {
    await tap(page, ["d3"]);
    await unitsKey(page);
    await tap(page, ["sub"]); // N
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-unit")).toHaveText("N");
    await tap(page, ["shift", "emark"]); // Store ▶ (R353)
    await page.getByTestId("store").locator('[data-id="name:F"]').tap();
    await expect(page.getByTestId("store")).toBeHidden();
    await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "F" && u.unit !== undefined));
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["alpha", "pow", "mul", "d2"]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u2", "u1"]);
    expect(JSON.parse(await filled(page))).toEqual({ u2: { tokens: [{ unit: "N" }] } }); // R315's path: the chip's unit
    await expect(page.getByTestId("unit-reading")).toHaveText("F: newton"); // its slot's reading names it
    await tap(page, ["enter", "d9"]); // the 2's slot: m
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "6");
    await expect(page.getByTestId("unit-names")).toHaveCount(0);
  });
});

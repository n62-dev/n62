// SPDX-License-Identifier: GPL-3.0-or-later
// R351: a letter remembers its unit across formulas (`units.letters`). m·v²/2 with m in g and v in km/h, evaluated; then a new
// line m·g·h opens with g in m's slot, read "m: gram (last used)", and h's slot empty; after a relaunch too. A picked row's own
// slots win over the remembered ones, a name stored with a unit (R315) wins over both; a slot changed to kg and evaluated
// remembers kg. The real engine; key sequences only (the line is cleared through the entry hook, as unitnameslots.spec.ts).
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap, unitsKey } from "./helpers.ts";

const leave = async (page: Page): Promise<void> => {
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
};
const result = (page: Page) => page.getByTestId("unit-result");
const reading = (page: Page) => page.getByTestId("unit-reading");
const filled = async (page: Page): Promise<unknown> => JSON.parse(await page.evaluate(() => JSON.stringify(window.n62.unitView?.view.filled() ?? null)));
const lower = (key: string): string[] => ["shift", "alpha", key]; // (Shift + Alpha types the lower case)
const m = lower("neg");
const v = lower("d5");
const g = lower("sin");
const h = lower("cos");
const G = { tokens: [{ unit: "g" }] };
const KG = { tokens: [{ prefix: "k", unit: "g" }] };
const newLine = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.clear());
/** R1009: the caret starts in the first empty box; to the box `id`. */
const go = (page: Page, id: string): Promise<void> => page.evaluate((i) => window.n62.unitView?.view.goTo(i), id);

/** m·v²/2 on the line, the units key, g in m's slot, km/h in v's, Enter past the 2's empty slot (it evaluates). */
async function kinetic(page: Page): Promise<void> {
  await tap(page, [...m, "mul", ...v, "sq", "div", "d2"]);
  await unitsKey(page);
  await tap(page, ["d6"]); // g
  await tap(page, ["enter", "d4", "d9", "div", "shift", "d3"]); // km/h in v's slot
  await tap(page, ["enter", "enter"]); // the 2's slot, left empty: Enter there evaluates
  await expect(result(page)).toHaveAttribute("data-kind", "formula");
  await expect(page.getByTestId("unit-key")).toHaveText("m in g, v in km/h"); // (given here: no mark)
  await leave(page);
}

/** m·g·h on a new line, the units key: m's slot holds g, read "(last used)"; g's and h's are empty. */
async function seeded(page: Page): Promise<void> {
  await newLine(page);
  await tap(page, [...m, "mul", ...g, "mul", ...h]);
  await unitsKey(page);
  expect(await page.evaluate(() => window.n62.unitView?.view.ids)).toEqual(["u1", "u2", "u3"]);
  expect(await filled(page)).toEqual({ u1: G });
  await expect(reading(page)).toHaveText("g: no unit"); // (R1009: the caret starts in the first empty box)
  await tap(page, ["left"]);
  await expect(reading(page)).toHaveText("m: gram (last used)");
  await tap(page, ["right", "right"]); // h's slot
  await expect(reading(page)).toHaveText("h: no unit");
}

test.describe("a letter remembers its unit (R351)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("m·v²/2 with m in g and v in km/h, then m·g·h: m's slot holds g, \"m: gram (last used)\"; h's slot is empty; the key line marks it", async ({ page }) => {
    await kinetic(page);
    await seeded(page);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await expect(page.getByTestId("unit-key")).toHaveText("m in g (last used)");
  });

  test("after a relaunch the same holds", async ({ page }) => {
    await kinetic(page);
    await page.waitForTimeout(800); // (the store write is asynchronous)
    await page.reload();
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.entry.ready);
    await seeded(page);
  });

  test("changing m's slot to kg and evaluating remembers kg", async ({ page }) => {
    await kinetic(page);
    await seeded(page);
    await tap(page, ["left", "left"]); // back to m's slot (◀ walks the caret, then the slots)
    await page.waitForFunction(() => window.n62.unitView?.view.activeId === "u1");
    await tap(page, ["shift", "esc"]); // Clear: m's slot empty
    await tap(page, ["d4", "d6"]); // kg
    await expect(reading(page)).toHaveText("m: kilogram");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await expect(page.getByTestId("unit-key")).toHaveText("m in kg");
    await leave(page);
    await newLine(page);
    await tap(page, [...m, "mul", "d2"]);
    await unitsKey(page);
    expect(await filled(page)).toEqual({ u2: KG });
    await go(page, "u2");
    await expect(reading(page)).toHaveText("m: kilogram (last used)");
  });

  test("a picked row's own slots win over the remembered ones; a name stored with a unit (R315) wins over both", async ({ page }) => {
    await kinetic(page); // the row: m in g
    // m·2 with m in kg: kg is now m's last unit
    await newLine(page);
    await tap(page, [...m, "mul", "d2"]);
    await unitsKey(page);
    await go(page, "u2");
    await tap(page, ["shift", "esc"]); // (the remembered g goes)
    await tap(page, ["d4", "d6"]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await leave(page);
    // (kg is remembered: a new line m·v opens with it, and km/h in v's slot)
    await newLine(page);
    await tap(page, [...m, "mul", ...v]);
    await unitsKey(page);
    expect(await filled(page)).toEqual({ u1: KG, u2: { tokens: [{ prefix: "k", unit: "m" }, { unit: "h" }], per: 1 } });
    await expect(reading(page)).toHaveText("m: kilogram (last used)");
    await leave(page);
    await newLine(page);
    await tap(page, ["up", "up"]); // the first row, m·v²/2
    await unitsKey(page);
    expect(await filled(page)).toMatchObject({ u2: G });
    await go(page, "u2");
    await expect(reading(page)).toHaveText("m: gram"); // the row's own, not the remembered kg
    await leave(page);
    // F given g in F·2, then F stored as 3 N: F × 2's slot holds N
    await newLine(page);
    await tap(page, ["alpha", "pow", "mul", "d2"]);
    await unitsKey(page);
    await tap(page, ["d6"]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await leave(page);
    await newLine(page);
    await tap(page, ["alpha", "pow", "mul", "d3"]);
    await unitsKey(page);
    await go(page, "u2");
    await expect(reading(page)).toHaveText("F: gram (last used)"); // (F's g is remembered)
    await leave(page);
    await newLine(page);
    await tap(page, ["d3"]);
    await unitsKey(page);
    await tap(page, ["sub"]); // N
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-unit")).toHaveText("N");
    await tap(page, ["shift", "emark"]); // Store ▶ (R353)
    await page.getByTestId("store").locator('[data-id="name:F"]').tap();
    await expect(page.getByTestId("store")).toBeHidden();
    await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "F" && u.unit !== undefined));
    await newLine(page);
    await tap(page, ["alpha", "pow", "mul", "d2"]);
    await unitsKey(page);
    expect(await filled(page)).toEqual({ u2: { tokens: [{ unit: "N" }] } });
    await go(page, "u2");
    await expect(reading(page)).toHaveText("F: newton");
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// G932 (F679): Store ▶ in Units keeps the unit in its row and in Ans, as any other Units row does (docs/05-ui-plan.md 3.7:
// Ans keeps its unit). The real engine. Expected values: derived (1 km × 2 = 2 km; 3 m × 2 m = 6 m², × 2 = 12 m²;
// (9.81 ± 0.01) × 2 = 19.62 ± 0.02, σ scales with the factor; 2 kg × 3 m/s² = 6 N, × 2 = 12 N).
import { expect, test, type Page } from "@playwright/test";
import { flick, lastResult, open, tap, unitsKey } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const store = (page: Page) => page.getByTestId("store");
const cell = (page: Page, letter: string) => store(page).locator(`[data-id="name:${letter}"]`);
const done = (page: Page) => page.locator('[data-status="done"]');
const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
/** The history's note that a unit was dropped. */
const dropped = (page: Page) => page.getByTestId("unit-dropped");

/** Store ▶ on the unit view's result (or on the last row), into the free letter `name`; the store row is row `rows`. */
async function storeIn(page: Page, name: string, rows: number): Promise<void> {
  await tap(page, ["shift", "emark"]);
  await cell(page, name).tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(rows);
}

/** 1, the units key, k, m, Eval: = 1 km. */
async function oneKm(page: Page): Promise<void> {
  await tap(page, ["d1"]);
  await unitsKey(page);
  await tap(page, ["d4", "d9"]); // k, m
  await flick(page, "enter", "up");
  await expect(result(page)).toHaveAttribute("data-text", "1");
  await expect(page.getByTestId("unit-unit")).toHaveText("km");
}

/** Ans × 2 on the empty line: the boxes (Ans's with its unit), then Eval; row `rows` reads `text`. */
async function ansTwice(page: Page, rows: number, text: string): Promise<void> {
  await tap(page, ["mul", "d2", "enter", "enter"]);
  await expect(done(page)).toHaveCount(rows);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
}

/** The name at the key `key` alone: its box, Eval; row `rows` reads `text`. */
async function recall(page: Page, key: string, rows: number, text: string): Promise<void> {
  await tap(page, ["esc", "esc", "alpha", key, "enter", "enter"]); // back on the line, cleared, then the name
  await expect(done(page)).toHaveCount(rows);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
}

test.describe("G932: a Units store row keeps the unit", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await ready(page);
  });

  test("1 km ▶ A reads = 1 km; Ans × 2 is 2 km; A recalls 1 km", async ({ page }) => {
    await oneKm(page);
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "1 km");
    await expect(dropped(page)).toHaveCount(0);
    await ansTwice(page, 3, "2 km");
    await recall(page, "vars", 4, "1 km");
  });

  test("a formula: 3 m × 2 m ▶ A reads = 6 m²; Ans × 2 is 12 m²", async ({ page }) => {
    await tap(page, ["d3", "mul", "d2"]);
    await unitsKey(page);
    await tap(page, ["d9", "enter", "d9"]); // m, the next box, m
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "6");
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "6 m²");
    await ansTwice(page, 3, "12 m²");
    await recall(page, "vars", 4, "6 m²");
  });

  test("a derived unit: 2 kg × 3 m/s² ▶ A reads the unit row's own text; Ans × 2 doubles it", async ({ page }) => {
    await tap(page, ["d2", "mul", "d3"]);
    await unitsKey(page);
    await tap(page, ["d4", "d6", "enter", "d9", "div", "d3", "sq"]); // kg, the next box, m/s²
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    const shown = await lastResult(page).getAttribute("data-text");
    expect(shown).toMatch(/^6 \S/);
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", shown as string);
    await ansTwice(page, 3, (shown as string).replace(/^6/, "12"));
  });

  test("a σ: 9.81 ± 0.01 m/s² ▶ A reads ± σ and the unit; Ans × 2 keeps both", async ({ page }) => {
    await tap(page, ["d9", "dot", "d8", "d1", "shift", "comma", "d0", "dot", "d0", "d1"]);
    await unitsKey(page);
    await tap(page, ["d9", "div", "d3", "sq"]);
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "9.810 ± 0.010 m/s²");
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "9.810 ± 0.010 m/s²");
    await ansTwice(page, 3, "19.620 ± 0.020 m/s²");
  });

  test("Shift + 1 on a store row shows the share table: of the stored chip, then of the stored name", async ({ page }) => {
    const rows = page.getByTestId("menu").locator('[role="menuitem"]:not([data-id="copy"])');
    const oneInput = async (): Promise<void> => {
      await tap(page, ["shift", "d1"]);
      await expect(rows.getByTestId("unc-share")).toHaveText(["100.0 %"]);
      await expect(rows.getByTestId("unc-uy")).toHaveText(["0.010 m/s²"]);
      await tap(page, ["esc"]);
    };
    await tap(page, ["d9", "dot", "d8", "d1", "shift", "comma", "d0", "dot", "d0", "d1"]);
    await unitsKey(page);
    await tap(page, ["d9", "div", "d3", "sq"]);
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    await storeIn(page, "A", 2);
    await oneInput();
    await tap(page, ["alpha", "vars"]); // A on the line
    await storeIn(page, "C", 3);
    await oneInput();
  });

  // (the source row: (0 ± 0.1 m)², whose σ is the second order's alone, so ⚠ with "first order does not hold here")
  test("a σ with ⚠: the store row keeps the ⚠ and its reason, as the row it stores; after a reload, and A ▶ C, too", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.insert("(0\\pm0.1)^2"));
    await unitsKey(page);
    await tap(page, ["d9"]); // m
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    const shown = (await lastResult(page).getAttribute("data-text")) as string;
    expect(shown).toMatch(/± ⚠0\.014 m²$/);
    await page.waitForTimeout(800); // as below: the row is read back, and its chip with it
    await page.reload();
    await ready(page);
    await expect(done(page)).toHaveCount(1);
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", shown);
    await expect(page.getByTestId("mark-reason").last()).toContainText("first order does not hold here");
    await tap(page, ["alpha", "vars"]); // A on the line
    await storeIn(page, "C", 3);
    await expect(lastResult(page)).toHaveAttribute("data-text", shown);
    await expect(page.getByTestId("mark-reason").last()).toContainText("first order does not hold here");
  });

  test("after a reload the store row still reads = 1 km and Ans × 2 is 2 km", async ({ page }) => {
    await oneKm(page);
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "1 km");
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous (as unitplace.spec's reload)
    await page.reload();
    await ready(page);
    await expect(done(page)).toHaveCount(2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "1 km");
    await ansTwice(page, 3, "2 km");
  });

  // (a name with no σ, chip or constant beside it keeps no unit in the engine: its row says the unit was dropped, G392)
  test("A ▶ C in Units, A holding m/s² with σ: the row reads ± σ and the unit, none dropped; Ans × 2 keeps both", async ({ page }) => {
    await tap(page, ["d9", "dot", "d8", "d1", "shift", "comma", "d0", "dot", "d0", "d1"]);
    await unitsKey(page);
    await tap(page, ["d9", "div", "d3", "sq"]);
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    await storeIn(page, "A", 2);
    await tap(page, ["alpha", "vars"]); // A on the line
    await storeIn(page, "C", 3);
    await expect(lastResult(page)).toHaveAttribute("data-text", "9.810 ± 0.010 m/s²");
    await expect(dropped(page)).toHaveCount(0);
    await ansTwice(page, 4, "19.620 ± 0.020 m/s²");
  });

  test("control: a plain number stored in Units stays a plain number", async ({ page }) => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    await flick(page, "enter", "up");
    await expect(done(page)).toHaveCount(1);
    await storeIn(page, "A", 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "5");
    await tap(page, ["mul", "d2", "shift", "enter"]); // Shift + Enter: at once, no unit
    await expect(done(page)).toHaveCount(3);
    await expect(lastResult(page)).toHaveAttribute("data-text", "10");
    expect(await page.evaluate(() => window.n62.session.units.map((r) => r.units?.unit))).toEqual(["", undefined, ""]);
  });

  test("control: Store ▶ in Home and in CAS makes a row with no unit part", async ({ page }) => {
    await tap(page, ["d5"]);
    await storeIn(page, "A", 1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "5");
    await page.evaluate(() => window.n62.session.setView("cas"));
    await tap(page, ["d7"]);
    await storeIn(page, "C", 1);
    expect(await page.evaluate(() => [...window.n62.session.home, ...window.n62.session.cas].map((r) => r.units))).toEqual([undefined, undefined]);
  });
});

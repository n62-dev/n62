// SPDX-License-Identifier: GPL-3.0-or-later
// R346: in the unit view each name takes a slot, placed by the parser (one rule with the request). m·v²/2 with g, km/h and
// → J gives the formula result m·v²/25920 J (R347's drawing, G387: ½ · 1/1000 · (1000/3600)² = 1/25920, derived); → W is
// the mismatch; a picked row brings its slots back; a name stored with a unit fills its slot (R315's path) with no note. R1005:
// a name whose slot is left empty is a pure number with no note under the result (m·c·T, c in J/K, T in K: T·c·m J, derived);
// a constant's σ keeps its note. The real engine; key sequences only.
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
const m = ["shift", "alpha", "neg"]; // (Shift + Alpha types the lower case: m on the (−) key, v on 5, c on Tmpl)
const v = ["shift", "alpha", "d5"];
const c = ["shift", "alpha", "tmpl"];
const T = ["alpha", "div"];
/** Any note that names a pure number (the free names' line R1005 dropped). */
const freeNote = (page: Page) => page.getByText(/has no unit|pure numbers?$/);
const find = (page: Page) => page.getByTestId("find");
const row = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);

/** m·c·T on the line, the units key, m's slot left empty, J/K in c's, K in T's. */
async function heat(page: Page): Promise<void> {
  await tap(page, [...m, "mul", ...c, "mul", ...T]);
  await unitsKey(page);
  expect(await ids(page)).toEqual(["u1", "u2", "u3"]);
  await tap(page, ["enter", "neg", "div", "space"]); // m's slot left empty; J/K in c's
  await tap(page, ["enter", "space"]); // K in T's
  expect(JSON.parse(await filled(page))).toEqual({ u2: { tokens: [{ unit: "J" }, { unit: "K" }], per: 1 }, u3: { tokens: [{ unit: "K" }] } });
}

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

  test("R1005: m·c·T with m's slot empty: the formula T·c·m J and no note that m is a pure number", async ({ page }) => {
    await heat(page);
    await flick(page, "enter", "up"); // evaluate
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await expect(result(page)).toHaveAttribute("data-text", "T*c*m");
    await expect(result(page)).toHaveAttribute("data-unit", "J");
    await expect(page.getByTestId("unit-key")).toContainText("c in J/K");
    await expect(freeNote(page)).toHaveCount(0);
  });

  test("R1005: m·c·T·G (Math › Constants › Physics › G), m's slot empty: G's σ note stays, no pure-number note", async ({ page }) => {
    await heat(page);
    await tap(page, ["math"]);
    await expect(find(page)).toBeVisible();
    for (const id of ["ucat:const", "uconst:Physics", "const:G"]) await row(page, id).tap();
    await expect(find(page)).toBeHidden();
    await page.waitForFunction(() => /\\const\{G\}/.test(window.n62.unitView?.view.line ?? ""));
    await up(page);
    await flick(page, "enter", "up"); // evaluate
    await expect(result(page)).toHaveAttribute("data-kind", "formula");
    await expect(page.getByTestId("unit-mark")).toHaveText("≈");
    await expect(page.getByText("G's σ needs values")).toBeVisible();
    await expect(freeNote(page)).toHaveCount(0);
    await expect(page.getByTestId("unit-sigma")).toHaveText("G's σ needs values"); // (the σ notes' own test id)
  });
});

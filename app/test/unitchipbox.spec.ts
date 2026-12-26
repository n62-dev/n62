// SPDX-License-Identifier: GPL-3.0-or-later
// R1060 (F592): on a Units line a result chip is drawn as its number (and σ); its unit is in its box alone, so what is
// drawn is what computes. Store ▶ of a Units result keeps the unit and says no "unit dropped". The real engine.
// Values derived: 3 m emptied is 3; 3 km's box changed to s, × 2, is 6 s; (3 km)² = 9 000 000 m²; 3 km / 2 = 1.5 km;
// 2·(9.81 ± 0.01) = 19.62 ± 0.02; 5 km in A, × 2 = 10 km.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, unitsKey } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const rows = (page: Page) => page.locator('.history [data-status="done"]');
const lastRow = (page: Page) => page.locator("article.item").last();
const UNIT_DRAWN = "color:var(--muted)"; // unitLatex's wrapper (input/chipUnit.ts)
const fieldValue = (page: Page): Promise<string> => page.evaluate(() => window.n62.unitView?.field.value ?? "");
/** The last Units row's drawn input. */
const input = (page: Page): Promise<string> => page.evaluate(() => window.n62.session.units.at(-1)?.units?.input ?? "");

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Units, a first result from `keys` (the number typed, then the box's unit), and the line cleared. */
async function firstResult(page: Page, typed: string[], unit: string[]): Promise<void> {
  await tap(page, ["@place", "d5", ...typed, "enter", ...unit, "enter"]);
  await expect(rows(page)).toHaveCount(1);
  await tap(page, ["esc", "esc"]);
}

/** The box of the chip on the line holds its unit, and the chip draws none of its own. */
async function drawnOnce(page: Page, unit: RegExp): Promise<void> {
  await expect.poll(() => fieldValue(page)).toMatch(unit);
  expect(await fieldValue(page)).not.toContain(UNIT_DRAWN);
}

test("Ans: the chip draws 3 once, m in its box; the box emptied, the result and the row are 3", async ({ page }) => {
  await firstResult(page, ["d3"], ["d9"]);
  await tap(page, ["shift", "add", "enter"]);
  await drawnOnce(page, /^\\res\{\d+\}\{3\}.*\\mathrm\{m\}/);
  await tap(page, ["bksp", "shift", "enter"]);
  await expect(result(page).locator(".value")).toHaveText("3");
  await expect(page.getByTestId("unit-unit")).toHaveCount(0);
  await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "3");
  expect(await input(page)).not.toContain(UNIT_DRAWN);
  expect(await input(page)).not.toContain("\\text{m}");
});

test("the box changed to s: 3 km's chip × 2 is 6 s, with s alone on the row", async ({ page }) => {
  await firstResult(page, ["d3"], ["d4", "d9"]);
  await tap(page, ["shift", "add", "mul", "d2", "enter"]);
  await drawnOnce(page, /^\\res\{\d+\}\{3\}/);
  await tap(page, ["left", "bksp", "d3", "shift", "enter"]);
  await expect(result(page).locator(".value")).toHaveText("6");
  await expect(page.getByTestId("unit-unit")).toHaveText("s");
  await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "6 s");
  expect(await input(page)).not.toContain(UNIT_DRAWN);
  expect(await input(page)).not.toContain("km");
});

test("Ans² of 3 km is 9 000 000 m², the unit drawn once", async ({ page }) => {
  await firstResult(page, ["d3"], ["d4", "d9"]);
  await tap(page, ["shift", "add", "sq", "enter"]);
  await drawnOnce(page, /\\res\{\d+\}\{3\}/);
  await tap(page, ["shift", "enter"]);
  await expect(result(page).locator(".value")).toHaveText("9 000 000"); // (an area is shown in m²)
  await expect(page.getByTestId("unit-unit")).toHaveText("m²");
  await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "9000000 m²");
  expect(await input(page)).not.toContain(UNIT_DRAWN);
});

test("Ans ÷ 2 of 3 km is 1.5 km", async ({ page }) => {
  await firstResult(page, ["d3"], ["d4", "d9"]);
  await tap(page, ["shift", "add", "div", "d2", "enter"]);
  await drawnOnce(page, /\\res\{\d+\}\{3\}/);
  await tap(page, ["shift", "enter"]);
  await expect(result(page).locator(".value")).toHaveText("1.5");
  await expect(page.getByTestId("unit-unit")).toHaveText("km");
  expect(await input(page)).not.toContain(UNIT_DRAWN);
});

test("σ: the chip draws its number and σ, m/s² in its box; × 2, then the box emptied", async ({ page }) => {
  await tap(page, ["@place", "d5"]);
  await page.waitForFunction(() => window.n62.session.view === "units");
  await page.evaluate(() => window.n62.entry.set("9.81\\pm0.01"));
  await tap(page, ["enter", "d9", "div", "d3", "sq", "enter"]);
  await expect(rows(page)).toHaveCount(1);
  await tap(page, ["esc", "esc", "shift", "add", "mul", "d2", "enter"]);
  await drawnOnce(page, /^\\res\{\d+\}\{9\.810?\\pm0\.010?\}/);
  await tap(page, ["shift", "enter"]);
  await expect(result(page).locator(".value")).toContainText("19.62");
  await expect(page.getByTestId("unit-unit")).toHaveText("m/s²");
  expect(await input(page)).not.toContain(UNIT_DRAWN);
  await tap(page, ["left", "shift", "esc", "shift", "enter"]);
  await expect(result(page).locator(".value")).toContainText("19.62");
  await expect(page.getByTestId("unit-unit")).toHaveCount(0);
});

test("a Home line's chip, copied by the units key, goes to Units as its number, its unit in its box", async ({ page }) => {
  await tap(page, ["d3"]);
  await unitsKey(page);
  await tap(page, ["d9", "enter"]);
  await expect(rows(page)).toHaveCount(1);
  await tap(page, ["esc", "esc"]);
  // Home's line set to a unit result's chip as a tapped row draws it, then the units key copies the line
  await page.evaluate(() => window.n62.session.setView("home"));
  await page.evaluate(() => window.n62.entry.set("\\res{1}{3\\htmlStyle{color:var(--muted);font-size:smaller}{\\,\\text{m}}}", { "res:1": { value: "3", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } } }));
  await unitsKey(page);
  await drawnOnce(page, /^\\res\{\d+\}\{3\}.*\\mathrm\{m\}/);
});

test("Store ▶ of a Units result: no \"unit dropped\" note, and A keeps km", async ({ page }) => {
  await tap(page, ["d5"]);
  await unitsKey(page);
  await tap(page, ["d4", "d9", "enter"]);
  await expect(rows(page)).toHaveCount(1);
  await tap(page, ["shift", "emark", "alpha", "vars", "enter"]);
  await expect(rows(page)).toHaveCount(2);
  await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.find((n) => n.name === "A")?.unit?.text)).toBe("km");
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["alpha", "vars", "mul", "d2", "enter", "shift", "enter"]);
  await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "10 km");
});

// A ▶ line typed after the boxes reads no box (R1009): the chip stores its own unit, so the row draws that unit again
for (const [box, keys] of [["untouched", []], ["changed to s", ["bksp", "d3"]], ["emptied", ["bksp"]]] as const) {
  test(`Esc, then ▶A with the box ${box}: the row draws 3 km, the unit A keeps`, async ({ page }) => {
    await firstResult(page, ["d3"], ["d4", "d9"]);
    await tap(page, ["shift", "add", "enter"]);
    await drawnOnce(page, /^\\res\{\d+\}\{3\}/);
    await tap(page, [...keys, "esc", "shift", "emark", "alpha", "vars", "enter"]);
    await expect(rows(page)).toHaveCount(2);
    const stored = (): Promise<string | undefined> => page.evaluate(() => window.n62.session.userNames.find((n) => n.name === "A")?.unit?.text);
    await expect.poll(stored).toBe("km");
    const row = await page.evaluate(() => window.n62.session.units.at(-1)?.latex ?? "");
    expect(row).toContain(UNIT_DRAWN);
    expect(row.match(/\\text\{[^}]*\}/g)).toEqual(["\\text{km}"]);
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
  });
}

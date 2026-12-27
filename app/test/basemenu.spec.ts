// SPDX-License-Identifier: GPL-3.0-or-later
// R193 (docs/04 5.4): Shift + − opens the Base menu for the last result: HEX, BIN, OCT, DEC. A pick sets that result's
// display form (R192). With text on the line the key is dead (the double pulse). Uses the real engine (GIAC_OUT).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, recordVibrations, sheet, sheetKey, tap, unitsKey, vibrations } from "./helpers.ts";

const last = (page: Page) => page.locator('[data-testid="result"] .result').last();
const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
const row = (page: Page, id: string) => sheet(page).locator(`[data-id="${id}"]`);
const calc = async (page: Page, keys: string[]): Promise<void> => {
  await open(page, "");
  await ready(page);
  await tap(page, [...keys, "enter"]);
};

test("255, Shift + −: HEX shows 0xFF, DEC goes back", async ({ page }) => {
  await calc(page, ["d2", "d5", "d5"]);
  await expect(last(page)).toHaveAttribute("data-text", "255");
  await tap(page, ["shift", "sub"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Base");
  await expect(sheet(page).locator('[role^="menuitem"]')).toHaveCount(4);
  await expect(row(page, "hex")).toHaveAttribute("aria-label", /HEX/);
  await row(page, "hex").tap();
  await expect(sheet(page)).toBeHidden();
  await expect(last(page)).toHaveAttribute("data-text", "0xFF");
  await tap(page, ["shift", "sub"]);
  await expect(row(page, "hex")).toHaveAttribute("data-selected", "true");
  await row(page, "bin").tap();
  await expect(last(page)).toHaveAttribute("data-text", "0b11111111");
  await tap(page, ["shift", "sub"]);
  await row(page, "oct").tap();
  await expect(last(page)).toHaveAttribute("data-text", "0o377");
  await tap(page, ["shift", "sub"]);
  await row(page, "dec").tap();
  await expect(last(page)).toHaveAttribute("data-text", "255");
});

test("the digits pick a row with the keypad (1 HEX, 4 DEC)", async ({ page }) => {
  await calc(page, ["d2", "d5", "d5"]);
  await expect(last(page)).toHaveAttribute("data-text", "255"); // the result is in: with none, Shift + − is a dead press (under load it arrives late)
  await tap(page, ["shift", "sub"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Base"); // the sheet is open before the digit (its code arrives late too)
  await sheetKey(page, ["d1"]);
  await expect(last(page)).toHaveAttribute("data-text", "0xFF");
});

test("1.5, Shift + −: the rows are dimmed and a message says only integers", async ({ page }) => {
  await calc(page, ["d1", "dot", "d5"]);
  await expect(last(page)).toHaveAttribute("data-text", "1.5");
  await tap(page, ["shift", "sub"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Base");
  for (const id of ["hex", "bin", "oct", "dec"]) await expect(row(page, id)).toHaveAttribute("aria-disabled", "true");
  await expect(sheet(page)).toContainText(/only integers/i);
  await sheetKey(page, ["d1"]); // a dimmed row does nothing
  await expect(sheet(page)).toBeVisible();
  await expect(last(page)).toHaveAttribute("data-text", "1.5");
});

test("text on the line: no menu, the line and the result stay, and the press is a dead one", async ({ page }) => {
  await recordVibrations(page);
  await calc(page, ["d2", "d5", "d5"]);
  await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
  await tap(page, ["d1", "shift"]);
  const before = (await vibrations(page)).length;
  await tap(page, ["sub"]);
  await expect.poll(async () => (await vibrations(page)).length - before).toBe(3); // the touch, then the double (onepulse.spec.ts)
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("1");
  await expect(last(page)).toHaveAttribute("data-text", "255");
});

test("no result yet, or an error as the last row: dead, no menu", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await tap(page, ["shift", "sub"]);
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("");
});

test("the tap on − still types a minus (R193 changes only its Shift layer)", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await tap(page, ["sub"]);
  expect(await entryValue(page)).toBe("-");
});

// G915 (F610): in a signed byte -1 is drawn 0xFF, but a typed 0xFF is 255 (R191): the chip of that row reads -1, so the
// next row is drawn true (-1+255 = 254, derived).
const signedByte = async (page: Page): Promise<void> => {
  await open(page, "");
  await ready(page);
  await tap(page, ["help", "d3", "d7"]); // Settings › Numbers › Word
  await row(page, "bits").locator('[data-option="8"]').tap();
  await row(page, "signed").tap();
  await tap(page, ["esc", "esc", "esc"]);
  await expect(sheet(page)).toBeHidden();
};
const hexRow = async (page: Page, keys: string[], dec: string, hex: string): Promise<void> => {
  await tap(page, [...keys, "enter"]);
  await expect(last(page)).toHaveAttribute("data-text", dec);
  await tap(page, ["shift", "sub"]);
  await row(page, "hex").tap();
  await expect(last(page)).toHaveAttribute("data-text", hex);
};
const newest = (page: Page) => page.evaluate(() => window.n62.session.home.at(-1)!.latex);
const TYPED_FF = ["d0", "x", "alpha", "pow", "alpha", "pow"];

test("G915: in a signed byte the chip of −1 shown as 0xFF reads −1, and the sum with a typed 0xFF is 254", async ({ page }) => {
  await signedByte(page);
  await hexRow(page, ["neg", "d1"], "-1", "0xFF");
  await tap(page, ["up", "enter"]); // the row's result goes on the line
  expect(await entryValue(page)).toBe("\\res{1}{-1}");
  await tap(page, ["add", ...TYPED_FF, "enter"]);
  await expect(last(page)).toHaveAttribute("data-text", "254");
  expect(await newest(page)).toBe("\\res{1}{-1}+0xFF");
  await expect(page.locator('[data-testid="result"] .result').first()).toHaveAttribute("data-text", "0xFF"); // the row itself stays in HEX
});

test("G915: a long negative value goes on as a chip of its exact integer, not as the rounded drawing", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await tap(page, ["help", "d3", "d7"]); // Settings › Numbers › Word: 64 bits (the default), signed
  await row(page, "signed").tap();
  await tap(page, ["esc", "esc", "esc"]);
  await expect(sheet(page)).toBeHidden();
  const digits = [..."1234567890123"].map((d) => `d${d}`);
  await tap(page, ["neg", ...digits, "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1); // with no result yet, Shift + − is a dead press
  await tap(page, ["shift", "sub"]);
  await row(page, "hex").tap();
  await expect(last(page)).toHaveAttribute("data-text", "0xFFFFFEE08E04FB35"); // 2^64 − 1234567890123 (derived)
  await tap(page, ["up", "enter"]);
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{1\}\{/);
  await tap(page, ["add", ...digits, "enter"]);
  await expect(last(page)).toHaveAttribute("data-text", "0"); // exact chip: −1234567890123 + 1234567890123
});

test("G915: the frozen Ans of that row is drawn −1 too", async ({ page }) => {
  await signedByte(page);
  await hexRow(page, ["neg", "d1"], "-1", "0xFF");
  await tap(page, ["add", ...TYPED_FF, "enter"]); // Ans first (R44)
  await expect(last(page)).toHaveAttribute("data-text", "254");
  expect(await page.evaluate(() => window.n62.session.home.at(-1)!.ans?.shown)).toBe("-1");
});

test("G915: a positive value's chip stays in HEX (typed and chipped 0xFF agree)", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await hexRow(page, ["d2", "d5", "d5"], "255", "0xFF");
  await tap(page, ["up", "enter"]);
  expect(await entryValue(page)).toBe("\\res{1}{\\mathrm{0xFF}}");
  await tap(page, ["add", ...TYPED_FF, "enter"]);
  await expect(last(page)).toHaveAttribute("data-text", "510");
});

// The units key carries a result onto Units' line by its own writer (units/open.ts), which draws the chip by the same rule.
const unitsLine = (page: Page): Promise<string> => page.evaluate(() => window.n62.unitView?.field.value ?? "");

test("G915: the units key carries that row to Units as −1 too", async ({ page }) => {
  await signedByte(page);
  await hexRow(page, ["neg", "d1"], "-1", "0xFF");
  await unitsKey(page);
  await expect.poll(() => unitsLine(page)).toContain("\\res{1}{-1}");
  expect(await unitsLine(page)).not.toContain("0xFF");
});

test("G915: a positive value carried to Units stays in HEX (unsigned word)", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await hexRow(page, ["d2", "d5", "d5"], "255", "0xFF");
  await unitsKey(page);
  await expect.poll(() => unitsLine(page)).toContain("\\res{1}{\\mathrm{0xFF}}");
});

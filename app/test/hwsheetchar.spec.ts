// SPDX-License-Identifier: GPL-3.0-or-later
// R1078 (F618): under a sheet a hardware character that is no letter or digit is text: it types itself into a filter and a name
// field refuses it with R357's line. Only a tap gives a key's letter. Real keydowns (page.keyboard).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, KEYSTORE, open, tap, unitsKey } from "./helpers.ts";

const store = (page: Page) => page.getByTestId("store");
const find = (page: Page) => page.getByTestId("find");
const line = (page: Page) => page.getByTestId("find-preview");
const filter = (page: Page) => page.getByTestId("sheet-filter");
const query = (page: Page): Promise<string | undefined> => page.evaluate(() => window.n62.shell.sheet?.level.filter);
const names = (page: Page) => page.evaluate(() => window.n62.session.userNames.map((u) => u.name));
const GRAMMAR = "is not a name: a letter first, then letters and digits, one subscript at the end";

/** 9 on the line, then "Store 9 in" with the focus on the line. */
async function storeNine(page: Page): Promise<void> {
  await tap(page, ["d9", ...KEYSTORE]);
  await expect(store(page)).toBeVisible();
  await page.evaluate(() => window.n62.entry.focus());
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "engine=fake");
});

for (const [typed, bad, rest] of [
  ["R*2", "R*", "R2"],
  ["L(2)", "L(", "L2"],
] as const) {
  test(`Store in: typed ${typed} is refused with the grammar's line, nothing is stored`, async ({ page }) => {
    await storeNine(page);
    await page.keyboard.type(typed.slice(0, 2));
    await expect(line(page)).toHaveText(`${bad} ${GRAMMAR}`);
    await expect(filter(page)).toHaveText(typed.slice(0, 1));
    await page.keyboard.type(typed.slice(2));
    expect(await query(page)).toBe(rest);
    await expect(store(page)).toBeVisible();
    expect(await entryValue(page)).toBe("9\\blacktriangleright"); // (Store ▶ as it was: the line untouched)
    expect(await names(page)).toEqual([]);
  });
}

test("Store in: each character that is no letter or digit is refused, an empty name included", async ({ page }) => {
  await storeNine(page);
  for (const ch of ["(", ")", "*", "/", "^", "+", "-", ".", ",", "=", "%", "|", "[", "{", "#", ":", ";", "!", "<", "\\", "_", " "]) {
    await page.keyboard.press(ch === " " ? "Space" : ch);
    await expect(line(page), ch).toHaveText(`${ch} ${GRAMMAR}`);
    await expect(filter(page), ch).toHaveCount(0);
  }
  expect(await entryValue(page)).toBe("9\\blacktriangleright"); // (Store ▶ as it was: the line untouched)
});

test("Find over a number: e is the letter e, not the ᴇ key's p", async ({ page }) => {
  await tap(page, ["d9", "math"]);
  await expect(find(page)).toBeVisible();
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("e");
  expect(await query(page)).toBe("e");
});

test("control: Store in takes typed letters and digits; _ is the line's subscript", async ({ page }) => {
  await storeNine(page);
  await page.keyboard.type("Ab1");
  expect(await query(page)).toBe("Ab1");
  await page.keyboard.type("_");
  await expect(store(page)).toBeHidden();
  await expect.poll(() => entryValue(page)).toMatch(/^9\\blacktriangleright ?Ab1_/);
});

test("R1110: Store in, pi2 then _ puts the typed letters on the line, not π", async ({ page }) => {
  await storeNine(page);
  await page.keyboard.type("pi2_");
  await expect(store(page)).toBeHidden();
  await expect.poll(() => entryValue(page)).toMatch(/^9\\blacktriangleright ?pi2_/);
});

test("control: a keypad tap under Store in and Find types the key's letter", async ({ page }) => {
  await storeNine(page);
  await tap(page, ["paren", "mul"]);
  expect(await query(page)).toBe("NX");
  await tap(page, ["esc", "esc"]);
  await tap(page, ["math", "paren"]);
  expect(await query(page)).toBe("n");
});

test("Find: x*y/z^2+(1) keeps the query as typed, and so do the other characters", async ({ page }) => {
  await tap(page, ["math"]);
  await expect(find(page)).toBeVisible();
  await page.keyboard.type("x*y/z^2+(1)");
  expect(await query(page)).toBe("x*y/z^2+(1)");
  for (let i = 0; i < 11; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type("m-,=_%|[]{}<>!#:;\\ .");
  expect(await query(page)).toBe("m-,=_%|[]{}<>!#:;\\ .");
  expect(await entryValue(page)).toBe("");
});

test("Find over the unit view: (kg) keeps the query as typed", async ({ page }) => {
  await unitsKey(page);
  await tap(page, ["math"]);
  await expect(find(page)).toBeVisible();
  await page.keyboard.type("(kg)*m");
  expect(await query(page)).toBe("(kg)*m");
});

test("control: on Find's empty query . and the space bar pick rows 11 and 12 (R780)", async ({ page }) => {
  await tap(page, ["math"]);
  await page.keyboard.press(".");
  await expect(page.getByTestId("sheet-title")).toHaveText("Find › Bits and words");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("sheet-title")).toHaveText("Find › Complex numbers");
});

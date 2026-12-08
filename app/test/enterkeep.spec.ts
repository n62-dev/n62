// SPDX-License-Identifier: GPL-3.0-or-later
// R899 (owner's G2 check, 2026-12-02): an Enter whose line the parser refuses (`2+`) makes its error row and keeps the line, the caret
// where it was; a second Enter on the unchanged line adds no second row. An engine error (1/0) clears the line as before.
import { expect, test } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

const caret = (page: import("@playwright/test").Page): Promise<{ pos: number; last: number }> =>
  page.evaluate(() => {
    const f = window.n62.entry.field;
    if (!f) throw new Error("no field");
    return { pos: f.position, last: f.lastOffset };
  });

test("2+ Enter: one error row, the line stays with the caret at its end, a second Enter adds no row", async ({ page }) => {
  await open(page, "engine=fake");
  await tap(page, ["d2", "add", "enter"]);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1);
  await expect(page.locator('[data-status="error"]')).toContainText("something is missing");
  expect(await entryValue(page)).toBe("2+");
  const c = await caret(page);
  expect(c.pos).toBe(c.last);
  await tap(page, ["enter", "enter"]);
  await page.waitForTimeout(300);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1);
  expect(await entryValue(page)).toBe("2+");
  // the line changes: the next Enter is a new line
  await tap(page, ["d3", "enter"]);
  await expect(page.getByTestId("result").last()).toBeVisible();
  expect(await entryValue(page)).toBe("");
});

test("an engine error (1/0) clears the line as before", async ({ page }) => {
  await open(page, "");
  await tap(page, ["d1", "div", "d0", "enter"]);
  await expect(page.getByTestId("result").last()).toBeVisible();
  expect(await entryValue(page)).toBe("");
});

test("the entry step still on its way: the refused line is put back and a second Enter adds no row", async ({ page }) => {
  await page.route("**/src/input/entry.ts*", async (route) => {
    await new Promise((r) => setTimeout(r, 1500)); // (a first Enter in the first seconds, or a browser that never preloads)
    await route.continue();
  });
  await open(page, "engine=fake");
  await tap(page, ["d2", "add", "enter"]);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1, { timeout: 10_000 });
  await expect.poll(() => entryValue(page)).toBe("2+");
  const c = await caret(page);
  expect(c.pos).toBe(c.last);
  await tap(page, ["enter"]);
  await page.waitForTimeout(300);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1);
  expect(await entryValue(page)).toBe("2+");
});

test("an edit away and back (MathLive's own typing) lets the next Enter make a new row", async ({ page }) => {
  await open(page, "engine=fake");
  await tap(page, ["d2", "add", "enter"]);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1);
  expect(await entryValue(page)).toBe("2+");
  await page.evaluate(() => {
    const f = window.n62.entry.field;
    if (!f) throw new Error("no field");
    f.executeCommand("deleteBackward"); // the line is 2, then 2+ again: not by a key of the keypad
    f.executeCommand(["insert", "+"]);
  });
  expect(await entryValue(page)).toBe("2+");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="error"]')).toHaveCount(2);
});

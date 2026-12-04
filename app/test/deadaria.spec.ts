// SPDX-License-Identifier: GPL-3.0-or-later
// R340 (F238): a key that does nothing in the current layer says so to a screen reader: aria-disabled="true" beside data-dead,
// on the keys that do nothing; a live key never has it, nor a key the open sheet still takes (drawn dead, it acts); a dead key still does nothing when pressed.
import { expect, test, type Page } from "@playwright/test";
import { deadTap, entryValue, open, sheet, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const key = (page: Page, id: string) => page.locator(`.pad [data-key="${id}"]`);

/** Every pad key that has one of the two attributes without the other. */
const mismatch = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".pad .key")]
      .filter((k) => (k.dataset["dead"] === "true") !== (k.getAttribute("aria-disabled") === "true"))
      .map((k) => k.dataset["key"] ?? ""),
  );

test("under Shift the dead cell (a b/c; 7 is the list sheet since R330) is aria-disabled; with Shift off nothing is; a live key never is", async ({ page }) => {
  await expect(key(page, "frac")).not.toHaveAttribute("aria-disabled", /.*/);
  await tap(page, ["shift"]);
  for (const id of ["frac"]) {
    await expect(key(page, id), id).toHaveAttribute("data-dead", "true");
    await expect(key(page, id), id).toHaveAttribute("aria-disabled", "true");
  }
  for (const id of ["fmt", "sin", "enter", "d7"]) await expect(key(page, id), id).not.toHaveAttribute("aria-disabled", /.*/);
  expect(await mismatch(page)).toEqual([]);
  await deadTap(page, "frac"); // a dead press: it does nothing and uses up the one-shot Shift
  await expect(key(page, "frac")).not.toHaveAttribute("aria-disabled", /.*/);
  expect(await mismatch(page)).toEqual([]);
});

test("a dead key still does nothing when pressed, and is drawn dead until then", async ({ page }) => {
  await tap(page, ["shift"]);
  await expect(key(page, "frac")).toHaveAttribute("data-dead", "true");
  await deadTap(page, "frac");
  expect(await entryValue(page)).toBe("");
});

test("in an open list the keys it does not use are aria-disabled, and are not after Esc", async ({ page }) => {
  await page.evaluate(() => {
    const leaf = (label: string) => ({ id: label, label, run: () => undefined });
    window.n62.shell.showMenu("Test", ["a", "b", "c"].map(leaf));
  });
  await expect(sheet(page)).toBeVisible();
  await expect(key(page, "sin")).toHaveAttribute("aria-disabled", "true");
  await expect(key(page, "d1")).not.toHaveAttribute("aria-disabled", /.*/);
  expect(await mismatch(page)).toEqual([]);
  await tap(page, ["esc"]);
  await expect(key(page, "sin")).not.toHaveAttribute("aria-disabled", /.*/);
});

test("in the store sheet aria-disabled follows data-dead on every key (7 before a letter)", async ({ page }) => {
  await tap(page, ["d7", "shift", "emark"]);
  await expect(key(page, "d7")).toHaveAttribute("data-dead", "true");
  await expect(key(page, "d7")).toHaveAttribute("aria-disabled", "true");
  expect(await mismatch(page)).toEqual([]);
});

test("a key the open sheet still takes is not aria-disabled, though it is drawn dead: the palette's mul picks a row", async ({ page }) => {
  await tap(page, ["d2", "shift", "d6"]);
  await expect(key(page, "mul")).toHaveAttribute("data-dead", "true");
  await expect(key(page, "mul")).not.toHaveAttribute("aria-disabled", /.*/);
  await tap(page, ["mul"]);
  expect(await entryValue(page)).toBe("2\\operatorname{\\mathrm{OR}}");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// R987 (F4 of the hunts of 2026-12-07): each ⌫ and Del press is its own Undo step (decisions.md "⌫ and Del follow one model":
// "Undo undoes a whole key"). MathLive's undo merged a run of deletes into one step, so `1 + 2 × 3 ⌫ ⌫ ⌫` and one Undo gave the
// whole line back. Controls: typed keys, a template key and Redo, one step each. Expected values are derived (one key, one step).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap, tapTwice } from "./helpers.ts";

const DEL = ["shift", "bksp"];
const HOME = ["shift", "undo"]; // ⇤

/** Presses `key` (ids) once per expected line, checking the line after each press. */
async function walk(page: Page, key: string[], lines: string[]): Promise<void> {
  for (const line of lines) {
    await tap(page, key);
    expect(await entryValue(page)).toBe(line);
  }
}

test("three ⌫ then three Undo walk back one press each; Redo walks forward again", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "add", "d2", "mul", "d3"]);
  await walk(page, ["bksp"], ["1+2\\times", "1+2", "1+"]);
  await walk(page, ["undo"], ["1+2", "1+2\\times", "1+2\\times3"]);
  await walk(page, ["redo"], ["1+2\\times", "1+2", "1+"]);
});

test("three Del from the line's start, then three Undo, one press each", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "add", "d2", "mul", "d3", ...HOME]);
  await walk(page, DEL, ["+2\\times3", "2\\times3", "\\times3"]);
  await walk(page, ["undo"], ["2\\times3", "+2\\times3", "1+2\\times3"]);
});

test("a result chip: ⌫ takes the 3, the ×, then the chip; each Undo brings back one", async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["d1", "div", "d3", "enter"]);
  const result = page.locator('[data-testid="result"] .result').last();
  await expect(result).toHaveAttribute("data-text", "0.333333333333");
  await tapTwice(result);
  await tap(page, ["mul", "d3"]);
  const chip = "\\res{1}{0.333333333333}";
  expect(await entryValue(page)).toBe(`${chip}\\times3`);
  await walk(page, ["bksp"], [`${chip}\\times`, chip, ""]);
  await walk(page, ["undo"], [chip, `${chip}\\times`, `${chip}\\times3`]);
});

test("control: typed keys and a template key are one Undo step each", async ({ page }) => {
  await open(page);
  await tap(page, ["d4", "add", "shift", "sq", "d9"]);
  expect(await entryValue(page)).toBe("4+\\sqrt9");
  await walk(page, ["undo"], ["4+\\sqrt{\\placeholder{}}", "4+", "4", ""]);
  await walk(page, ["redo"], ["4", "4+", "4+\\sqrt{\\placeholder{}}", "4+\\sqrt9"]);
});

test("⌫ ⌫ then a typed key: Undo takes back the key, then each ⌫ on its own", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "add", "d2", "bksp", "bksp", "d5"]);
  expect(await entryValue(page)).toBe("15");
  await walk(page, ["undo"], ["1", "1+", "1+2"]);
});

// R1002 (audit, fix round 2): a sign typed on x²'s selected □ base goes into it, (−)², in two edits (an insert, then a delete of
// the □ after the sign); one Undo takes the whole key back to the □ selected, never to the never-drawn (−□)²
/** The line and its selection's LaTeX ("" when collapsed). */
const lineSel = (page: Page): Promise<[string, string]> =>
  page.evaluate(() => {
    const mf = document.querySelector("math-field") as unknown as { value: string; selectionIsCollapsed: boolean; selection: unknown; getValue: (s: unknown, f: string) => string };
    return [mf.value, mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex")] as [string, string];
  });

test("R1002: x², (−), Undo leaves □² with the □ selected", async ({ page }) => {
  await open(page);
  await tap(page, ["sq", "neg"]);
  expect(await entryValue(page)).toBe("\\left(-\\right)^2");
  await tap(page, ["undo"]);
  expect(await lineSel(page)).toEqual(["\\placeholder{}^2", "\\placeholder{}"]);
});

test("R1002: x², (−), 3, Undo takes back the 3 alone", async ({ page }) => {
  await open(page);
  await tap(page, ["sq", "neg", "d3"]);
  expect(await entryValue(page)).toBe("\\left(-3\\right)^2");
  await walk(page, ["undo"], ["\\left(-\\right)^2", "\\placeholder{}^2"]);
});

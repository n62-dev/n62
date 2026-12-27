// SPDX-License-Identifier: GPL-3.0-or-later
// R1059 (F591): a bracket (or a function's bracket) and its power are two atoms to MathLive, with a caret offset between them;
// ▶ and ◀ stopped there, so the next key became the power's base and the bracket lost its power, unmarked. No stop there now:
// ▶ from inside the bracket goes into the exponent, ◀ from after the power goes into the exponent, then inside the bracket; a
// hardware `)` (or `|`) goes past the power. Textbook entry, on the real engine. Values derived by hand: (−3)^12 = 531441;
// (−3)^42 = 3^42 = 1.09418989132E20; (1+2)^(2+1) = 27; (−2)^(+1−1) = 1; sin(2)^2 = (1 − cos 4)/2 = 0.826821810432;
// (1+15)^2 = 256; (−3)^2 + 1 = 10; (2)^2 + 1 = 5; (3+4)^2 = 49; (1+1)^2 + 1 = 5; |−3|^(−1) + 1 = 1.33333333333.
// The exponent typed after xʸ keeps these stops; ▶ and ◀ step over x²'s and x⁻¹'s own (R1068, fixedexp.spec.ts).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Enter, then the one result's text. */
const enterGives = async (page: Page, text: string): Promise<void> => {
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
};

// [keys, the line before Enter, the result]
const ROWS: [string, string, string][] = [
  ["pow neg d3 right d2 left left right add d1", "\\left(-3\\right)^{+12}", "531441"],
  ["pow neg d3 right d2 left left right d4", "\\left(-3\\right)^{42}", "1.09418989132E20"],
  ["paren d1 add d2 right pow d2 left left right right add d1", "\\left(1+2\\right)^{2+1}", "27"],
  ["pow neg d2 right neg d1 left left left right add d1", "\\left(-2\\right)^{+1-1}", "1"],
  // x²'s own 2 is stepped over, so ◀ from after it is inside the bracket
  ["sin d1 right sq left add d1", "\\sin\\left(1+1\\right)^2", "0.826821810432"],
  ["paren d1 add d1 right sq left d5", "\\left(1+15\\right)^2", "256"],
  // controls: ▶ from the bracket lands after x², and x² then ▶ leaves the power as before
  ["sq neg d3 right add d1", "\\left(-3\\right)^2+1", "10"],
  ["paren d2 right sq right add d1", "\\left(2\\right)^2+1", "5"],
];

for (const [keys, line, result] of ROWS) {
  test(`${keys} gives ${line} = ${result}`, async ({ page }) => {
    await tap(page, keys.split(" "));
    expect(await entryValue(page)).toBe(line);
    await enterGives(page, result);
  });
}

test("xʸ after ▶ from the bracket goes into the exponent: no double superscript", async ({ page }) => {
  await tap(page, "pow neg d3 right d2 left left right pow d2".split(" "));
  expect(await entryValue(page)).not.toContain("^2^2");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="error"]')).toHaveCount(1);
  await expect(page.getByText("double superscript")).toHaveCount(0);
});

// the hardware `)`: the caret at `at` in the set line, then the typed keys
const HW: [string, number, string, string, string][] = [
  ["\\left(1+1\\right)^{2}", 4, ")+1", "\\left(1+1\\right)^2+1", "5"],
  ["\\left(1+1\\right)^{\\placeholder{}}", 4, ")2", "\\left(1+1\\right)^2", "4"],
  ["\\left|-3\\right|^{-1}", 3, "|+1", "\\left|-3\\right|^{-1}+1", "1.33333333333"],
  // R1049's empty pair takes the text after its power, never the power
  ["\\left(\\placeholder{}\\right)^{2}3+4", -1, ")", "\\left(3+4\\right)^2", "49"],
];

for (const [start, at, keys, line, result] of HW) {
  test(`a hardware closing key keeps the power: ${start} then ${keys}`, async ({ page }) => {
    await page.evaluate(([l, a]) => {
      window.n62.entry.set(l);
      const mf = window.n62.entry.field!;
      mf.focus();
      mf.position = a < 0 ? mf.lastOffset : a;
    }, [start, at] as const);
    for (const k of keys) await page.keyboard.press(k, { delay: 20 });
    await expect.poll(() => entryValue(page)).toBe(line);
    await enterGives(page, result);
  });
}

// R1059f1: the same gap on a matrix, a root and a fraction. ◀ from after the power ends inside the box, not before the power
// (one ◀ over x²'s own 2, R1068; three over a set line's): [15]^2 = [[225]]; [1+1]^2 = [[4]]; (√25)^2 = 25; (1/25)^2 = 0.0016.
const M = "shift d5 d1 right right right right right sq left";
const BOXES: [string, string, string][] = [
  [`${M} d5`, "\\begin{pmatrix}15\\end{pmatrix}^2", "[[225]]"],
  [`${M} add d1`, "\\begin{pmatrix}1+1\\end{pmatrix}^2", "[[4]]"],
];

for (const [keys, line, result] of BOXES) {
  test(`${keys} gives ${line} = ${result}`, async ({ page }) => {
    await tap(page, keys.split(" "));
    expect(await entryValue(page)).toBe(line);
    await enterGives(page, result);
  });
}

// [the set line, the line after ◀ ◀ ◀ 5, the result]
const SET: [string, string, string][] = [
  ["\\sqrt2^2", "\\sqrt{25}^2", "25"],
  ["\\frac12^2", "\\frac{1}{25}^2", "0.0016"],
];

for (const [start, line, result] of SET) {
  test(`◀ ◀ ◀ d5 on ${start} types into the box: ${line} = ${result}`, async ({ page }) => {
    await page.evaluate((l) => {
      window.n62.entry.set(l);
      window.n62.entry.field!.focus();
    }, start);
    await tap(page, ["left", "left", "left", "d5"]);
    expect(await entryValue(page)).toBe(line);
    await enterGives(page, result);
  });
}

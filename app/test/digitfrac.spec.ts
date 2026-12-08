// SPDX-License-Identifier: GPL-3.0-or-later
// R985 (hunt 2026-12-07, F3): a digit typed straight before a fraction gets × on the line, so `1 ÷ 2 ▶ ⇤ 3` is 3×½ = 1.5, drawn
// with ×, never `3\frac12`: drawn "3 ½" like the mixed-number template's 3½ (= 3.5) and computed as the product 1.5 (a silent
// wrong answer, R376's rule). The template's `\tfrac` keeps its mixed number. Controls: a digit after a fraction, line entry (no
// stacked fraction), a pick beside a fraction (R746/R937, oneTerm.ts asPick). The last test is the entry sweep's v1 on this
// family: the reader (entrysweep/independent.ts) reads a whole number beside a fraction as the mixed number it looks like, so the
// old line fails as kind d. Expected values derived by hand (3 × 1/2, 34 × 1/2, 3 + 1/2).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, sheet, tap } from "./helpers.ts";
import { asciiOf } from "./entrysweep/independent.ts";
import { lineValue, Values } from "./entrysweep/value.ts";

test.use({ viewport: { width: 412, height: 915 } });

const HOME = ["shift", "undo"]; // ⇤

async function ready(page: Page): Promise<void> {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}

/** Enter, then the new row's result (data-text) and its drawn input. */
async function enter(page: Page, value: string): Promise<string> {
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", value);
  return (await page.locator("article.item[data-status]").last().locator(".in").textContent()) ?? "";
}

test("1 ÷ 2 ▶ ⇤ 3: the line is 3×½ = 1.5, its row drawn with ×", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
  expect(await enter(page, "1.5")).toContain("×");
});

test("a second digit joins the number: 1 ÷ 2 ▶ ⇤ 3 4 is 34×½ = 17", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "d4"]);
  expect(await entryValue(page)).toBe("34\\times\\frac12");
  await enter(page, "17");
});

// R985f1 (pass 308's entry default): the × goes with its digit. An infix key typed between the digit and that × takes its place,
// and ⌫ (Del) on a digit that is the whole number before it takes the × too. Expected values by hand: 3 + 4 × 1/2 = 5,
// 3 − 1/2 = 2.5, 3 × 1/2 = 1.5, 3² × 1/2 = 4.5.
test("an infix key takes the ×'s place: 1 ÷ 2 ▶ ⇤ 3 + 4 is 3+4×½ = 5", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "add"]);
  expect(await entryValue(page)).toBe("3+\\frac12");
  await tap(page, ["d4"]);
  expect(await entryValue(page)).toBe("3+4\\times\\frac12");
  await enter(page, "5");
});

test("1 ÷ 2 ▶ ⇤ 3 − is 3−½ = 2.5", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "sub"]);
  expect(await entryValue(page)).toBe("3-\\frac12");
  await enter(page, "2.5");
});

test("1 ÷ 2 ▶ ⇤ 3 × keeps one ×: 3×½ = 1.5", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "mul"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
  await enter(page, "1.5");
});

test("⌫ on the one digit takes its × too: 1 ÷ 2 ▶ ⇤ 3 ⌫ is ½ again", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "bksp"]);
  expect(await entryValue(page)).toBe("\\frac12");
  await enter(page, "0.5");
});

test("⌫ on the second digit leaves the ×: 1 ÷ 2 ▶ ⇤ 3 4 ⌫ is 3×½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "d4", "bksp"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
  await enter(page, "1.5");
});

test("Del before the one digit takes its × too: 1 ÷ 2 ▶ ⇤ 3 ◀ Del is ½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "left", "shift", "bksp"]);
  expect(await entryValue(page)).toBe("\\frac12");
});

test("control: x² right after the digit raises it: 1 ÷ 2 ▶ ⇤ 3 x² is 3²×½ = 4.5", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "sq"]);
  await enter(page, "4.5");
});

test("control: one Undo takes the + back, × and all: 3×½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "add", "undo"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
});

// R985f2: the × the key takes and the key are one Undo step, so no Undo press shows the same line again (decisions.md "Undo undoes
// a whole key"). Expected lines derived: one key that changes the line, one step.
for (const [key, line] of [["add", "3+\\frac12"], ["sub", "3-\\frac12"]] as const) {
  test(`${key} in the ×'s place is one Undo step: Undo is 3×½, then ½`, async ({ page }) => {
    await ready(page);
    await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", key]);
    expect(await entryValue(page)).toBe(line);
    await tap(page, ["undo"]);
    expect(await entryValue(page)).toBe("3\\times\\frac12");
    await tap(page, ["undo"]);
    expect(await entryValue(page)).toBe("\\frac12");
  });
}

test("× on its own × changes nothing, so it is no Undo step: one Undo is ½, Redo 3×½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "mul", "undo"]);
  expect(await entryValue(page)).toBe("\\frac12");
  await tap(page, ["redo"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
});

test("control: Redo twice after the two Undos is 3×½, then 3+½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "add", "undo", "undo", "redo"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
  await tap(page, ["redo"]);
  expect(await entryValue(page)).toBe("3+\\frac12");
});

test("control: after that Undo the caret is before the × again: + is 3+½, a digit joins the 3", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", ...HOME, "d3", "add", "undo", "add"]);
  expect(await entryValue(page)).toBe("3+\\frac12");
  await tap(page, ["undo", "d4"]);
  expect(await entryValue(page)).toBe("34\\times\\frac12");
});

test("a caret put before the fraction (a tap's place) then 3: 3×½", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right"]);
  await page.evaluate(() => {
    (window.n62.entry.field as unknown as { position: number }).position = 0;
  });
  await tap(page, ["d3"]);
  expect(await entryValue(page)).toBe("3\\times\\frac12");
  await enter(page, "1.5");
});

test("control: the mixed-number template 3, 1, 2 stays 3½ = 3.5", async ({ page }) => {
  await ready(page);
  await tap(page, ["d3", "tmpl"]);
  await sheet(page).locator('[data-id="mixed"]').tap();
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["d1", "right", "d2"]);
  expect(await entryValue(page)).toBe("3\\tfrac12");
  await enter(page, "3.5");
});

test("control: a digit typed after a fraction gets no ×: 1 ÷ 2 ▶ 3", async ({ page }) => {
  await ready(page);
  await tap(page, ["d1", "div", "d2", "right", "d3"]);
  expect(await entryValue(page)).toBe("\\frac123"); // (½ then 3: MathLive's \frac{1}{2}3)
  await enter(page, "1.5");
});

test("control: line entry, 1 ÷ 2 ⇤ 3 is 31÷2 = 15.5 (no fraction to stand beside)", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["d1", "div", "d2", ...HOME, "d3"]);
  expect(await entryValue(page)).toBe("31\\div2");
  await enter(page, "15.5");
});

test("control: a pick of 3 before a fraction is 3×½ by asPick (R937), one ×", async ({ page }) => {
  await ready(page);
  await tap(page, ["d3", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "3");
  await tap(page, ["d1", "div", "d2", "right"]);
  await page.evaluate(() => {
    (window.n62.entry.field as unknown as { position: number }).position = 0;
  });
  await page.locator("article.item[data-status]").last().locator(".in").tap();
  await tap(page, ["enter"]);
  await expect.poll(() => entryValue(page)).toBe("3\\times\\frac12");
  await enter(page, "1.5");
});

test("the sweep's v1 reads a whole number beside a fraction as the mixed number it looks like", async () => {
  const v = await Values.load();
  // the old line: drawn 3 ½, sent as the product: kind d
  expect(lineValue(v, asciiOf("3\\frac12"), { giac: "3*(1/2)", names: {} }, "3\\frac12")).toHaveProperty("problem");
  // the template's mixed number, and the line with × (this package)
  expect(lineValue(v, asciiOf("3\\tfrac{1}{2}"), { giac: "(3+1/2)", names: {} }, "3\\tfrac{1}{2}")).toHaveProperty("ok", true);
  expect(lineValue(v, asciiOf("3\\times\\frac12"), { giac: "3*(1/2)", names: {} }, "3\\times\\frac12")).toHaveProperty("ok", true);
  // a sign before it takes the whole mixed number, a power after it raises it whole, as the parser's \tfrac does
  expect(lineValue(v, asciiOf("-3\\tfrac{1}{2}"), { giac: "-(3+1/2)", names: {} }, "-3\\tfrac{1}{2}")).toHaveProperty("ok", true);
  expect(lineValue(v, asciiOf("2\\times-3\\tfrac{1}{2}"), { giac: "2*(-(3+1/2))", names: {} }, "")).toHaveProperty("ok", true);
  expect(lineValue(v, asciiOf("3\\tfrac{1}{2}^{2}"), { giac: "(3+1/2)^2", names: {} }, "")).toHaveProperty("ok", true);
  // a fraction then a number, and a decimal before a fraction: a product, and not read
  expect(lineValue(v, asciiOf("\\frac12 3"), { giac: "(1/2)*3", names: {} }, "")).toHaveProperty("ok", true);
  expect(lineValue(v, asciiOf("2.5\\frac12"), { giac: "2.5*(1/2)", names: {} }, "")).toHaveProperty("skip");
});

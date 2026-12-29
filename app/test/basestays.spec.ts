// SPDX-License-Identifier: GPL-3.0-or-later
// R1094 (F668; owner, 2026-12-28: "(3+1)², stay in the box"): in textbook entry, a key typed after a digit in a key-written
// power's base stays in the base: x², 3, +, 1 is (3+1)² = 16, not 3+1² = 4. The base is bracketed as the key goes in (R1002's way
// with a sign). Digits and the point extend the number; ▶ leaves the base as before. Values derived: (3+1)² = 16, (3×2)² = 36,
// (3+1)⁻¹ = 0.25, (3²)² = 81, 3²·4 = 36, 3.5² = 12.25, (−3+1)² = 4. Home, the real engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const PH = "\\placeholder{}";
const enter = async (page: Page, text: string): Promise<void> => {
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await expect(lastResult(page)).toHaveAttribute("data-text", text);
};

const ROWS: readonly [string, string[], string, string][] = [
  ["x², 3, +, 1", ["sq", "d3", "add", "d1"], "\\left(3+1\\right)^2", "16"],
  ["x², 3, ×, 2", ["sq", "d3", "mul", "d2"], "\\left(3\\times2\\right)^2", "36"],
  ["x⁻¹, 3, +, 1", ["shift", "div", "d3", "add", "d1"], "\\left(3+1\\right)^{-1}", "0.25"],
  ["x², 3, x²", ["sq", "d3", "sq"], "\\left(3^2\\right)^2", "81"],
];
for (const [what, keys, line, value] of ROWS) {
  test(`${what} stays in the base`, async ({ page }) => {
    await tap(page, keys);
    expect(await entryValue(page)).toBe(line);
    await enter(page, value);
  });
}

test("x², 3, sin, 1, ▶ is (3·sin(1))²", async ({ page }) => {
  await tap(page, ["sq", "d3", "sin", "d1", "right"]);
  expect(await entryValue(page)).toBe("\\left(3\\sin\\left(1\\right)\\right)^2");
});

const UNCHANGED: readonly [string, string[], string, string][] = [
  ["x², 3, ▶, 4 is 3²·4", ["sq", "d3", "right", "d4"], "3^24", "36"],
  ["x², 3, ., 5 is 3.5²", ["sq", "d3", "dot", "d5"], "3.5^2", "12.25"],
  ["x², (−), 3, +, 1 is (−3+1)²", ["sq", "neg", "d3", "add", "d1"], "\\left(-3+1\\right)^2", "4"],
];
for (const [what, keys, line, value] of UNCHANGED) {
  test(what, async ({ page }) => {
    await tap(page, keys);
    expect(await entryValue(page)).toBe(line);
    await enter(page, value);
  });
}

test("line entry: x², 3, +, 1 is (3+1)²", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["sq", "d3", "add", "d1"]);
  await enter(page, "16");
});

// every node and template key stays inside the base's bracket, the ² on the bracket
const KEYS: readonly [string, string[]][] = [
  ["−", ["sub"]],
  ["x^y", ["pow"]],
  ["x⁻¹", ["shift", "div"]],
  ["√", ["shift", "sq"]],
  ["÷", ["div"]],
  ["( )", ["paren"]],
  ["ᴇ", ["emark"]],
  ["π", ["shift", "d3"]],
  ["x", ["x"]],
];
for (const [what, keys] of KEYS) {
  test(`x², 3, ${what}: in the base`, async ({ page }) => {
    await tap(page, ["sq", "d3", ...keys]);
    expect(await entryValue(page)).toMatch(/^\\left\((\\frac\{)?3.*\\right\)\^2$/);
  });
}

test("3, x², ◀, +, 1 is (3+1)²", async ({ page }) => {
  await tap(page, ["d3", "sq", "left", "add", "d1"]);
  expect(await entryValue(page)).toBe("\\left(3+1\\right)^2");
});

test("2, ×, x², 3, +, 1 brackets the base alone", async ({ page }) => {
  await tap(page, ["d2", "mul", "sq", "d3", "add", "d1"]);
  expect(await entryValue(page)).toBe("2\\times\\left(3+1\\right)^2");
});

test("x², 1, ., 5, +, 1: the whole number is the base", async ({ page }) => {
  await tap(page, ["sq", "d1", "dot", "d5", "add", "d1"]);
  expect(await entryValue(page)).toBe("\\left(1.5+1\\right)^2");
});

for (const [what, keys] of [["+", ["add"]], ["x²", ["sq"]], ["sin", ["sin"]]] as const) {
  test(`x², 3, ${what}, ⌫ gives back 3² with the caret in the base`, async ({ page }) => {
    await tap(page, ["sq", "d3", ...keys, "bksp"]);
    expect(await entryValue(page)).toBe("3^2");
    await tap(page, ["d5"]);
    expect(await entryValue(page)).toBe("35^2");
  });
}

test("x², 3, +, Undo takes the key and its bracket in one step", async ({ page }) => {
  await tap(page, ["sq", "d3", "add", "undo"]);
  const undone = await entryValue(page);
  expect(undone).toBe("3^2");
});

test("an empty □ base is still R989: x², ×, goes before the □", async ({ page }) => {
  await tap(page, ["sq", "mul"]);
  expect(await entryValue(page)).toBe(`\\times${PH}^2`);
});

test("x², 3, Ans goes into the base", async ({ page }) => {
  await tap(page, ["d5", "enter", "d3", "sq", "left", "shift", "add"]); // (x² on an empty line with a result is Ans²)
  expect(await entryValue(page)).toMatch(/^\\left\(3.*\\right\)\^2$/);
});

for (const [what, key] of [[",", "comma"], ["Store ▶", "emark"]] as const) {
  test(`x², 3, ${what}: after the power, not in the base`, async ({ page }) => {
    await tap(page, ["sq", "d3", ...(key === "emark" ? ["shift", key] : [key])]);
    expect(await entryValue(page)).toMatch(/^3\^2(,|\\blacktriangleright)$/);
  });
}

test("x², hardware log10(: the typed name is replaced, not bracketed as a number", async ({ page }) => {
  // the first hardware letter loads the names; a ( before they are in is the bracket pair
  await expect
    .poll(async () => {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["sq"]);
      await page.keyboard.type("log10(");
      return entryValue(page);
    })
    .toBe(`\\log\\left(${PH}\\right)^2`); // Find's insert for log10 (find/functions.yaml): \log is base 10
  await page.keyboard.type("100");
  await enter(page, "4"); // (log10 100)² = 2²
});

// ---- R1094f1 (owner, 2026-12-28): a letter or constant as the base follows the number's rule, (x+1)² --------------------------

const A = "\\alpha"; // Chars (Shift + Vars), its first cell
const LETTER_ROWS: readonly [string, string[], string][] = [
  ["x², x, +, 1", ["sq", "x", "add", "d1"], "\\left(x+1\\right)^2"],
  ["x², x, ×, 2", ["sq", "x", "mul", "d2"], "\\left(x\\times2\\right)^2"],
  ["x², x, −, 1", ["sq", "x", "sub", "d1"], "\\left(x-1\\right)^2"],
  ["x², x, √, 2, ▶", ["sq", "x", "shift", "sq", "d2", "right"], "\\left(x\\sqrt2\\right)^2"],
  ["x², x, x²", ["sq", "x", "sq"], "\\left(x^2\\right)^2"],
  ["x², x, x⁻¹", ["sq", "x", "shift", "div"], "\\left(x^{-1}\\right)^2"],
  ["x², π, +, 1", ["sq", "shift", "d3", "add", "d1"], "\\left(\\pi+1\\right)^2"],
  ["x², i, +, 1", ["sq", "shift", "d2", "add", "d1"], "\\left(\\imaginaryI+1\\right)^2"],
  ["x², α, +, 1", ["sq", "shift", "vars", "d1", "add", "d1"], `\\left(${A}+1\\right)^2`],
  ["x², x, y is (xy)²", ["sq", "x", "shift", "x"], "\\left(xy\\right)^2"],
  ["x², x, π is (xπ)²", ["sq", "x", "shift", "d3"], "\\left(x\\pi\\right)^2"],
];
// Shift + Vars, then 1, picks α from Chars. The sheet's code loads on first use and the presses after it wait for it, so the line is
// polled until it shows the pick, before the next key (at the end alone, α² is also a state on the way).
const tapPick = async (page: Page, keys: string[]): Promise<void> => {
  const at = keys.indexOf("vars");
  if (at < 0) return tap(page, keys);
  await tap(page, keys.slice(0, at + 2));
  await expect.poll(() => entryValue(page)).toBe(`${A}^2`);
  await tap(page, keys.slice(at + 2));
};

for (const place of ["@home", "@cas"]) {
  for (const [what, keys, line] of LETTER_ROWS) {
    test(`${place}: ${what} stays in the base`, async ({ page }) => {
      await tapPick(page, [place, ...keys]);
      await expect.poll(() => entryValue(page)).toBe(line);
    });
  }
}

for (const [what, keys, base] of [["x", ["x"], "x"], ["π", ["shift", "d3"], "\\pi"], ["α", ["shift", "vars", "d1"], A]] as const) {
  for (const [key, taps] of [["+", ["add"]], ["x²", ["sq"]], ["y", ["shift", "x"]]] as const) {
    test(`x², ${what}, ${key}, ⌫ gives the base back with the caret in it`, async ({ page }) => {
      await tapPick(page, ["sq", ...keys, ...taps, "bksp"]);
      await expect.poll(() => entryValue(page)).toBe(`${base}^2`);
      await tap(page, ["add"]);
      await expect.poll(() => entryValue(page)).toBe(`\\left(${base}+\\right)^2`);
    });
  }
}

test("x², x, +, Undo takes the key and its bracket in one step", async ({ page }) => {
  await tap(page, ["sq", "x", "add"]);
  expect(await entryValue(page)).toBe("\\left(x+\\right)^2");
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe("x^2");
});

test("with x:=3, (x+1)² is 16", async ({ page }) => {
  await page.keyboard.type("x:=3");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["x", "sq", "left", "add", "d1", "enter"]); // (x² on an empty line with a result is Ans²)
  await expect(page.locator('[data-status="done"]')).toHaveCount(2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "16");
});

test("x², x, ▶, +, 1 is x²+1", async ({ page }) => {
  await tap(page, ["sq", "x", "right", "add", "d1"]);
  expect(await entryValue(page)).toBe("x^2+1");
});

for (const [what, keys] of [[",", ["comma"]], [";", [";"]], [":", ["alpha", "sub"]], ["Store ▶", ["shift", "emark"]]] as const) {
  test(`x², x, ${what}: after the power, not in the base`, async ({ page }) => {
    await tap(page, ["sq", "x"]);
    if (what === ";") await page.keyboard.type(";");
    else await tap(page, [...keys]);
    expect(await entryValue(page)).toMatch(/^x\^2(,|;|:|\\colon|\\blacktriangleright)$/);
  });
}

test("line entry: x², x, +, 1 is (x+1)²", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setEntry("line"));
  await tap(page, ["sq", "x", "add", "d1"]);
  expect(await entryValue(page)).toMatch(/^\\left\(x\+1\\right\)(\^|\\char"5E )2$/); // (a one-line caret)
});

// a name being typed still comes out whole, as before the rule
test("x², hardware sin(: the typed name becomes the function", async ({ page }) => {
  await expect
    .poll(async () => {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["sq"]);
      await page.keyboard.type("sin(");
      return entryValue(page);
    })
    .toBe(`\\sin\\left(${PH}\\right)^2`);
});

test("x², a word under the Alpha lock stays one name", async ({ page }) => {
  await tap(page, ["sq", "alpha", "alpha", "d9", "tan", "paren"]); // S I N
  expect(await entryValue(page)).toBe("\\operatorname{SIN}^2");
});

test("x², x, then a word under the Alpha lock: its letters are one name in the base", async ({ page }) => {
  await tap(page, ["sq", "x", "alpha", "alpha", "d9", "tan"]); // S I
  expect(await entryValue(page)).toBe("\\left(x\\operatorname{SI}\\right)^2");
});

test("x², x, the first letter of a word, ⌫ gives x² back", async ({ page }) => {
  await tap(page, ["sq", "x", "alpha", "alpha", "d9", "bksp"]);
  expect(await entryValue(page)).toBe("x^2");
});

// a name with a digit in it (hardware): neither its digits nor the letters after them are a base
for (const name of ["point2d", "erase3d", "r2d2", "graph2tex"]) {
  test(`x², hardware ${name}(: the name stays whole`, async ({ page }) => {
    await tap(page, ["sq"]);
    await page.keyboard.type(`${name}(`);
    expect(await entryValue(page)).toBe(`${name}\\left(${PH}\\right)^2`);
  });
}

test("x², x, 2, +, 1 from the keypad is x(2+1)²: a digit typed apart is a factor", async ({ page }) => {
  await tap(page, ["sq", "x", "d2", "add", "d1"]);
  expect(await entryValue(page)).toBe("x\\left(2+1\\right)^2");
});
